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
let currentAnswerType = 'number'; // 'number' | 'fraction'
let currentProblemId = null;
let fracSlots = { whole: '', num: '', den: '' };
let activeFracSlot = 'whole'; // 'whole' | 'num' | 'den'
let profile = null;
let ws = null;
let wasKicked = false;
let playerState = null;
let lastSnap = null;
let seenEvents = new Set();

const ansBoxEl = document.getElementById('ans-box');
const fracInputWrapEl = document.getElementById('frac-input-wrap');
const fracSlotEls = {
  whole: document.getElementById('fi-whole'),
  num: document.getElementById('fi-num'),
  den: document.getElementById('fi-den'),
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Convert [[w;n/d]] and [[n/d]] markup to textbook vertical fraction HTML
function renderMathHtml(text) {
  const escaped = escapeHtml(text || '');
  return escaped
    .replace(
      /\[\[(\d+);(\d+)\/(\d+)\]\]/g,
      '<span class="mw-mixed"><span class="mw-mixed-whole">$1</span><span class="mw-frac"><span class="mw-frac-num">$2</span><span class="mw-frac-den">$3</span></span></span>'
    )
    .replace(
      /\[\[(\d+)\/(\d+)\]\]/g,
      '<span class="mw-frac"><span class="mw-frac-num">$1</span><span class="mw-frac-den">$2</span></span>'
    );
}

function setActiveFracSlot(slot) {
  activeFracSlot = slot;
  for (const key of ['whole', 'num', 'den']) {
    fracSlotEls[key]?.classList.toggle('is-active', key === slot);
  }
}

function resetAnswerInputs() {
  inputStr = '';
  fracSlots = { whole: '', num: '', den: '' };
  setActiveFracSlot('whole');
  updateAnsBox();
}

for (const key of ['whole', 'num', 'den']) {
  fracSlotEls[key]?.addEventListener('click', () => setActiveFracSlot(key));
}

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

// Prefill code & team from URL or localStorage
const urlParams = new URLSearchParams(location.search);
const urlCode = urlParams.get('code');
const urlTeam = urlParams.get('team');
const isClassLocked = Boolean(urlCode && /^\d{6}$/.test(urlCode) && (urlTeam === 'A' || urlTeam === 'B'));

const lockedBannerEl = document.getElementById('locked-class-banner');
const lockedTitleEl = document.getElementById('locked-class-title');
const lockedSubEl = document.getElementById('locked-class-sub');
const fieldCodeEl = document.getElementById('field-code');
const fieldTeamEl = document.getElementById('field-team');
const btnJoinEl = document.getElementById('btn-join');

function applyLockedBanner(teamName) {
  if (!isClassLocked || !lockedBannerEl) return;
  lockedBannerEl.classList.remove('hidden');
  lockedBannerEl.classList.toggle('team-b', urlTeam === 'B');
  lockedTitleEl.textContent = `${urlTeam === 'A' ? '🔵' : '🔴'} ${teamName} 전용 입장`;
  lockedSubEl.textContent = `방 코드 ${urlCode} · 이름만 입력하고 바로 입장하세요!`;
  fieldCodeEl?.classList.add('hidden');
  fieldTeamEl?.classList.add('hidden');
  if (btnJoinEl) btnJoinEl.textContent = `${teamName}으로 입장하기`;
}

let lastLookedUpCode = '';
function lookupRoomTeamNames(rawCode) {
  const code = String(rawCode || '').trim();
  const statusEl = document.getElementById('team-lookup-status');
  if (!/^\d{6}$/.test(code)) {
    lastLookedUpCode = '';
    if (!isClassLocked) {
      document.getElementById('pick-a').textContent = '🔵 블루팀';
      document.getElementById('pick-b').textContent = '🔴 레드팀';
    }
    if (statusEl) statusEl.textContent = '(방 코드 6자리 입력 시 자동 표시)';
    return;
  }
  if (code === lastLookedUpCode) return;
  lastLookedUpCode = code;
  if (statusEl) statusEl.textContent = '(방 정보 확인 중...)';
  fetch(`/api/room?code=${encodeURIComponent(code)}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (inCode.value.trim() !== code && urlCode !== code) return;
      if (data && data.exists) {
        document.getElementById('pick-a').textContent = `🔵 ${data.teamA}`;
        document.getElementById('pick-b').textContent = `🔴 ${data.teamB}`;
        if (statusEl) statusEl.textContent = `(${data.teamA} vs ${data.teamB})`;
        if (isClassLocked) {
          applyLockedBanner(urlTeam === 'A' ? data.teamA : data.teamB);
        }
      } else {
        document.getElementById('pick-a').textContent = '🔵 블루팀';
        document.getElementById('pick-b').textContent = '🔴 레드팀';
        if (statusEl) statusEl.textContent = '(방을 찾을 수 없음)';
      }
    })
    .catch(() => {});
}

inCode?.addEventListener('input', () => {
  joinErr.textContent = '';
  lookupRoomTeamNames(inCode.value);
});

try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  if (urlCode) inCode.value = urlCode;
  else if (saved.code) inCode.value = saved.code;
  if (saved.name) inName.value = saved.name;

  if (urlTeam === 'A' || urlTeam === 'B') {
    selectTeam(urlTeam);
  } else if (saved.team === 'B') {
    selectTeam('B');
  }

  if (isClassLocked) {
    applyLockedBanner(urlTeam === 'A' ? '블루팀' : '레드팀');
  }

  // Fetch room team names immediately if a 6-digit code is prefilled
  if (inCode.value && /^\d{6}$/.test(inCode.value.trim())) {
    lookupRoomTeamNames(inCode.value.trim());
  }

  // Auto-rejoin only on same-session reload or when URL explicitly specifies the same room code & team
  const sessionCode = sessionStorage.getItem('mathwar_active_code');
  const teamMatches = !urlTeam || saved.team === urlTeam;
  const shouldAutoRejoin =
    saved.pid &&
    saved.code &&
    saved.name &&
    teamMatches &&
    ((urlCode && urlCode === saved.code) || (!urlCode && sessionCode === saved.code));
  if (shouldAutoRejoin) {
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
    sessionStorage.setItem('mathwar_active_code', profile.code);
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

let wsReconnectTimer = null;
function connectWs() {
  if (!profile) return;
  if (wsReconnectTimer) {
    clearTimeout(wsReconnectTimer);
    wsReconnectTimer = null;
  }
  if (ws) {
    ws._intentionalClose = true;
    try { ws.close(); } catch { /* ignore */ }
  }
  wasKicked = false;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = `${proto}//${location.host}/ws?code=${profile.code}&role=player&team=${profile.team}&name=${encodeURIComponent(profile.name)}&pid=${encodeURIComponent(profile.pid)}`;
  const curWs = new WebSocket(url);
  ws = curWs;

  curWs.addEventListener('message', (ev) => {
    if (ws !== curWs) return;
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (msg.type === 'kicked') {
      wasKicked = true;
      profile = null;
      localStorage.removeItem(STORAGE_KEY);
      sessionStorage.removeItem('mathwar_active_code');
      playView.classList.add('hidden');
      joinView.classList.remove('hidden');
      joinErr.textContent = msg.reason || '선생님이 대기실에서 내보냈습니다.';
      return;
    }
    if (msg.type === 'player_state') {
      playerState = msg.data;
      renderPlayerState();
    } else if (msg.type === 'answer_result') {
      handleAnswerResult(msg.data);
    } else if (msg.type === 'giveup_result') {
      handleGiveUpResult(msg.data);
    } else if (msg.type === 'shop_result') {
      handleShopResult(msg.action, msg.data);
    } else if (msg.type === 'snapshot') {
      lastSnap = msg.data;
      renderSnapshot(msg.data);
    }
  });

  curWs.addEventListener('close', () => {
    if (curWs._intentionalClose || ws !== curWs) return;
    if (!wasKicked && profile) {
      wsReconnectTimer = setTimeout(connectWs, 1500);
    }
  });
}

window.addEventListener('online', () => {
  if (!wasKicked && profile && (!ws || ws.readyState !== WebSocket.OPEN)) {
    connectWs();
  }
});

// Difficulty tabs
for (const btn of document.querySelectorAll('.tier-btn')) {
  btn.addEventListener('click', () => {
    const tier = btn.dataset.tier;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'tier', tier }));
    }
    resetAnswerInputs();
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
  if (k === 'SUBMIT') {
    submitCurrent();
    return;
  }

  if (currentAnswerType === 'fraction') {
    if (k === 'BS') {
      if (fracSlots[activeFracSlot].length > 0) {
        fracSlots[activeFracSlot] = fracSlots[activeFracSlot].slice(0, -1);
      } else if (activeFracSlot === 'den') {
        setActiveFracSlot('num');
      } else if (activeFracSlot === 'num') {
        setActiveFracSlot('whole');
      }
    } else if (k === '/' || k === ' ') {
      // Advance slot: whole -> num -> den -> whole
      const nextSlot = activeFracSlot === 'whole' ? 'num' : activeFracSlot === 'num' ? 'den' : 'whole';
      setActiveFracSlot(nextSlot);
    } else if (/^[0-9]$/.test(k)) {
      if (fracSlots[activeFracSlot].length < 4) {
        fracSlots[activeFracSlot] += k;
      }
    }
    updateAnsBox();
    return;
  }

  if (k === 'BS') {
    inputStr = inputStr.slice(0, -1);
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
  else if (currentAnswerType === 'fraction' && (e.key === 'Tab' || e.key === 'ArrowRight' || e.key === 'ArrowDown')) {
    e.preventDefault();
    handleKey('/');
  } else if (currentAnswerType === 'fraction' && (e.key === 'ArrowLeft' || e.key === 'ArrowUp')) {
    e.preventDefault();
    const prevSlot = activeFracSlot === 'den' ? 'num' : activeFracSlot === 'num' ? 'whole' : 'den';
    setActiveFracSlot(prevSlot);
  } else if (/^[0-9./\- ]$/.test(e.key)) handleKey(e.key);
});

function updateAnsBox() {
  if (currentAnswerType === 'fraction') {
    ansBoxEl.classList.add('hidden');
    fracInputWrapEl.classList.remove('hidden');
    for (const key of ['whole', 'num', 'den']) {
      const el = fracSlotEls[key];
      if (!el) continue;
      const val = fracSlots[key];
      el.textContent = val;
      el.classList.toggle('empty', val.length === 0);
    }
  } else {
    ansBoxEl.classList.remove('hidden');
    fracInputWrapEl.classList.add('hidden');
    ansBoxEl.textContent = inputStr || '\u00a0';
  }
}

function submitCurrent() {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;

  if (currentAnswerType === 'fraction') {
    const w = fracSlots.whole.trim();
    const n = fracSlots.num.trim();
    const d = fracSlots.den.trim();
    const fb = document.getElementById('feedback');

    if (!w && !n && !d) return;
    if ((n && !d) || (!n && d)) {
      fb.style.color = '#8a6d1b';
      fb.textContent = '분자와 분모를 모두 입력하세요. (자연수 정답은 왼쪽 자연수 칸에만 입력!)';
      return;
    }
    let payloadStr = '';
    if (w && n && d) payloadStr = `${w} ${n}/${d}`;
    else if (n && d) payloadStr = `${n}/${d}`;
    else payloadStr = w;

    ws.send(JSON.stringify({ type: 'answer', answer: payloadStr, lane: selectedLane }));
    return;
  }

  if (!inputStr.trim()) return;
  ws.send(JSON.stringify({ type: 'answer', answer: inputStr.trim(), lane: selectedLane }));
}

// Give up & Gold Shop buttons
document.getElementById('btn-giveup')?.addEventListener('click', () => {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ type: 'giveup' }));
});

document.getElementById('btn-potion')?.addEventListener('click', () => {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ type: 'buy_potion' }));
});

for (const btn of document.querySelectorAll('.shop-btn[data-stat]')) {
  btn.addEventListener('click', () => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: 'upgrade_stat', stat: btn.dataset.stat }));
  });
}

function handleGiveUpResult(res) {
  const fb = document.getElementById('feedback');
  if (!res.ok) {
    fb.style.color = '#8a6d1b';
    fb.textContent = '전투 진행 중에만 문제를 넘길 수 있습니다.';
    return;
  }
  resetAnswerInputs();
  fb.style.color = '#c92a2a';
  fb.textContent = `🏳️ 문제 포기! 성채 체력 -${res.hpPenalty || 2} · 새 문제를 받았습니다.`;
}

function handleShopResult(action, res) {
  if (!res) return;
  if (!res.ok) {
    if (res.reason === 'no_gold') showToast(`🪙 골드가 부족합니다! (${res.cost}G 필요)`);
    else if (res.reason === 'full_hp') showToast('🏰 성채 체력이 이미 가득 찼습니다!');
    else if (res.reason === 'max_level') showToast('✨ 이미 최대 레벨입니다!');
    else if (res.reason === 'not_playing') showToast('전투 진행 중에만 사용할 수 있습니다.');
    return;
  }
  if (action === 'potion') {
    showToast(`🧪 성채 회복 포션 사용! 우리 성채 체력 +${res.healed} HP!`);
  } else if (action === 'stat') {
    const names = { atk: '⚔️ 공격력', spd: '⚡ 공격속도', def: '🛡️ 방어력' };
    showToast(`${names[res.stat] || res.stat} Lv.${res.level} 강화 완료!`);
  }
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
    resetAnswerInputs();
    fb.style.color = '#1e7e34';
    const eliteTxt = res.elites > 0 ? ` + ✨황금정예 ${res.elites}` : '';
    const objTxt = res.objPts > 0 ? ` · 쟁탈전 +${res.objPts}점!` : '';
    fb.textContent = `✅ 정답! ${LANE_LABELS[res.lane]} 병사 ${res.soldiers}${eliteTxt} 출격! (+${res.gold}G · +${res.exp} EXP${objTxt})`;
    if (res.heroTriggered) {
      showToast(`✨ 5연속 정답! 황금 정예 기사 출격!!`);
    }
  } else {
    fb.style.color = '#c92a2a';
    fb.textContent = `❌ 오답! 성채 체력 -${res.hpPenalty || 2} · ${res.cooldown}초 뒤 다시 도전하세요.`;
  }
}

function renderPlayerState() {
  if (!playerState) return;
  const myGold = playerState.gold ?? 0;
  document.getElementById('st-streak').textContent = `🔥 ${playerState.streak}연속`;
  document.getElementById('st-solved').textContent = `✅ ${playerState.solved}문제`;
  document.getElementById('st-gold').textContent = `🪙 ${myGold}G`;

  // 5-Streak Golden Knight gauge
  const mod = playerState.streak > 0 ? (playerState.streak % 5 === 0 ? 5 : playerState.streak % 5) : 0;
  const dots = document.querySelectorAll('#hero-dots .hero-dot');
  dots.forEach((d, idx) => d.classList.toggle('on', idx < mod));
  const hgTxt = document.getElementById('hero-gauge-txt');
  if (hgTxt) hgTxt.textContent = mod === 4 ? '4/5 다음 정답 시 소환!' : `${mod}/5`;
  const shopGoldEl = document.getElementById('shop-gold-label');
  if (shopGoldEl) shopGoldEl.textContent = `보유 ${myGold}G`;

  // Update personal gold shop buttons
  const maxLv = playerState.maxStatLevel ?? 10;
  for (const [stat, lvKey, costKey] of [
    ['atk', 'atkLevel', 'atkCost'],
    ['spd', 'spdLevel', 'spdCost'],
    ['def', 'defLevel', 'defCost'],
  ]) {
    const lv = playerState[lvKey] ?? 0;
    const cost = playerState[costKey] ?? 30;
    const btn = document.getElementById(`btn-up-${stat}`);
    const lvEl = document.getElementById(`lv-${stat}`);
    const costEl = document.getElementById(`cost-${stat}`);
    if (lvEl) lvEl.textContent = `Lv.${lv}`;
    if (costEl) costEl.textContent = lv >= maxLv ? 'MAX' : `${cost}G`;
    if (btn) btn.disabled = lv >= maxLv || myGold < cost;
  }
  const potionCost = playerState.potionCost ?? 150;
  const potionBtn = document.getElementById('btn-potion');
  const potionCostEl = document.getElementById('cost-potion');
  if (potionCostEl) potionCostEl.textContent = `${potionCost}G`;
  if (potionBtn) potionBtn.disabled = myGold < potionCost;

  document.querySelectorAll('.tier-btn').forEach((b) => b.classList.toggle('active', b.dataset.tier === playerState.tier));

  if (playerState.problem) {
    const prob = playerState.problem;
    const isNewProblem = prob.id !== currentProblemId;
    currentProblemId = prob.id;
    currentAnswerType = prob.answerType === 'fraction' ? 'fraction' : 'number';
    if (isNewProblem) {
      resetAnswerInputs();
    } else {
      updateAnsBox();
    }
    document.getElementById('prob-hint').textContent = prob.hint || '초등 수학';
    document.getElementById('prob-text').innerHTML = renderMathHtml(prob.text);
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

  // Live Objective Bar & Team Buff/Bounty Pill for student
  const objBar = document.getElementById('stu-obj-bar');
  const obj = snap.objective;
  if (objBar && obj) {
    if (snap.status === 'playing' && obj.active) {
      objBar.classList.remove('hidden');
      const isBaron = obj.type === 'baron';
      objBar.classList.toggle('baron', isBaron);
      document.getElementById('stu-obj-title').textContent = isBaron
        ? '👑 바론 내셔 쟁탈전! (정답 시 점수 획득)'
        : '🐉 화염 드래곤 쟁탈전! (정답 시 점수 획득)';
      const myScore = profile.team === 'A' ? obj.scoreA : obj.scoreB;
      const oppScore = profile.team === 'A' ? obj.scoreB : obj.scoreA;
      document.getElementById('stu-obj-score').textContent = `우리 ${myScore} vs ${oppScore} · ${obj.remaining}s`;
      const tot = obj.scoreA + obj.scoreB;
      const pctA = tot > 0 ? Math.max(8, Math.min(92, (obj.scoreA / tot) * 100)) : 50;
      document.getElementById('stu-obj-a').style.width = `${pctA}%`;
      document.getElementById('stu-obj-b').style.width = `${100 - pctA}%`;
    } else {
      objBar.classList.add('hidden');
    }
  }

  const buffPill = document.getElementById('stu-buff-pill');
  const myTmSnap = snap.teams?.[profile.team];
  if (buffPill && myTmSnap) {
    buffPill.classList.remove('baron');
    if (myTmSnap.buffType && myTmSnap.buffRemaining > 0) {
      buffPill.classList.remove('hidden');
      if (myTmSnap.buffType === 'baron') {
        buffPill.classList.add('baron');
        buffPill.textContent = `👑 바론 버프 공1.6x (${myTmSnap.buffRemaining}s)`;
      } else {
        buffPill.textContent = `🔥 드래곤 광폭화 공1.45x (${myTmSnap.buffRemaining}s)`;
      }
    } else if (myTmSnap.underdog && snap.status === 'playing') {
      buffPill.classList.remove('hidden');
      buffPill.textContent = '🔥 역전 보너스 EXP·G +35%';
    } else {
      buffPill.classList.add('hidden');
    }
  }

  // Upgrade, objective & noise bonus toasts for my team
  for (const ev of snap.events || []) {
    if (seenEvents.has(ev.id)) continue;
    seenEvents.add(ev.id);
    if (ev.type === 'obj_start') {
      showToast(ev.objType === 'baron' ? '👑 바론 내셔 출현! 60초 쟁탈전 시작!' : '🐉 화염 드래곤 출현! 60초 쟁탈전 시작!');
    } else if (ev.type === 'obj_win') {
      const wName = snap.teams?.[ev.team]?.name || ev.team;
      showToast(ev.team === profile.team ? `🏆 우리 반 ${ev.label} 처치! 버프 발동!` : `⚠️ ${wName}이(가) ${ev.label}을(를) 처치했습니다!`);
    } else if (ev.team === profile.team) {
      if (ev.type === 'army_upgrade') {
        showToast(`⚔️ ${ev.label} 달성! (전 병력 공·방 +${ev.pct || ev.level * 12}%)`);
      } else if (ev.type === 'tower_build' || ev.type === 'tower_upgrade' || ev.type === 'base_upgrade') {
        showToast(`🏰 자동 업그레이드 완료: ${ev.label}!`);
      } else if (ev.type === 'noise_bonus') {
        showToast(`🤫 정숙 보너스! 지원군 +${ev.n} 출격!`);
      }
    }
  }

  // Lobby / Plan / Ended / Battle screen switching
  const lobbyEl = document.getElementById('stu-lobby');
  const planEl = document.getElementById('stu-plan');
  const battleEl = document.getElementById('stu-battle');

  if (snap.status === 'lobby') {
    lobbyEl?.classList.remove('hidden');
    planEl.classList.add('hidden');
    battleEl.classList.add('hidden');

    const myTm = snap.teams[profile.team];
    const badgeEl = document.getElementById('stu-lobby-badge');
    const titleEl = document.getElementById('stu-lobby-title');
    const cdEl = document.getElementById('stu-lobby-countdown');
    const msgEl = document.getElementById('stu-lobby-msg');

    if (badgeEl) {
      badgeEl.className = `stu-lobby-badge ${profile.team === 'B' ? 'team-b' : ''}`;
      badgeEl.textContent = `${myTm.name} · ${profile.name} 입장 완료 (${myTm.players}명 대기 중)`;
    }
    const cd = snap.autoStartRemaining || 0;
    if (cd > 0) {
      if (titleEl) titleEl.textContent = '⚔️ 곧 전투가 시작됩니다!';
      if (cdEl) {
        cdEl.classList.remove('hidden');
        cdEl.textContent = `${cd}`;
      }
      if (msgEl) msgEl.textContent = '양 반 모두 준비완료! 카운트다운이 끝나면 문제가 시작됩니다!';
    } else {
      if (titleEl) titleEl.textContent = '전투 시작 대기 중...';
      if (cdEl) cdEl.classList.add('hidden');
      if (msgEl) msgEl.innerHTML = '선생님이 전투를 시작하면 자동으로 문제가 나타납니다.<br/>잠시만 기다려 주세요!';
    }
  } else if (snap.status === 'ended' && snap.result) {
    lobbyEl?.classList.remove('hidden');
    planEl.classList.add('hidden');
    battleEl.classList.add('hidden');

    const r = snap.result;
    const titleEl = document.getElementById('stu-lobby-title');
    const cdEl = document.getElementById('stu-lobby-countdown');
    const msgEl = document.getElementById('stu-lobby-msg');
    if (cdEl) cdEl.classList.add('hidden');
    if (titleEl) {
      titleEl.textContent = r.winner === 'draw' ? '🤝 경기 종료 · 무승부!' : `🏆 ${snap.teams[r.winner].name} 승리!`;
    }
    if (msgEl) {
      msgEl.textContent = `승리 사유: ${r.winReason} · 수고했습니다!`;
    }
  } else if (snap.status === 'plan') {
    lobbyEl?.classList.add('hidden');
    planEl.classList.remove('hidden');
    battleEl.classList.add('hidden');
    const sec = snap.stageRemaining;
    document.getElementById('stu-plan-sec').textContent =
      `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
    const tm = snap.teams[profile.team];
    document.getElementById('stu-plan-base').textContent = `우리 반 군단 Lv${tm.armyLevel ?? 0} (공·방 +${(tm.armyLevel ?? 0) * 12}%) · 성채 ${tm.baseHp}/${tm.baseMaxHp}`;
    const teamExp = tm.exp ?? 0;
    document.getElementById('stu-plan-upg').textContent = tm.nextUpgrade
      ? `다음 전체 강화: ${tm.nextUpgrade.label} (${teamExp} / ${tm.nextUpgrade.cost} EXP)`
      : '최대 강화 달성!';
    const slots = profile.team === 'A' ? [0, 1] : [3, 2];
    document.getElementById('stu-plan-lanes').innerHTML = LANE_IDS.map((id) => {
      const l = snap.lanes[id];
      const txt = slots.map((s) => (l.towers[s].level > 0 ? `${l.towers[s].level}차` : '파괴됨')).join(' / ');
      return `<div>• ${LANE_LABELS[id]}: 포탑 [${txt}]</div>`;
    }).join('');
  } else {
    lobbyEl?.classList.add('hidden');
    planEl.classList.add('hidden');
    battleEl.classList.remove('hidden');
  }
}
