// Demo bots runner: attaches N bots via WebSocket to a live room for 3D display testing
// Usage: node test/bots.js <ROOM_CODE> [count=16] [wsBase=ws://127.0.0.1:8787]
import WebSocket from 'ws';

const code = process.argv[2];
const count = Number(process.argv[3] || 16);
const wsBase = process.argv[4] || 'ws://127.0.0.1:8787';

if (!code || !/^\d{6}$/.test(code)) {
  console.error('Usage: node test/bots.js <6-DIGIT-CODE> [count=16] [wsBase]');
  process.exit(1);
}

const LANES = ['top', 'mid', 'bot'];
const TIERS = ['easy', 'mid', 'hard'];

// Simple local solver for demo bots (parses arithmetic expressions from problem text if possible,
// otherwise answers periodically). For full showcase, bots solve basic math strings directly.
function trySolveText(text) {
  let m;
  if ((m = text.match(/^(\d+(?:\.\d+)?)\s*\+\s*(\d+(?:\.\d+)?)\s*=/))) return Number(m[1]) + Number(m[2]);
  if ((m = text.match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*=/))) return Number(m[1]) - Number(m[2]);
  if ((m = text.match(/^(\d+(?:\.\d+)?)\s*×\s*(\d+(?:\.\d+)?)\s*=/))) return Number(m[1]) * Number(m[2]);
  if ((m = text.match(/^(\d+(?:\.\d+)?)\s*÷\s*(\d+(?:\.\d+)?)\s*=/))) return Number(m[1]) / Number(m[2]);
  if ((m = text.match(/^(\d+)\/(\d+)\s*\+\s*(\d+)\/(\d+)/))) return Number(m[1]) / Number(m[2]) + Number(m[3]) / Number(m[4]);
  if ((m = text.match(/가로 (\d+)cm, 세로 (\d+)cm인 직사각형/))) return Number(m[1]) * Number(m[2]);
  if ((m = text.match(/밑변 (\d+)cm, 높이 (\d+)cm인 삼각형/))) return (Number(m[1]) * Number(m[2])) / 2;
  if ((m = text.match(/^(\d+)\s*:\s*(\d+)의 비율/))) return Number(m[1]) / Number(m[2]);
  if ((m = text.match(/^(\d+)명 중 (\d+)명/))) return (Number(m[2]) / Number(m[1])) * 100;
  if ((m = text.match(/세 수 (\d+), (\d+), (\d+)의 평균/))) return (Number(m[1]) + Number(m[2]) + Number(m[3])) / 3;
  if ((m = text.match(/□ × (\d+) \+ (\d+) = (\d+)/))) return (Number(m[3]) - Number(m[2])) / Number(m[1]);
  return null;
}

console.log(`Connecting ${count} demo bots to room ${code} at ${wsBase}...`);

for (let i = 0; i < count; i++) {
  const team = i % 2 === 0 ? 'A' : 'B';
  const pid = `demobot_${team}_${i}`;
  const name = `${team === 'A' ? '청기사' : '적기사'}${Math.floor(i / 2) + 1}`;
  const ws = new WebSocket(`${wsBase}/ws?code=${code}&role=player&team=${team}&name=${encodeURIComponent(name)}&pid=${pid}`);

  let problem = null;
  ws.on('open', () => {
    const tier = TIERS[i % 2 === 0 ? 0 : 0]; // easy for reliable fast solving in live demo
    ws.send(JSON.stringify({ type: 'tier', tier }));
  });

  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    if (msg.type === 'player_state' && msg.data?.problem) {
      problem = msg.data.problem;
    }
  });

  setInterval(() => {
    if (ws.readyState !== WebSocket.OPEN || !problem) return;
    const ans = trySolveText(problem.text);
    if (ans !== null) {
      const lane = LANES[Math.floor(Math.random() * 3)];
      ws.send(JSON.stringify({ type: 'answer', answer: String(ans), lane }));
      problem = null;
    }
  }, 2500 + Math.floor(Math.random() * 2500));
}
