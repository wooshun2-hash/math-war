// Student Play Client: persistent pid rejoin, touch keypad, lane selection, upgrade toasts
import { LANE_IDS, LANE_LABELS } from '../../shared/map.js';

const STORAGE_KEY = 'mathwar_student_profile';

const joinView = document.getElementById('join-view');
const playView = document.getElementById('play-view');
const inCode = document.getElementById('in-code');
const inName = document.getElementById('in-name');
const joinErr = document.getElementById('join-err');
const toastEl = document.getElementById('toast');

let selectedTeam = 'A';
let selectedLane = 'mid';
let inputStr = '';
let profile = null;
let ws = null;
let playerState = null;
let lastSnap = null;
let seenEvents = new Set();

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.add('hidden'), 3200);
}

function getOrCreatePid() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    if (saved.pid) return saved.pid;
  } catch {
    // ignore
  }
  return `stu_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// Prefill code from URL or localStorage
const urlCode = new URLSearchParams(location.search).get('code');
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  if (urlCode) inCode.value = urlCode;
  else if (saved.code) inCode.value = saved.code;
  if (saved.name) inName.value = saved.name;
  if (saved.team === 'B') selectTeam('B');
  // Auto-rejoin if same code & saved profile exists
  if (saved.pid && saved.code && saved.name && (!urlCode || urlCode === saved.code)) {
    verifyAndConnect(saved);
  }
} catch {
  // ignore
}

function selectTeam(t) {
  selectedTeam = t;
  document.getElementById('pick-a').classList.toggle('active', t === 'A');
  document.getElementById('pick-b').classList.toggle('active', t === 'B');
}

document.getElementById('pick-a').addEventListener('click', () => selectTeam('A'));
document.getElementById('pick-b').addEventListener('click', () => selectTeam('B'));

document.getElementById('btn-join').addEventListener('click', async () => {
  const code = inCode.value.trim();
  const name = inName.value.trim();
  if (!/^\d{6}$/.test(code)) {
    joinErr.textContent = '6자리 숫자 방 코드를 입력하세요.';
    return;
  }
  if (!name) {
    joinErr.textContent = '이름을 입력하세요.';
    return;
  }
  joinErr.textContent = '방 확인 중...';
  const prof = { pid: getOrCreatePid(), code, team: selectedTeam, name };
  await verifyAndConnect(prof);
});

async function verifyAndConnect(prof) {
  try {
    const res = await fetch(`/api/room?code=${encodeURIComponent(prof.code)}`);
    const data = await res.json();
    if (!res.ok || !data.exists) {
      joinErr.textContent = '존재하지 않는 방 코드입니다.';
      return;
    }
    profile = prof;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    document.getElementById('pick-a').textContent = `🔵 ${data.teamA}`;
    document.getElementById('pick-b').textContent = `🔴 ${data.teamB}`;
    document.getElementById('me-label').textContent = `${prof.team === 'A' ? data.teamA : data.teamB} · ${prof.name}`;

    joinView.classList.add('hidden');
    playView.classList.remove('hidden');
    connectWs();
  } catch (err) {
    joinErr.textContent = `접속 오류: ${err.message}`;
  }
}

function connectWs() {
  if (!profile) return;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = `${proto}//${location.host}/ws?code=${profile.code}&role=player&team=${profile.team}&name=${encodeURIComponent(profile.name)}&pid=${encodeURIComponent(profile.pid)}`;
  ws = new WebSocket(url);

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === 'player_state') {
      playerState = msg.data;
      renderPlayerState();
    } else if (msg.type === 'answer_result') {
      handleAnswerResult(msg.data);
    } else if (msg.type === 'snapshot') {
      lastSnap = msg.data;
      renderSnapshot(msg.data);
    }
  });

  ws.addEventListener('close', () => {
    setTimeout(connectWs, 2000);
  });
}

// Difficulty tabs
for (const btn of document.querySelectorAll('.tier-btn')) {
  btn.addEventListener('click', () => {
    const tier = btn.dataset.tier;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'tier', tier }));
    }
    inputStr = '';
    updateAnsBox();
  });
}

// Lane cards
for (const card of document.querySelectorAll('.lane-card')) {
  card.addEventListener('click', () => {
    selectedLane = card.dataset.lane;
    document.querySelectorAll('.lane-card').forEach((c) => c.classList.toggle('active', c.dataset.lane === selectedLane));
  });
}

// Touch keypad + physical keyboard support
function handleKey(k) {
  if (k === 'BS') {
    inputStr = inputStr.slice(0, -1);
  } else if (k === 'SUBMIT') {
    submitCurrent();
    return;
  } else if (inputStr.length < 16) {
    inputStr += k;
  }
  updateAnsBox();
}

for (const btn of document.querySelectorAll('.kbtn')) {
  btn.addEventListener('click', () => handleKey(btn.dataset.k));
}

window.addEventListener('keydown', (e) => {
  if (playView.classList.contains('hidden')) return;
  if (e.key === 'Enter') handleKey('SUBMIT');
  else if (e.key === 'Backspace') handleKey('BS');
  else if (/^[0-9./\- ]$/.test(e.key)) handleKey(e.key);
});

function updateAnsBox() {
  document.getElementById('ans-box').textContent = inputStr || '\u00a0';
}

function submitCurrent() {
  if (!inputStr.trim() || !ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ type: 'answer', answer: inputStr.trim(), lane: selectedLane }));
}

function handleAnswerResult(res) {
  const fb = document.getElementById('feedback');
  if (!res.ok) {
    if (res.reason === 'cooldown') {
      fb.style.color = '#c92a2a';
      fb.textContent = `⏳ 쿨다운 중... (${res.remaining}초)`;
    } else if (res.reason === 'not_playing') {
      fb.style.color = '#8a6d1b';
      fb.textContent = '전투 진행 중에만 출격할 수 있습니다.';
    }
    return;
  }
  if (res.correct) {
    inputStr = '';
    updateAnsBox();
    fb.style.color = '#1e7e34';
    const eliteTxt = res.elites > 0 ? ` + 정예 ${res.elites}` : '';
    fb.textContent = `✅ 정답! ${LANE_LABELS[res.lane]}에 병사 ${res.soldiers}${eliteTxt} 출격! (+${res.gold}G)`;
  } else {
    fb.style.color = '#c92a2a';
    fb.textContent = `❌ 오답! ${res.cooldown}초 뒤 다시 도전하세요.`;
  }
}

function renderPlayerState() {
  if (!playerState) return;
  document.getElementById('st-streak').textContent = `🔥 ${playerState.streak}연속`;
  document.getElementById('st-solved').textContent = `✅ ${playerState.solved}문제`;
  document.getElementById('st-gold').textContent = `🪙 ${playerState.goldEarned}G`;

  document.querySelectorAll('.tier-btn').forEach((b) => b.classList.toggle('active', b.dataset.tier === playerState.tier));

  if (playerState.problem) {
    document.getElementById('prob-hint').textContent = playerState.problem.hint || '6학년 수학';
    document.getElementById('prob-text').textContent = playerState.problem.text;
    const pct = Math.max(0, Math.min(100, (playerState.problemRemaining / playerState.problemTimeout) * 100));
    document.getElementById('prob-time-fill').style.width = `${pct}%`;
  }
}

function renderSnapshot(snap) {
  if (!profile) return;

  // Update lane progress bars
  for (const id of LANE_IDS) {
    const l = snap.lanes[id];
    const pctA = Math.round(l.frontFrac * 100);
    document.getElementById(`lbar-${id}`).style.width = `${pctA}%`;
    const myPct = profile.team === 'A' ? pctA : 100 - pctA;
    document.getElementById(`lpct-${id}`).textContent = `우리 진격 ${myPct}%`;
  }

  // Upgrade & noise bonus toasts for my team
  for (const ev of snap.events || []) {
    if (seenEvents.has(ev.id)) continue;
    seenEvents.add(ev.id);
    if (ev.team === profile.team) {
      if (ev.type === 'tower_build' || ev.type === 'tower_upgrade' || ev.type === 'base_upgrade') {
        showToast(`🏰 자동 업그레이드 완료: ${ev.label}!`);
      } else if (ev.type === 'noise_bonus') {
        showToast(`🤫 정숙 보너스! 지원군 +${ev.n} 출격!`);
      }
    }
  }

  // Plan timeout panel
  const planEl = document.getElementById('stu-plan');
  const battleEl = document.getElementById('stu-battle');
  if (snap.status === 'plan') {
    planEl.classList.remove('hidden');
    battleEl.classList.add('hidden');
    const sec = snap.stageRemaining;
    document.getElementById('stu-plan-sec').textContent =
      `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
    const tm = snap.teams[profile.team];
    document.getElementById('stu-plan-base').textContent = `우리 반 성채 Lv${tm.baseLevel} (체력 ${tm.baseHp}/${tm.baseMaxHp})`;
    document.getElementById('stu-plan-upg').textContent = tm.nextUpgrade
      ? `다음 자동 업그레이드: ${tm.nextUpgrade.label} (${tm.gold.toFixed(1)}/${tm.nextUpgrade.cost}G)`
      : '모든 자동 업그레이드 완료!';
    const slots = profile.team === 'A' ? [0, 1] : [3, 2];
    document.getElementById('stu-plan-lanes').innerHTML = LANE_IDS.map((id) => {
      const l = snap.lanes[id];
      const txt = slots.map((s) => (l.towers[s].level > 0 ? `Lv${l.towers[s].level}` : '빈 슬롯')).join(' / ');
      return `<div>• ${LANE_LABELS[id]}: 거점 [${txt}]</div>`;
    }).join('');
  } else {
    planEl.classList.add('hidden');
    battleEl.classList.remove('hidden');
  }
}
