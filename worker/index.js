// Cloudflare Worker + Durable Object (SQLite-backed MatchRoom)
// Authoritative 100ms simulation tick (only while the match moves), 200ms snapshot broadcast,
// 1s player state sync. Hibernatable WebSockets let idle rooms sleep between messages.
import { Game } from '../shared/game.js';
import { reportPlayers, withRoomOpened } from './room-stats.js';
import { toolLock } from './tool-lock.js';
import { normalizeTopics } from '../shared/problems.js';
import { CLOSE_EXPIRED, CLOSE_NO_ROOM, CLOSE_REPLACED } from '../shared/reconnect.js';
import { handleRank, keepFinishedMatch, readFinishedMatch } from '../ranking/server.js'; // [랭킹]

export { ChubbyHooks, RankingBoard } from '../ranking/board.js'; // [랭킹]

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function randomCode6() {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

function randomTeacherKey() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    // POST /api/create -> { code, key }
    if (pathname === '/api/create' && request.method === 'POST') {
      let body = {};
      try {
        body = await request.json();
      } catch {
        body = {};
      }
      const lang = body.lang === 'en' ? 'en' : 'ko';
      const lock = await toolLock(request, env, 'math-war', lang);
      if (lock) return jsonResponse({ error: lock.message, lock }, 403);
      const key = randomTeacherKey();
      const mode = body.mode === 'intra' ? 'intra' : 'vs';
      const defaultA = lang === 'en' ? (mode === 'intra' ? 'Blue Team' : 'Class A') : (mode === 'intra' ? '블루팀' : '5반');
      const defaultB = lang === 'en' ? (mode === 'intra' ? 'Red Team' : 'Class B') : (mode === 'intra' ? '레드팀' : '6반');
      const teamA = String(body.teamA || defaultA).slice(0, 12);
      const teamB = String(body.teamB || defaultB).slice(0, 12);
      const topics = normalizeTopics(body.topics, lang);

      for (let attempt = 0; attempt < 8; attempt++) {
        const code = randomCode6();
        const id = env.ROOMS.idFromName(code);
        const stub = env.ROOMS.get(id);
        const res = await stub.fetch('https://room/init', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ code, key, lang, mode, teamA, teamB, topics }),
        });
        if (res.status === 200) {
          const created = jsonResponse({ code, key, lang, mode, teamA, teamB, topics }, 200);
          return withRoomOpened(created, request, env, 'math-war', code);
        }
        if (res.status !== 409) {
          return res;
        }
      }
      return jsonResponse({ error: lang === 'en' ? 'Failed to create room code. Please try again.' : '방 코드 생성에 실패했습니다. 다시 시도하세요.' }, 503);
    }

    // GET /api/room?code= -> room existence, team names, status
    if (pathname === '/api/room' && request.method === 'GET') {
      const code = url.searchParams.get('code') || '';
      if (!/^\d{6}$/.test(code)) {
        return jsonResponse({ exists: false, error: '6자리 방 코드를 입력하세요.' }, 400);
      }
      const id = env.ROOMS.idFromName(code);
      const stub = env.ROOMS.get(id);
      return stub.fetch('https://room/info');
    }

    if (pathname.startsWith('/api/rank')) return handleRank(request, env, url); // [랭킹]

    // WebSocket /ws?code=&role=teacher|player|display&team=&name=&pid=&key=
    if (pathname === '/ws') {
      const code = url.searchParams.get('code') || '';
      if (!/^\d{6}$/.test(code)) {
        return new Response('Invalid room code', { status: 400 });
      }
      const id = env.ROOMS.idFromName(code);
      const stub = env.ROOMS.get(id);
      return stub.fetch(request);
    }

    // Serve static assets built by Vite (including /en/ bilingual routes)
    if (env.ASSETS) {
      const fetchHtmlAsset = async (assetPath) => {
        // Cloudflare Assets redirects /index.html -> / and /foo.html -> /foo (307);
        // follow internal 3xx once so /en/* always returns 200 OK without stripping /en.
        let resp = await env.ASSETS.fetch(new Request(new URL(assetPath, url), { method: 'GET', headers: request.headers }));
        if (resp.status >= 300 && resp.status < 400) {
          const loc = resp.headers.get('location');
          if (loc) {
            resp = await env.ASSETS.fetch(new Request(new URL(loc, url), { method: 'GET', headers: request.headers }));
          }
        }
        return resp;
      };

      if (pathname === '/en' || pathname === '/en/' || pathname === '/en/index.html') {
        const resp = await fetchHtmlAsset('/');
        const html = (await resp.text()).replace('<html lang="ko">', '<html lang="en">');
        const headers = new Headers(resp.headers);
        headers.delete('content-length');
        headers.delete('etag');
        return new Response(html, { status: resp.status, headers });
      }
      const enPageMatch = pathname.match(/^\/en\/(teacher|play|display|ranking)(?:\.html)?$/);
      if (enPageMatch) {
        const resp = await fetchHtmlAsset(`/${enPageMatch[1]}`);
        const html = (await resp.text()).replace('<html lang="ko">', '<html lang="en">');
        const headers = new Headers(resp.headers);
        headers.delete('content-length');
        headers.delete('etag');
        return new Response(html, { status: resp.status, headers });
      }
      if (pathname === '/') {
        return env.ASSETS.fetch(request);
      }
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};

const ROOM_TTL_MS = 48 * 60 * 60 * 1000; // 48 hours auto-expiration

// A page can't read the status of a refused WebSocket, so a 404 looked like a network drop and
// forgotten tabs kept retrying for days. Open the socket, say the room is over, then close it.
// 'kicked' also stops student pages that were loaded before this existed.
function roomGoneResponse(request) {
  if (request.headers.get('Upgrade') !== 'websocket') {
    return new Response('Room not found', { status: 404 });
  }
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  const reason = /^en/i.test(request.headers.get('Accept-Language') || '')
    ? 'This room has ended. Enter a new room code.'
    : '종료된 방이에요. 새 방 코드를 입력해 주세요.';
  server.send(JSON.stringify({ type: 'kicked', reason }));
  server.close(CLOSE_NO_ROOM, 'room_not_found');
  return new Response(null, { status: 101, webSocket: client });
}

export class MatchRoom {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.sql = state.storage.sql;
    this.meta = null;
    this.game = null;
    this.clients = new Map(); // ws -> { role, team, pid, name }
    this.tickTimer = null;
    this.lastTickMs = 0;
    this.tickCount = 0;

    this._initSql();
    this._loadMeta();

    // Hibernatable WebSockets: after the object wakes up, rebuild the client list from the
    // sockets the runtime kept open for us (their info is stored as an attachment).
    for (const ws of this.state.getWebSockets()) {
      let info = null;
      try {
        info = ws.deserializeAttachment();
      } catch {
        info = null;
      }
      if (!info) continue;
      this.clients.set(ws, info);
      if (info.role === 'player' && info.pid && this.game) {
        const p = this.game.players.get(info.pid);
        if (p) p.connected = true;
      }
    }
    // Answer keep-alive pings without waking the object.
    try {
      this.state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'));
    } catch {
      // older runtimes: pings are handled in _handleMessage
    }
    this._syncTickLoop();
  }

  async _expireRoom() {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    const reason =
      this.meta?.lang === 'en'
        ? 'This room expired after 48 hours.'
        : '방 개설 후 48시간이 지나 자동으로 종료되었습니다.';
    for (const [ws] of this.clients) {
      try {
        ws.send(JSON.stringify({ type: 'kicked', reason }));
      } catch {
        // ignore
      }
      try {
        ws.close(CLOSE_EXPIRED, 'room_expired');
      } catch {
        // ignore
      }
    }
    this.clients.clear();
    this.meta = null;
    this.game = null;
    try {
      await this.state.storage.deleteAll();
    } catch (err) {
      console.error('MatchRoom deleteAll error:', err);
    }
    this._initSql();
  }

  async _checkExpired() {
    if (this.meta && Date.now() - this.meta.createdAt >= ROOM_TTL_MS) {
      await this._expireRoom();
      return true;
    }
    return false;
  }

  async alarm() {
    await this._expireRoom();
  }

  _initSql() {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS room_meta (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        code TEXT NOT NULL,
        teacher_key TEXT NOT NULL,
        team_a TEXT NOT NULL,
        team_b TEXT NOT NULL,
        mode TEXT DEFAULT 'vs',
        lang TEXT DEFAULT 'ko',
        topics_json TEXT,
        created_at INTEGER NOT NULL
      )
    `);
    try {
      this.sql.exec('ALTER TABLE room_meta ADD COLUMN topics_json TEXT');
    } catch {
      // column already exists
    }
    try {
      this.sql.exec("ALTER TABLE room_meta ADD COLUMN mode TEXT DEFAULT 'vs'");
    } catch {
      // column already exists
    }
    try {
      this.sql.exec("ALTER TABLE room_meta ADD COLUMN lang TEXT DEFAULT 'ko'");
    } catch {
      // column already exists
    }
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS room_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        state_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `);
  }

  // Once a match is on, reports the class size whenever it grows. Only the number leaves the room.
  _reportPlayers() {
    if (!this.game || !this.meta || this.game.status === 'lobby') return;
    const players = this.game.players.size;
    if (players <= (this.reportedPlayers || 0)) return;
    this.reportedPlayers = players;
    this.state.waitUntil(reportPlayers(this.env, 'math-war', this.meta.code, players));
  }

  _saveState() {
    this._reportPlayers();
    if (!this.game || !this.meta) return;
    keepFinishedMatch(this.sql, this.game); // [랭킹]
    try {
      const json = JSON.stringify(this.game.serializeState());
      this.sql.exec(
        'INSERT OR REPLACE INTO room_state (id, state_json, updated_at) VALUES (1, ?, ?)',
        json,
        Date.now()
      );
    } catch (err) {
      console.error('MatchRoom _saveState error:', err);
    }
  }

  _loadMeta() {
    const rows = this.sql.exec('SELECT code, teacher_key, team_a, team_b, mode, lang, topics_json, created_at FROM room_meta WHERE id = 1').toArray();
    if (rows.length > 0) {
      const r = rows[0];
      const lang = r.lang === 'en' ? 'en' : 'ko';
      let parsedTopics = null;
      if (r.topics_json) {
        try {
          parsedTopics = JSON.parse(r.topics_json);
        } catch {
          parsedTopics = null;
        }
      }
      this.meta = {
        code: r.code,
        key: r.teacher_key,
        lang,
        mode: r.mode === 'intra' ? 'intra' : 'vs',
        teamA: r.team_a,
        teamB: r.team_b,
        topics: normalizeTopics(parsedTopics, lang),
        createdAt: r.created_at,
      };
      if (!this.game) {
        this.game = new Game({
          lang: this.meta.lang,
          mode: this.meta.mode,
          teamNames: { A: this.meta.teamA, B: this.meta.teamB },
          topics: this.meta.topics,
        });
        // Restore active match state if Durable Object was restarted/evicted mid-match!
        try {
          const stRows = this.sql.exec('SELECT state_json FROM room_state WHERE id = 1').toArray();
          if (stRows.length > 0 && stRows[0].state_json) {
            this.game.restoreState(JSON.parse(stRows[0].state_json));
          }
        } catch (err) {
          console.error('MatchRoom restoreState error:', err);
        }
      }
    }
  }

  _ensureTickLoop() {
    if (this.tickTimer) return;
    this.lastTickMs = Date.now();
    this.tickTimer = setInterval(() => this._onTick(), 100);
  }

  // The 100ms loop only runs while the simulation actually moves (battle, plan countdown,
  // lobby auto-start countdown). Otherwise it stops so the object can hibernate between
  // messages; state is saved first because hibernation drops in-memory state.
  _needsTick() {
    if (!this.game || this.clients.size === 0) return false;
    const status = this.game.status;
    if (status === 'playing' || status === 'plan') return true;
    return (
      status === 'lobby' &&
      this.game.autoStartRemaining > 0 &&
      Boolean(this.game.teams?.A?.ready) &&
      Boolean(this.game.teams?.B?.ready)
    );
  }

  _syncTickLoop() {
    if (this._needsTick()) {
      this._ensureTickLoop();
      return;
    }
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
      this._saveState();
    }
  }

  // While idle nothing is pushed periodically, so push everything once after a change.
  _pushIdleUpdate() {
    if (this.tickTimer || !this.game) return;
    this._saveState();
    this._broadcastSnapshot(true);
    this._sendAllPlayerStates();
    this._sendTeacherReport();
  }

  _safeSend(ws, obj, silentDrop = false) {
    try {
      ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj));
      return true;
    } catch {
      this._dropClient(ws, silentDrop);
      return false;
    }
  }

  _onTick() {
    if (!this.game) return;
    try {
      const now = Date.now();
      const dt = Math.min(0.25, Math.max(0.01, (now - this.lastTickMs) / 1000));
      this.lastTickMs = now;

      const prevStatus = this.game.status;
      this.game.tick(dt);
      this.tickCount++;

      // If status just transitioned (e.g. lobby -> playing or playing -> ended), immediately persist & push states
      if (prevStatus !== this.game.status && (this.game.status === 'playing' || this.game.status === 'ended')) {
        this._saveState();
        this._broadcastSnapshot(true);
        this._sendAllPlayerStates();
        this._sendTeacherReport();
        return;
      }

      // Broadcast full snapshot to display/teacher every 200ms; players receive lightweight snapshot every 1s (or on events)
      if (this.tickCount % 2 === 0) {
        this._broadcastSnapshot(this.tickCount % 10 === 0);
      }

      // Send personal state to players & detailed report to teachers every 1s (every 10 ticks)
      if (this.tickCount % 10 === 0) {
        this._sendAllPlayerStates();
        this._sendTeacherReport();
      }

      // Auto-persist match state to SQLite every 3s (survives DO eviction/restarts!)
      if (this.tickCount % 30 === 0 && this.game.status !== 'lobby') {
        this._saveState();
      }
    } catch (err) {
      console.error('MatchRoom _onTick error:', err);
    } finally {
      if (this.tickTimer && !this._needsTick()) this._syncTickLoop();
    }
  }

  _broadcastSnapshot(includePlayers = true) {
    if (!this.game || this.clients.size === 0) return;
    const events = this.game.drainEvents();
    const shouldSendPlayers = includePlayers || events.length > 0 || this.game.status !== 'playing';
    let fullPayload = null;
    let playerPayload = null;
    const dead = [];
    for (const [ws, info] of this.clients) {
      if (info.role === 'player') {
        if (!shouldSendPlayers) continue;
        if (!playerPayload) {
          playerPayload = JSON.stringify({
            type: 'snapshot',
            data: this.game.getPlayerSnapshot(events),
          });
        }
        try {
          ws.send(playerPayload);
        } catch {
          dead.push(ws);
        }
      } else {
        if (!fullPayload) {
          fullPayload = JSON.stringify({
            type: 'snapshot',
            data: this.game.getSnapshot(events),
          });
        }
        try {
          ws.send(fullPayload);
        } catch {
          dead.push(ws);
        }
      }
    }
    for (const ws of dead) {
      this._dropClient(ws, true);
    }
  }

  _sendAllPlayerStates() {
    if (!this.game) return;
    const dead = [];
    for (const [ws, info] of this.clients) {
      if (info.role === 'player' && info.pid) {
        const pState = this.game.getPlayerState(info.pid);
        if (pState) {
          try {
            ws.send(JSON.stringify({ type: 'player_state', data: pState }));
          } catch {
            dead.push(ws);
          }
        }
      }
    }
    for (const ws of dead) {
      this._dropClient(ws, true);
    }
  }

  _sendTeacherReport() {
    if (!this.game) return;
    let payload = null;
    const dead = [];
    for (const [ws, info] of this.clients) {
      if (info.role === 'teacher') {
        if (!payload) {
          payload = JSON.stringify({
            type: 'teacher_report',
            data: this.game.getTeacherReport(),
          });
        }
        try {
          ws.send(payload);
        } catch {
          dead.push(ws);
        }
      }
    }
    for (const ws of dead) {
      this._dropClient(ws, true);
    }
  }

  _kickPlayer(pid, fromLobby = false) {
    if (!this.game || !pid) return false;
    const kicked = this.game.kickPlayer(pid);
    if (!kicked) return false;
    const reason =
      this.meta?.lang === 'en'
        ? 'Your teacher removed you from this room.'
        : fromLobby
          ? '선생님이 대기실에서 내보냈습니다.'
          : '선생님이 방에서 내보냈습니다.';
    for (const [cWs, cInfo] of this.clients) {
      if (cInfo.role === 'player' && cInfo.pid === pid) {
        try {
          cWs.send(JSON.stringify({ type: 'kicked', reason }));
        } catch {
          // ignore
        }
        this.clients.delete(cWs);
        try {
          cWs.close(4001, 'kicked');
        } catch {
          // ignore
        }
      }
    }
    this._broadcastSnapshot();
    this._sendTeacherReport();
    return true;
  }

  _dropClient(ws, silent = false) {
    const info = this.clients.get(ws);
    if (!info) return;
    this.clients.delete(ws);
    if (info.role === 'player' && info.pid && this.game) {
      // Only mark disconnected if no other socket holds the same pid
      let stillHere = false;
      for (const other of this.clients.values()) {
        if (other.role === 'player' && other.pid === info.pid) {
          stillHere = true;
          break;
        }
      }
      if (!stillHere) {
        this.game.leavePlayer(info.pid);
        if (!silent) {
          this._broadcastSnapshot();
          this._sendTeacherReport();
        }
      }
    }
    try {
      ws.close();
    } catch {
      // ignore
    }
    this._syncTickLoop();
    if (!this.tickTimer) this._saveState();
  }

  async fetch(request) {
    const url = new URL(request.url);
    await this._checkExpired();

    // Internal init from worker
    if (url.pathname === '/init' && request.method === 'POST') {
      if (this.meta) {
        return jsonResponse({ error: 'Room code already exists' }, 409);
      }
      const body = await request.json();
      const now = Date.now();
      const lang = body.lang === 'en' ? 'en' : 'ko';
      const mode = body.mode === 'intra' ? 'intra' : 'vs';
      const defaultA = lang === 'en' ? (mode === 'intra' ? 'Blue Team' : 'Class A') : (mode === 'intra' ? '블루팀' : '5반');
      const defaultB = lang === 'en' ? (mode === 'intra' ? 'Red Team' : 'Class B') : (mode === 'intra' ? '레드팀' : '6반');
      const topics = normalizeTopics(body.topics, lang);
      this.sql.exec(
        'INSERT INTO room_meta (id, code, teacher_key, team_a, team_b, mode, lang, topics_json, created_at) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)',
        body.code,
        body.key,
        body.teamA || defaultA,
        body.teamB || defaultB,
        mode,
        lang,
        JSON.stringify(topics),
        now
      );
      this._loadMeta();
      try {
        await this.state.storage.setAlarm(now + ROOM_TTL_MS);
      } catch (err) {
        console.error('MatchRoom setAlarm error:', err);
      }
      return jsonResponse({ ok: true, code: this.meta.code, expiresAt: now + ROOM_TTL_MS }, 200);
    }

    // Internal info query
    if (url.pathname === '/info') {
      if (!this.meta || !this.game) {
        return jsonResponse({ exists: false }, 404);
      }
      return jsonResponse({
        exists: true,
        code: this.meta.code,
        lang: this.meta.lang,
        mode: this.meta.mode,
        teamA: this.meta.teamA,
        teamB: this.meta.teamB,
        status: this.game.status,
      });
    }

    if (url.pathname === '/finished') return readFinishedMatch(this.sql, this.meta, url); // [랭킹]

    // WebSocket upgrade
    if (url.pathname === '/ws') {
      if (!this.meta || !this.game) {
        return roomGoneResponse(request);
      }
      const role = url.searchParams.get('role') || 'display';
      const key = url.searchParams.get('key') || '';
      const team = url.searchParams.get('team') === 'B' ? 'B' : 'A';
      const name = url.searchParams.get('name') || '학생';
      const pid = url.searchParams.get('pid') || '';

      // Validate teacher key strictly (403 on mismatch)
      if (role === 'teacher' && key !== this.meta.key) {
        return new Response('Forbidden: invalid teacher key', { status: 403 });
      }

      if (request.headers.get('Upgrade') !== 'websocket') {
        return new Response('Expected WebSocket', { status: 426 });
      }

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.state.acceptWebSocket(server);

      const info = { role, team, name, pid };
      if (role === 'player') {
        const effectivePid = pid || `p_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
        info.pid = effectivePid;
        // Proactively close any stale half-open socket for the same student pid
        for (const [oldWs, oldInfo] of [...this.clients.entries()]) {
          if (oldInfo.role === 'player' && oldInfo.pid === effectivePid) {
            this.clients.delete(oldWs);
            try { oldWs.close(CLOSE_REPLACED, 'replaced'); } catch { /* ignore */ }
          }
        }
        this.clients.set(server, info);
        this.game.joinPlayer(effectivePid, team, name);
      } else {
        this.clients.set(server, info);
      }
      server.serializeAttachment(info);

      this._syncTickLoop();
      if (!this.tickTimer) this._saveState();

      // Send immediate initial state (and notify waiting rooms immediately on student join).
      // Deferred until the 101 response is out: a hibernatable socket may drop frames sent
      // before then, and idle rooms no longer re-send state every second to cover for it.
      setTimeout(() => {
        if (!this.game || !this.clients.has(server)) return;
        if (role === 'player') {
          this._broadcastSnapshot();
          this._sendTeacherReport();
        } else {
          this._safeSend(server, { type: 'snapshot', data: this.game.getSnapshot([]) });
          if (role === 'teacher') {
            this._safeSend(server, { type: 'teacher_report', data: this.game.getTeacherReport() });
          }
        }
        if (role === 'player') {
          const ps = this.game.getPlayerState(info.pid);
          if (ps) this._safeSend(server, { type: 'player_state', data: ps });
        }
      }, 0);

      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Not Found', { status: 404 });
  }

  // ---- Hibernatable WebSocket handlers ----
  webSocketMessage(ws, message) {
    const info = this.clients.get(ws);
    if (!info) return;
    const raw = typeof message === 'string' ? message : new TextDecoder().decode(message);
    let type = '';
    try {
      type = JSON.parse(raw)?.type || '';
    } catch {
      type = '';
    }
    try {
      this._handleMessage(ws, info, raw);
    } catch (err) {
      console.error('MatchRoom _handleMessage error:', err);
    }
    this._syncTickLoop();
    if (type !== 'ping' && type !== 'noise') this._pushIdleUpdate();
  }

  webSocketClose(ws) {
    this._dropClient(ws);
  }

  webSocketError(ws) {
    this._dropClient(ws);
  }

  _handleMessage(ws, info, raw) {
    if (!this.game) return;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    if (msg.type === 'ping') {
      this._safeSend(ws, { type: 'pong', t: Date.now() });
      return;
    }

    if (info.role === 'player') {
      if (msg.type === 'tier' && typeof msg.tier === 'string') {
        const st = this.game.setPlayerTier(info.pid, msg.tier);
        if (st) this._safeSend(ws, { type: 'player_state', data: st });
      } else if (msg.type === 'answer') {
        const res = this.game.submitAnswer(info.pid, msg.answer, msg.lane, msg.problemId);
        this._safeSend(ws, { type: 'answer_result', data: res });
        if (res.state) {
          this._safeSend(ws, { type: 'player_state', data: res.state });
        }
      } else if (msg.type === 'giveup') {
        const res = this.game.giveUpProblem(info.pid, msg.problemId);
        this._safeSend(ws, { type: 'giveup_result', data: res });
        if (res.state) {
          this._safeSend(ws, { type: 'player_state', data: res.state });
        }
        if (res.ok) this._broadcastSnapshot();
      } else if (msg.type === 'buy_potion') {
        const res = this.game.buyPotion(info.pid);
        this._safeSend(ws, { type: 'shop_result', action: 'potion', data: res });
        if (res.state) {
          this._safeSend(ws, { type: 'player_state', data: res.state });
        }
        if (res.ok) this._broadcastSnapshot();
      } else if (msg.type === 'upgrade_stat' && typeof msg.stat === 'string') {
        const res = this.game.upgradePlayerStat(info.pid, msg.stat);
        this._safeSend(ws, { type: 'shop_result', action: 'stat', data: res });
        if (res.state) {
          this._safeSend(ws, { type: 'player_state', data: res.state });
        }
      }
      return;
    }

    if (info.role === 'display') {
      if (msg.type === 'noise' && typeof msg.level === 'number') {
        this.game.reportNoise(info.team, msg.level);
      } else if (msg.type === 'ready' && typeof msg.ready === 'boolean') {
        this.game.setTeamReady(info.team, msg.ready);
        this._broadcastSnapshot();
      } else if (msg.type === 'restart_match') {
        this.game.restartMatch();
        this._saveState();
        this._broadcastSnapshot(true);
        this._sendAllPlayerStates();
        this._sendTeacherReport();
      } else if (msg.type === 'toggle_pause') {
        if (this.game.status === 'playing') {
          this.game.pause();
          this._saveState();
          this._broadcastSnapshot(true);
        } else if (this.game.status === 'paused') {
          this.game.resume();
          this._saveState();
          this._broadcastSnapshot(true);
        }
      } else if (msg.type === 'timeout') {
        const res = this.game.requestTimeout(info.team);
        if (!res.ok) {
          this._safeSend(ws, { type: 'action_denied', action: 'timeout', reason: res.reason });
        } else {
          this._saveState();
          this._broadcastSnapshot(true);
        }
      } else if (msg.type === 'end_timeout') {
        if (this.game.status === 'plan' && (!this.game.planCallerTeam || this.game.planCallerTeam === info.team)) {
          this.game.endTimeout();
          this._saveState();
          this._broadcastSnapshot(true);
        }
      } else if (msg.type === 'start_intra') {
        if (this.game.cfg.mode === 'intra' && this.game.status === 'lobby') {
          this.game.start();
          this._saveState();
          this._broadcastSnapshot(true);
          this._sendAllPlayerStates();
          this._sendTeacherReport();
        }
      } else if (msg.type === 'shuffle_teams') {
        this.game.shuffleTeams(); // webSocketMessage pushes the new teams to everyone
      } else if (msg.type === 'kick' && typeof msg.pid === 'string') {
        const target = this.game.players.get(msg.pid);
        if (target && (this.game.cfg.mode === 'intra' || target.team === info.team)) {
          this._kickPlayer(msg.pid, true);
        }
      } else if (msg.type === 'ultimate') {
        const res = this.game.useUltimate(info.team);
        if (!res.ok) {
          this._safeSend(ws, { type: 'action_denied', action: 'ultimate', reason: res.reason });
        } else {
          this._broadcastSnapshot();
        }
      } else if (msg.type === 'surrender') {
        const res = this.game.surrender(info.team);
        if (res.ok) {
          this._saveState();
          this._broadcastSnapshot(true);
          this._sendAllPlayerStates();
          this._sendTeacherReport();
        }
      } else if (msg.type === 'end_match') {
        const res = this.game.endMatchBySolved();
        if (res.ok) {
          this._saveState();
          this._broadcastSnapshot(true);
          this._sendAllPlayerStates();
          this._sendTeacherReport();
        }
      }
      return;
    }

    if (info.role === 'teacher') {
      if (msg.type === 'ctl') {
        switch (msg.cmd) {
          case 'start':
            this.game.start();
            this._sendAllPlayerStates();
            break;
          case 'pause':
            this.game.pause();
            break;
          case 'resume':
            this.game.resume();
            break;
          case 'plan':
            this.game.callPlan();
            break;
          case 'skip':
            this.game.skipPhase();
            break;
          case 'end':
            this.game.endMatchBySolved();
            this._sendAllPlayerStates();
            break;
          case 'cfg':
            this.game.updateConfig(msg.cfg || {});
            break;
          case 'reset':
            this.game.reset();
            this._sendAllPlayerStates();
            break;
          case 'kick':
            if (typeof msg.pid === 'string') {
              this._kickPlayer(msg.pid);
              return;
            }
            break;
        }
        this._saveState();
        this._broadcastSnapshot(true);
        this._sendTeacherReport();
      }
    }
  }
}
