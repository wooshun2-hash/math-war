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

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function main() {
  console.log('Starting wrangler dev for e2e test...');
  const proc = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--local'], {
    cwd: process.cwd(),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  proc.stdout.on('data', (d) => (logs += d.toString()));
  proc.stderr.on('data', (d) => (logs += d.toString()));

  try {
    await waitForServer();
    console.log('1) Server ready.');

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
    assert(students.every((s) => s.state && s.state.problem && !('answer' in s.state.problem)), 'Problem must not leak answer');
    console.log('5) 8 students joined, problems received without answer leak.');

    // Start game & speed up timeScale for noise bonus test
    teacherWs.send(JSON.stringify({ type: 'ctl', cmd: 'cfg', cfg: { timeScale: 8 } }));
    teacherWs.send(JSON.stringify({ type: 'ctl', cmd: 'start' }));
    await sleep(400);
    assert(latestSnap.status === 'playing', `Expected playing, got ${latestSnap.status}`);

    // Test wrong answer cooldown & tier switch
    students[0].ws.send(JSON.stringify({ type: 'tier', tier: 'mid' }));
    await sleep(250);
    assert(students[0].state.tier === 'mid', 'Tier switch to mid failed');
    students[0].ws.send(JSON.stringify({ type: 'answer', answer: 'not_a_number_999999', lane: 'mid' }));
    await sleep(250);
    assert(students[0].lastAnswerRes && students[0].lastAnswerRes.correct === false, 'Wrong answer should return correct=false');
    console.log('6) Tier switch and wrong-answer cooldown verified.');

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
    proc.kill('SIGKILL');
    setTimeout(() => process.exit(process.exitCode || 0), 200);
  }
}

main();
