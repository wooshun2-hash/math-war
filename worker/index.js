// Cloudflare Worker + Durable Object (SQLite-backed MatchRoom)
// Authoritative 100ms simulation tick, 200ms snapshot broadcast, 1s player state sync.
import { Game } from '../shared/game.js';
import { normalizeTopics } from '../shared/problems.js';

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
      const key = randomTeacherKey();
      const mode = body.mode === 'intra' ? 'intra' : 'vs';
      const defaultA = mode === 'intra' ? '블루팀' : '5반';
      const defaultB = mode === 'intra' ? '레드팀' : '6반';
      const teamA = String(body.teamA || defaultA).slice(0, 12);
      const teamB = String(body.teamB || defaultB).slice(0, 12);
      const topics = normalizeTopics(body.topics);

      for (let attempt = 0; attempt < 8; attempt++) {
        const code = randomCode6();
        const id = env.ROOMS.idFromName(code);
        const stub = env.ROOMS.get(id);
        const res = await stub.fetch('https://room/init', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ code, key, mode, teamA, teamB, topics }),
        });
        if (res.status === 200) {
          return jsonResponse({ code, key, mode, teamA, teamB, topics }, 200);
        }
        if (res.status !== 409) {
          return res;
        }
      }
      return jsonResponse({ error: '방 코드 생성에 실패했습니다. 다시 시도하세요.' }, 503);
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

    // Serve static assets built by Vite
    if (env.ASSETS) {
      if (pathname === '/') {
        return env.ASSETS.fetch(new Request(new URL('/index.html', url), request));
      }
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};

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
  }

  _loadMeta() {
    const rows = this.sql.exec('SELECT code, teacher_key, team_a, team_b, mode, topics_json, created_at FROM room_meta WHERE id = 1').toArray();
    if (rows.length > 0) {
      const r = rows[0];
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
        mode: r.mode === 'intra' ? 'intra' : 'vs',
        teamA: r.team_a,
        teamB: r.team_b,
        topics: normalizeTopics(parsedTopics),
        createdAt: r.created_at,
      };
      if (!this.game) {
        this.game = new Game({
          mode: this.meta.mode,
          teamNames: { A: this.meta.teamA, B: this.meta.teamB },
          topics: this.meta.topics,
        });
      }
    }
  }

  _ensureTickLoop() {
    if (this.tickTimer) return;
    this.lastTickMs = Date.now();
    this.tickTimer = setInterval(() => this._onTick(), 100);
  }

  _stopTickLoopIfIdle() {
    if (this.clients.size === 0 && this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  _safeSend(ws, obj) {
    try {
      ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj));
      return true;
    } catch {
      this._dropClient(ws);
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

      // If auto-start just transitioned lobby -> playing, immediately push player problems & snapshot
      if (prevStatus === 'lobby' && this.game.status === 'playing') {
        this._broadcastSnapshot();
        this._sendAllPlayerStates();
        return;
      }

      // Broadcast full snapshot every 200ms (every 2 ticks)
      if (this.tickCount % 2 === 0) {
        this._broadcastSnapshot();
      }

      // Send personal state to players every 1s (every 10 ticks)
      if (this.tickCount % 10 === 0) {
        this._sendAllPlayerStates();
      }
    } catch (err) {
      console.error('MatchRoom _onTick error:', err);
    }
  }

  _broadcastSnapshot() {
    if (!this.game || this.clients.size === 0) return;
    const events = this.game.drainEvents();
    const payload = JSON.stringify({
      type: 'snapshot',
      data: this.game.getSnapshot(events),
    });
    for (const [ws] of this.clients) {
      try {
        ws.send(payload);
      } catch {
        this._dropClient(ws);
      }
    }
  }

  _sendAllPlayerStates() {
    if (!this.game) return;
    for (const [ws, info] of this.clients) {
      if (info.role === 'player' && info.pid) {
        const pState = this.game.getPlayerState(info.pid);
        if (pState) {
          try {
            ws.send(JSON.stringify({ type: 'player_state', data: pState }));
          } catch {
            this._dropClient(ws);
          }
        }
      }
    }
  }

  _dropClient(ws) {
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
        this._broadcastSnapshot();
      }
    }
    try {
      ws.close();
    } catch {
      // ignore
    }
    this._stopTickLoopIfIdle();
  }

  async fetch(request) {
    const url = new URL(request.url);

    // Internal init from worker
    if (url.pathname === '/init' && request.method === 'POST') {
      if (this.meta) {
        return jsonResponse({ error: 'Room code already exists' }, 409);
      }
      const body = await request.json();
      const now = Date.now();
      const mode = body.mode === 'intra' ? 'intra' : 'vs';
      const topics = normalizeTopics(body.topics);
      this.sql.exec(
        'INSERT INTO room_meta (id, code, teacher_key, team_a, team_b, mode, topics_json, created_at) VALUES (1, ?, ?, ?, ?, ?, ?, ?)',
        body.code,
        body.key,
        body.teamA || (mode === 'intra' ? '블루팀' : '5반'),
        body.teamB || (mode === 'intra' ? '레드팀' : '6반'),
        mode,
        JSON.stringify(topics),
        now
      );
      this._loadMeta();
      return jsonResponse({ ok: true, code: this.meta.code }, 200);
    }

    // Internal info query
    if (url.pathname === '/info') {
      if (!this.meta || !this.game) {
        return jsonResponse({ exists: false }, 404);
      }
      return jsonResponse({
        exists: true,
        code: this.meta.code,
        mode: this.meta.mode,
        teamA: this.meta.teamA,
        teamB: this.meta.teamB,
        status: this.game.status,
      });
    }

    // WebSocket upgrade
    if (url.pathname === '/ws') {
      if (!this.meta || !this.game) {
        return new Response('Room not found', { status: 404 });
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
      server.accept();

      const info = { role, team, name, pid };
      this.clients.set(server, info);

      if (role === 'player') {
        const effectivePid = pid || `p_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
        info.pid = effectivePid;
        this.game.joinPlayer(effectivePid, team, name);
      }

      this._ensureTickLoop();

      // Send immediate initial state (and notify waiting rooms immediately on student join)
      if (role === 'player') {
        this._broadcastSnapshot();
      } else {
        this._safeSend(server, { type: 'snapshot', data: this.game.getSnapshot([]) });
      }
      if (role === 'player') {
        const ps = this.game.getPlayerState(info.pid);
        if (ps) this._safeSend(server, { type: 'player_state', data: ps });
      }

      server.addEventListener('message', (ev) => {
        try {
          this._handleMessage(server, info, ev.data);
        } catch (err) {
          console.error('MatchRoom _handleMessage error:', err);
        }
      });
      server.addEventListener('close', () => this._dropClient(server));
      server.addEventListener('error', () => this._dropClient(server));

      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Not Found', { status: 404 });
  }

  _handleMessage(ws, info, raw) {
    if (!this.game) return;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    if (info.role === 'player') {
      if (msg.type === 'tier' && typeof msg.tier === 'string') {
        const st = this.game.setPlayerTier(info.pid, msg.tier);
        if (st) this._safeSend(ws, { type: 'player_state', data: st });
      } else if (msg.type === 'answer') {
        const res = this.game.submitAnswer(info.pid, msg.answer, msg.lane);
        this._safeSend(ws, { type: 'answer_result', data: res });
        if (res.state) {
          this._safeSend(ws, { type: 'player_state', data: res.state });
        }
      } else if (msg.type === 'giveup') {
        const res = this.game.giveUpProblem(info.pid);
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
        this._broadcastSnapshot();
        this._sendAllPlayerStates();
      } else if (msg.type === 'toggle_pause') {
        if (this.game.status === 'playing') {
          this.game.pause();
          this._broadcastSnapshot();
        } else if (this.game.status === 'paused') {
          this.game.resume();
          this._broadcastSnapshot();
        }
      } else if (msg.type === 'timeout') {
        const res = this.game.requestTimeout(info.team);
        if (!res.ok) {
          this._safeSend(ws, { type: 'action_denied', action: 'timeout', reason: res.reason });
        } else {
          this._broadcastSnapshot();
        }
      } else if (msg.type === 'end_timeout') {
        if (this.game.status === 'plan' && (!this.game.planCallerTeam || this.game.planCallerTeam === info.team)) {
          this.game.endTimeout();
          this._broadcastSnapshot();
        }
      } else if (msg.type === 'start_intra') {
        if (this.game.cfg.mode === 'intra' && this.game.status === 'lobby') {
          this.game.start();
          this._broadcastSnapshot();
          this._sendAllPlayerStates();
        }
      } else if (msg.type === 'kick' && typeof msg.pid === 'string') {
        const target = this.game.players.get(msg.pid);
        if (target && (this.game.cfg.mode === 'intra' || target.team === info.team)) {
          this.game.kickPlayer(msg.pid);
          for (const [cWs, cInfo] of this.clients) {
            if (cInfo.role === 'player' && cInfo.pid === msg.pid) {
              try {
                cWs.send(JSON.stringify({ type: 'kicked', reason: '선생님이 대기실에서 내보냈습니다.' }));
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
        }
      } else if (msg.type === 'ultimate') {
        const res = this.game.useUltimate(info.team);
        if (!res.ok) {
          this._safeSend(ws, { type: 'action_denied', action: 'ultimate', reason: res.reason });
        } else {
          this._broadcastSnapshot();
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
            this.game.endMatch('teacher');
            break;
          case 'cfg':
            this.game.updateConfig(msg.cfg || {});
            break;
          case 'reset':
            this.game.reset();
            break;
        }
        this._broadcastSnapshot();
      }
    }
  }
}
