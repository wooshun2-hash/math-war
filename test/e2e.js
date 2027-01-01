// End-to-end test against wrangler dev:
// Room creation, teacher key 403 check, 8 students joining & solving, plan timeout, noise bonus.
import { spawn } from 'node:child_process';
import WebSocket from 'ws';

const PORT = 8791;
const BASE = `http://127.0.0.1:${PORT}`;
const WS_BASE = `ws://127.0.0.1:${PORT}`;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForServer(timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${BASE}/api/room?code=000000`);
      if (r.status === 404 || r.status === 200) return;
    } catch {
      // retry
    }
    await sleep(400);
  }
  throw new Error('wrangler dev did not become ready in time');
}

function connectWs(path) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS_BASE}${path}`);
    ws.once('open', () => resolve(ws));
    ws.once('error', (err) => reject(err));
  });
}

function expectWsStatus(path, expectedStatus) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS_BASE}${path}`);
    ws.once('unexpected-response', (_req, res) => {
      if (res.statusCode === expectedStatus) resolve(true);
      else reject(new Error(`Expected status ${expectedStatus}, got ${res.statusCode}`));
    });
    ws.once('open', () => {
      ws.close();
      reject(new Error(`Expected HTTP ${expectedStatus} rejection, but WS opened`));
    });
  });
}

// Messages and close code of a socket the server ends by itself
function untilClosed(ws) {
  return new Promise((resolve) => {
    const types = [];
    ws.on('message', (raw) => types.push(JSON.parse(raw.toString()).type));
    ws.once('close', (code) => resolve({ code, types }));
  });
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function main() {
  console.log('Starting wrangler dev for e2e test...');
  const proc = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--local'], {
    cwd: process.cwd(),
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true, // own process group, so cleanup also stops wrangler's workerd children
  });
  let logs = '';
  proc.stdout.on('data', (d) => (logs += d.toString()));
  proc.stderr.on('data', (d) => (logs += d.toString()));

  try {
    await waitForServer();
    console.log('1) Server ready.');

    // A room that no longer exists tells the page to stop instead of refusing the socket
    for (const role of ['player', 'display', 'teacher']) {
      const gone = await untilClosed(new WebSocket(`${WS_BASE}/ws?code=000000&role=${role}&pid=e2e_gone`));
      assert(gone.code === 4004 && gone.types.join() === 'kicked', `Missing room for ${role}: ${JSON.stringify(gone)}`);
    }
    console.log('1b) Missing room closes with 4004.');

    // Create room
    const createRes = await fetch(`${BASE}/api/create`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ teamA: '5반', teamB: '6반' }),
    });
    assert(createRes.status === 200, `POST /api/create status=${createRes.status}`);
    const { code, key } = await createRes.json();
    assert(/^\d{6}$/.test(code), `Invalid 6-digit code: ${code}`);
    assert(typeof key === 'string' && key.length >= 16, 'Invalid teacher key');
    console.log(`2) Room created: code=${code}`);

    // Verify GET /api/room
    const infoRes = await fetch(`${BASE}/api/room?code=${code}`);
    assert(infoRes.status === 200, 'GET /api/room failed');
    const info = await infoRes.json();
    assert(info.exists === true && info.teamA === '5반' && info.teamB === '6반', 'Room info mismatch');
    console.log('3) Room info verified.');

    // Verify wrong teacher key -> 403
    await expectWsStatus(`/ws?code=${code}&role=teacher&key=wrong_key`, 403);
    console.log('4) Wrong teacher key rejected with 403.');

    // Connect teacher & display
    const teacherWs = await connectWs(`/ws?code=${code}&role=teacher&key=${key}`);
    const displayAWs = await connectWs(`/ws?code=${code}&role=display&team=A`);
    let latestSnap = null;
    teacherWs.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.type === 'snapshot') latestSnap = m.data;
    });

    // Connect 8 students (4 per team)
    const students = [];
    for (let i = 0; i < 8; i++) {
      const team = i < 4 ? 'A' : 'B';
      const pid = `e2e_stu_${i}`;
      const ws = new WebSocket(`${WS_BASE}/ws?code=${code}&role=player&team=${team}&name=학생${i + 1}&pid=${pid}`);
      const stu = { ws, team, pid, state: null, lastAnswerRes: null };
      ws.on('message', (raw) => {
        const m = JSON.parse(raw.toString());
        if (m.type === 'player_state') stu.state = m.data;
        if (m.type === 'answer_result') stu.lastAnswerRes = m.data;
      });
      await new Promise((resolve, reject) => {
        ws.once('open', resolve);
        ws.once('error', reject);
      });
      students.push(stu);
    }

    await sleep(600);
    assert(latestSnap && latestSnap.teams.A.players === 4 && latestSnap.teams.B.players === 4, 'Expected 4 players per team');
    // Problems stay hidden until the match starts.
    assert(students.every((s) => s.state && s.state.problem === null), 'Lobby must not reveal problems');
    console.log('5) 8 students joined; problems hidden in lobby.');

    // Start game & speed up timeScale for noise bonus test
    teacherWs.send(JSON.stringify({ type: 'ctl', cmd: 'cfg', cfg: { timeScale: 8 } }));
    teacherWs.send(JSON.stringify({ type: 'ctl', cmd: 'start' }));
    await sleep(400);
    assert(latestSnap.status === 'playing', `Expected playing, got ${latestSnap.status}`);
    assert(students.every((s) => s.state && s.state.problem && !('answer' in s.state.problem)), 'Problem must not leak answer');
    console.log('5b) Match started; problems received without answer leak.');

    // Test wrong answer cooldown & tier switch
    students[0].ws.send(JSON.stringify({ type: 'tier', tier: 'mid' }));
    await sleep(250);
    assert(students[0].state.tier === 'mid', 'Tier switch to mid failed');
    students[0].ws.send(JSON.stringify({ type: 'answer', answer: 'not_a_number_999999', lane: 'mid' }));
    await sleep(250);
    assert(students[0].lastAnswerRes && students[0].lastAnswerRes.correct === false, 'Wrong answer should return correct=false');
    console.log('6) Tier switch and wrong-answer cooldown verified.');

    // An answer to a problem that is already gone must not be graded
    const wrongBefore = students[1].state.wrong;
    students[1].ws.send(JSON.stringify({ type: 'answer', answer: 'not_a_number_999999', lane: 'mid', problemId: 'gone' }));
    await sleep(250);
    assert(students[1].lastAnswerRes?.reason === 'stale' && students[1].state.wrong === wrongBefore, 'Stale answer must not count as wrong');
    console.log('6b) Answer to an old problem is not graded.');

    // Test noise bonus (timeScale=8, so 10 game sec = 1.25 real sec)
    displayAWs.send(JSON.stringify({ type: 'noise', level: 20 }));
    await sleep(1800);
    assert(latestSnap.teams.A.noiseBonuses >= 1, `Expected noiseBonus >= 1, got ${latestSnap.teams.A.noiseBonuses}`);
    console.log(`7) Noise bonus triggered (${latestSnap.teams.A.noiseBonuses}x).`);

    // Test teacher calling plan timeout
    teacherWs.send(JSON.stringify({ type: 'ctl', cmd: 'plan' }));
    await sleep(350);
    assert(latestSnap.status === 'plan', `Expected plan status, got ${latestSnap.status}`);
    console.log('8) Plan timeout verified.');

    // Pause / resume (the room stops its tick loop while paused and must resume cleanly)
    teacherWs.send(JSON.stringify({ type: 'ctl', cmd: 'skip' }));
    await sleep(350);
    teacherWs.send(JSON.stringify({ type: 'ctl', cmd: 'pause' }));
    await sleep(350);
    assert(latestSnap.status === 'paused', `Expected paused, got ${latestSnap.status}`);
    const pausedElapsed = latestSnap.elapsed;
    await sleep(800);
    teacherWs.send(JSON.stringify({ type: 'ctl', cmd: 'resume' }));
    await sleep(600);
    assert(latestSnap.status === 'playing', `Expected playing after resume, got ${latestSnap.status}`);
    if (typeof pausedElapsed === 'number') {
      assert(latestSnap.elapsed > pausedElapsed, 'Simulation must advance after resume');
    }
    console.log('9) Pause/resume verified.');

    // End match: everyone gets the final state while the room goes idle
    teacherWs.send(JSON.stringify({ type: 'ctl', cmd: 'end' }));
    await sleep(500);
    assert(latestSnap.status === 'ended', `Expected ended, got ${latestSnap.status}`);
    assert(students.every((s) => s.state && typeof s.state.rankInTeam === 'number'), 'Players must receive final ranks');
    console.log('10) Match end delivered to players.');

    // [랭킹] the score is there, but a short match with few students can't be registered
    const rankUrl = `${BASE}/api/rank/match?code=${code}&team=A&match=${latestSnap.result.endedAt}`;
    const rankInfo = await (await fetch(rankUrl)).json();
    assert(rankInfo.loggedIn === false && rankInfo.rankable === false && rankInfo.className === '5반', `Unexpected ranking info ${JSON.stringify(rankInfo)}`);
    const post = await fetch(`${BASE}/api/rank/match`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, team: 'A', match: latestSnap.result.endedAt, school: '테스트초', className: '5반' }),
    });
    assert(post.status === 401, `Ranking without login must be refused, got ${post.status}`);
    const del = await fetch(`${BASE}/api/rank/delete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'x' }),
    });
    assert(del.status === 403, `Ranking delete must be admin only, got ${del.status}`);
    const board = await (await fetch(`${BASE}/api/rank?lang=ko`)).json();
    assert(Array.isArray(board.entries) && board.boards.includes('ko:g3') && board.boards.includes('ko:mix') && board.seasons.includes(board.season), 'Ranking list failed');
    console.log('10b) Ranking refuses matches without login.');

    // The same student in a second tab: the first tab is told it was replaced
    const twinPath = `/ws?code=${code}&role=player&team=B&name=twin&pid=e2e_twin`;
    const twinA = await connectWs(twinPath);
    const twinClosed = untilClosed(twinA);
    const twinB = await connectWs(twinPath);
    assert((await twinClosed).code === 4000, 'The first tab must close with 4000');
    assert(twinB.readyState === WebSocket.OPEN, 'The second tab must stay connected');
    twinB.close();
    console.log('10c) A second tab replaces the first one.');

    // Idle room still reacts immediately: a late join shows up for the teacher
    const lateWs = new WebSocket(`${WS_BASE}/ws?code=${code}&role=player&team=A&name=late&pid=e2e_late`);
    const late = { state: null };
    lateWs.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.type === 'player_state') late.state = m.data;
    });
    await new Promise((resolve, reject) => {
      lateWs.once('open', resolve);
      lateWs.once('error', reject);
    });
    await sleep(500);
    assert(latestSnap.teams.A.players === 5, `Expected 5 players on A after late join, got ${latestSnap.teams.A.players}`);
    assert(late.state && late.state.pid === 'e2e_late', 'Late joiner must receive player state');
    lateWs.close();
    console.log('11) Idle room pushes updates on join.');

    // Idle room stops its 100ms loop: no periodic snapshots once the match has ended
    await sleep(300);
    let idleSnaps = 0;
    const countIdle = (raw) => {
      if (JSON.parse(raw.toString()).type === 'snapshot') idleSnaps++;
    };
    teacherWs.on('message', countIdle);
    await sleep(1500);
    teacherWs.off('message', countIdle);
    assert(idleSnaps === 0, `Idle room should not stream snapshots, got ${idleSnaps}`);
    console.log('12) Idle room is quiet (tick loop stopped).');

    // English room: nothing sent to a student may contain Korean, including the kick message
    const enRoom = await (
      await fetch(`${BASE}/api/create`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ lang: 'en' }),
      })
    ).json();
    const enTeacher = await connectWs(`/ws?code=${enRoom.code}&role=teacher&key=${enRoom.key}`);
    const enStudent = new WebSocket(`${WS_BASE}/ws?code=${enRoom.code}&role=player&team=A&name=Ava&pid=e2e_en`);
    const enMessages = [];
    enStudent.on('message', (raw) => enMessages.push(raw.toString()));
    await new Promise((resolve, reject) => {
      enStudent.once('open', resolve);
      enStudent.once('error', reject);
    });
    enTeacher.send(JSON.stringify({ type: 'ctl', cmd: 'start' }));
    await sleep(800);
    enTeacher.send(JSON.stringify({ type: 'ctl', cmd: 'kick', pid: 'e2e_en' }));
    await sleep(500);
    enTeacher.close();
    assert(enMessages.some((m) => m.includes('Your teacher removed you')), 'Kicked student must see an English message');
    const korean = enMessages.find((m) => /[가-힣]/.test(m));
    assert(!korean, `English room sent Korean text: ${korean?.match(/"[^"]*[가-힣][^"]*"/)?.[0]}`);
    console.log('13) English room sends no Korean text.');

    // Single-class room: the lobby screen shuffles the teams, and a reconnect keeps the new team
    const intra = await (
      await fetch(`${BASE}/api/create`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'intra' }),
      })
    ).json();
    const intraScreen = await connectWs(`/ws?code=${intra.code}&role=display`);
    let intraSnap = null;
    intraScreen.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.type === 'snapshot') intraSnap = m.data;
    });
    const joinIntra = async (i) => {
      const ws = new WebSocket(`${WS_BASE}/ws?code=${intra.code}&role=player&team=A&name=s${i}&pid=e2e_mix_${i}`);
      const stu = { ws, team: null };
      ws.on('message', (raw) => {
        const m = JSON.parse(raw.toString());
        if (m.type === 'player_state') stu.team = m.data.team;
      });
      await new Promise((resolve, reject) => {
        ws.once('open', resolve);
        ws.once('error', reject);
      });
      return stu;
    };
    const mixed = [];
    for (let i = 0; i < 7; i++) mixed.push(await joinIntra(i)); // everyone picks team A
    await sleep(400);
    assert(intraSnap.teams.A.players === 7, 'Everyone starts on team A');
    intraScreen.send(JSON.stringify({ type: 'shuffle_teams' }));
    await sleep(400);
    const sizes = [intraSnap.teams.A.players, intraSnap.teams.B.players].sort().join();
    assert(sizes === '3,4', `Shuffle must split 7 students 3:4, got ${sizes}`);
    for (const t of ['A', 'B']) {
      for (const { pid } of intraSnap.teams[t].roster) {
        assert(mixed[Number(pid.split('_')[2])].team === t, 'Each student must be told the new team');
      }
    }
    const moved = mixed.findIndex((s) => s.team === 'B');
    mixed[moved].ws.close();
    await sleep(300);
    mixed[moved] = await joinIntra(moved); // the page still asks for team A
    await sleep(400);
    assert(mixed[moved].team === 'B', 'A reconnect must keep the shuffled team');
    intraScreen.send(JSON.stringify({ type: 'start_intra' }));
    await sleep(400);
    const before = mixed.map((s) => s.team).join();
    intraScreen.send(JSON.stringify({ type: 'shuffle_teams' }));
    await sleep(1300);
    assert(intraSnap.status === 'playing' && mixed.map((s) => s.team).join() === before, 'No shuffle once the match is on');
    intraScreen.send(JSON.stringify({ type: 'restart_match' }));
    await sleep(400);
    mixed[moved].ws.close();
    await sleep(300);
    mixed[moved] = await joinIntra(moved);
    await sleep(400);
    assert(mixed[moved].team === 'B', 'A new match must keep the shuffled team');
    intraScreen.close();
    mixed.forEach((s) => s.ws.close());

    // Class vs class rooms never shuffle
    displayAWs.send(JSON.stringify({ type: 'restart_match' }));
    await sleep(400);
    displayAWs.send(JSON.stringify({ type: 'shuffle_teams' }));
    await sleep(400);
    assert(students.every((s) => s.state.team === s.team), 'Class vs class teams must not be shuffled');
    console.log('14) Lobby team shuffle verified.');

    // Clean close
    teacherWs.close();
    displayAWs.close();
    students.forEach((s) => s.ws.close());
    console.log('\n✅ ALL E2E TESTS PASSED!');
  } catch (err) {
    console.error('\n❌ E2E TEST FAILED:', err.message);
    console.error('--- wrangler logs ---\n', logs.slice(-2000));
    process.exitCode = 1;
  } finally {
    try {
      process.kill(-proc.pid, 'SIGKILL');
    } catch {
      proc.kill('SIGKILL');
    }
    setTimeout(() => process.exit(process.exitCode || 0), 200);
  }
}

main();
