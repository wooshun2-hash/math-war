// Student Play Client: persistent pid rejoin, touch keypad, lane selection, upgrade toasts (KO / EN)
import { LANE_IDS, LANE_LABELS } from '../../shared/map.js';
import { IS_EN, L } from '../../shared/i18n.js';
import { CLOSE_REPLACED, reconnectDelay } from '../../shared/reconnect.js';

const LANE_LABELS_EN = { top: 'Top Lane', mid: 'Mid Lane', bot: 'Bot Lane' };
const laneLabel = (id) => (IS_EN ? LANE_LABELS_EN[id] || id : LANE_LABELS[id] || id);

const STORAGE_KEY = 'mathwar_student_profile';

function applyPlayStaticI18n() {
  if (!IS_EN) return;
  document.documentElement.lang = 'en';
  document.title = 'Math War · Student Battle';

  const setText = (sel, txt) => {
    const el = document.querySelector(sel);
    if (el) el.textContent = txt;
  };
  setText('#join-view h1', 'Join the Battle');
  setText('#field-code label', 'Room Code (6 digits)');
  const codeIn = document.getElementById('in-code');
  if (codeIn) codeIn.placeholder = 'e.g. 123456';
  setText('#code-lookup-hint', 'Team buttons will appear once you enter a valid 6-digit code.');
  const teamLbl = document.querySelector('#field-team label');
  if (teamLbl) {
    teamLbl.innerHTML = 'Choose Your Team <span id="team-lookup-status" style="color:var(--gold-bright);font-weight:700;"></span>';
  }
  const nameLbl = document.querySelectorAll('#join-view .field label')[2];
  if (nameLbl) nameLbl.textContent = 'Your Name';
  const nameIn = document.getElementById('in-name');
  if (nameIn) nameIn.placeholder = 'Enter your name';
  setText('#btn-join', 'Join Battle');

  setText('#stu-conn-banner', '⚠️ Connection lost. Reconnecting automatically...');
  setText('#stu-paused h2', '⏸️ Match Paused');
  const pauseP = document.querySelector('#stu-paused p');
  if (pauseP) pauseP.innerHTML = 'The teacher paused the match.<br/>Your problem will resume automatically.';

  const repLabels = document.querySelectorAll('#stu-ended .report-label');
  const enRepLabels = ['Solved', 'Accuracy', 'Best Streak', 'Knights Deployed'];
  repLabels.forEach((el, i) => {
    if (enRepLabels[i]) el.textContent = enRepLabels[i];
  });
  const repSubs = document.querySelectorAll('#stu-ended .report-sub');
  if (repSubs[1]) repSubs[1].textContent = 'Correct / Attempts';
  if (repSubs[2]) repSubs[2].textContent = 'Golden Knight every 5!';

  const planH2 = document.querySelector('#stu-plan h2');
  if (planH2) planH2.innerHTML = 'Tactical Timeout (<span id="stu-plan-sec">01:00</span>)';

  const heroSpan = document.querySelector('.stu-hero-gauge > span');
  if (heroSpan) heroSpan.textContent = '✨ Golden Knight';

  const tierBtns = document.querySelectorAll('.tier-btn');
  if (tierBtns[0]) tierBtns[0].innerHTML = 'Easy · 🛡️ Warrior<small>1 unit · 8G · vs Cavalry</small>';
  if (tierBtns[1]) tierBtns[1].innerHTML = 'Med · 🏹 Archer<small>2 units · 30G · vs Warrior</small>';
  if (tierBtns[2]) tierBtns[2].innerHTML = 'Hard · 🐎 Cavalry<small>3 units · 75G · vs Archer</small>';

  setText('#btn-giveup', '🏳️ Skip');
  const fiW = document.getElementById('fi-whole');
  const fiN = document.getElementById('fi-num');
  const fiD = document.getElementById('fi-den');
  if (fiW) fiW.dataset.placeholder = 'Whole';
  if (fiN) fiN.dataset.placeholder = 'Num';
  if (fiD) fiD.dataset.placeholder = 'Den';
  setText('.frac-input-tip', 'Mixed, improper, or proper fractions accepted. Whole numbers go in the left box!');

  const laneTitles = document.querySelectorAll('.lane-title');
  if (laneTitles[0]) laneTitles[0].textContent = 'Top Lane';
  if (laneTitles[1]) laneTitles[1].textContent = 'Mid Lane';
  if (laneTitles[2]) laneTitles[2].textContent = 'Bot Lane';

  const spBtn = document.querySelector('.kbtn[data-k=" "]');
  if (spBtn) spBtn.textContent = 'Space';
  const subBtn = document.querySelector('.kbtn[data-k="SUBMIT"]');
  if (subBtn) subBtn.textContent = 'Deploy Knights';

  const shopHeadSpan = document.querySelector('.shop-head > span');
  if (shopHeadSpan) shopHeadSpan.textContent = '🪙 Knight Upgrade Shop (Applies to your knights)';
  const shopTitles = document.querySelectorAll('.shop-title');
  if (shopTitles[0]) shopTitles[0].textContent = '⚔️ Attack';
  if (shopTitles[1]) shopTitles[1].textContent = '⚡ Speed';
  if (shopTitles[2]) shopTitles[2].textContent = '🛡️ Defense';
  if (shopTitles[3]) shopTitles[3].textContent = '🧪 Heal Potion';
  const potionLv = document.querySelector('#btn-potion .shop-lv');
  if (potionLv) potionLv.textContent = 'HP +60';
}

applyPlayStaticI18n();

const joinView = document.getElementById('join-view');
const playView = document.getElementById('play-view');
const inCode = document.getElementById('in-code');
const inName = document.getElementById('in-name');
const joinErr = document.getElementById('join-err');
const toastEl = document.getElementById('toast');

let selectedTeam = null;
let verifiedRoomData = null;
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
// One wrapping span keeps the sentence flowing (.prob-text is a flex box), and .mw-keep
// holds a unit or particle on the same line as the fraction before it.
// Which words must stay on one line: "3.2 × 24는", "2 : 3으로", "(원주율 3)", "몇 개인가요?", "8 cm"
function staysTogether(a, b, group) {
  const isSign = (w) => /^([-+×÷=:]|\.\.\.)$/.test(w);
  const open = (group.match(/[(「]/g) || []).length > (group.match(/[)」]/g) || []).length;
  if (open || isSign(a) || isSign(b)) return true;
  if (/\d$/.test(a) && /^(cm|mm|km|m|kg|g|L|mL)(?![a-z])/.test(b)) return true;
  if (/^때[,는]?$/.test(b)) return true;
  if (/^(가로|세로|높이|밑변|윗변|아랫변)$/.test(a) && /^\d/.test(b)) return true;
  if (group.length > 12 || /[.,?]$/.test(a)) return false;
  return /^(몇|한|두|세|네)$/.test(a) || /^(수|데|중)(?:[은는이가를와에의도]|마다)?[,?]?$/.test(b);
}

function renderMathHtml(text) {
  const groups = [];
  let last = '.';
  for (const word of escapeHtml(text || '').split(' ')) {
    if (word === '—') {
      // "규칙: 2, 4, 6, □ — □는?": on one line the dash reads as a minus sign
      groups.push('<br>');
      last = '.';
      continue;
    }
    const sign = word === '-' ? '−' : word; // a real minus sign, wider than a hyphen
    if (staysTogether(last, word, groups[groups.length - 1] || '')) groups[groups.length - 1] += ` ${sign}`;
    else groups.push(sign);
    last = word;
  }
  const html = groups
    .map((g) => (g !== '<br>' && /[ □△○(]|\[\[/.test(g) ? `<span class="mw-keep">${g}</span>` : g))
    .join(' ')
    .replace(
      /\[\[(\d+);(\d+)\/(\d+)\]\]/g,
      '<span class="mw-mixed"><span class="mw-mixed-whole">$1</span><span class="mw-frac"><span class="mw-frac-num">$2</span><span class="mw-frac-den">$3</span></span></span>'
    )
    .replace(
      /\[\[(\d+)\/(\d+)\]\]/g,
      '<span class="mw-frac"><span class="mw-frac-num">$1</span><span class="mw-frac-den">$2</span></span>'
    );
  return `<span>${html}</span>`;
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
  lockedTitleEl.textContent = `${urlTeam === 'A' ? '🔵' : '🔴'} ${L(`${teamName} 전용 입장`, `${teamName} Direct Join`)}`;
  lockedSubEl.textContent = L(
    `방 코드 ${urlCode} · 이름만 입력하고 바로 입장하세요!`,
    `Room ${urlCode} · Just enter your name to join!`
  );
  fieldCodeEl?.classList.add('hidden');
  fieldTeamEl?.classList.add('hidden');
  if (btnJoinEl) btnJoinEl.textContent = L(`${teamName}으로 입장하기`, `Join ${teamName}`);
}

let lastLookedUpCode = '';
function lookupRoomTeamNames(rawCode) {
  const code = String(rawCode || '').trim();
  const statusEl = document.getElementById('team-lookup-status');
  const hintEl = document.getElementById('code-lookup-hint');
  if (!/^\d{6}$/.test(code)) {
    lastLookedUpCode = '';
    verifiedRoomData = null;
    if (!isClassLocked) {
      fieldTeamEl?.classList.add('hidden');
      selectTeam(null);
    }
    if (statusEl) statusEl.textContent = '';
    if (hintEl) {
      hintEl.style.color = 'var(--text-muted)';
      hintEl.textContent = L('방 코드 6자리를 입력하면 팀 선택 버튼이 나타납니다.', 'Team buttons will appear once you enter a valid 6-digit code.');
    }
    return;
  }
  if (code === lastLookedUpCode) return;
  lastLookedUpCode = code;
  verifiedRoomData = null;
  if (!isClassLocked) {
    fieldTeamEl?.classList.add('hidden');
    selectTeam(null);
  }
  if (hintEl) {
    hintEl.style.color = 'var(--gold-accent)';
    hintEl.textContent = L('방 정보 확인 중...', 'Checking room...');
  }
  fetch(`/api/room?code=${encodeURIComponent(code)}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (inCode.value.trim() !== code && urlCode !== code) return;
      if (data && data.exists) {
        verifiedRoomData = data;
        document.getElementById('pick-a').textContent = `🔵 ${data.teamA}`;
        document.getElementById('pick-b').textContent = `🔴 ${data.teamB}`;
        if (statusEl) statusEl.textContent = `(${data.teamA} vs ${data.teamB})`;
        if (hintEl) {
          hintEl.style.color = '#6ee7b7';
          hintEl.textContent = L(`✅ 방 확인 완료! 아래에서 소속 팀을 선택하세요.`, `✅ Room found! Pick your team below.`);
        }
        if (isClassLocked) {
          applyLockedBanner(urlTeam === 'A' ? data.teamA : data.teamB);
        } else {
          fieldTeamEl?.classList.remove('hidden');
        }
      } else {
        verifiedRoomData = null;
        if (!isClassLocked) {
          fieldTeamEl?.classList.add('hidden');
          selectTeam(null);
        }
        if (statusEl) statusEl.textContent = '';
        if (hintEl) {
          hintEl.style.color = '#ff8080';
          hintEl.textContent = L('존재하지 않는 방 코드입니다. 숫자를 다시 확인하세요.', 'Room code not found. Please check the 6-digit code.');
        }
      }
    })
    .catch(() => {
      if (hintEl) {
        hintEl.style.color = '#ff8080';
        hintEl.textContent = L('방 확인 중 오류가 발생했습니다.', 'Error checking room.');
      }
    });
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
  }

  if (isClassLocked) {
    applyLockedBanner(urlTeam === 'A' ? L('블루팀', 'Blue Team') : L('레드팀', 'Red Team'));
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
    joinErr.textContent = L('6자리 숫자 방 코드를 입력하세요.', 'Enter a 6-digit room code.');
    return;
  }
  if (!isClassLocked && (!verifiedRoomData || lastLookedUpCode !== code)) {
    lookupRoomTeamNames(code);
    joinErr.textContent = L('방 코드를 확인한 뒤 소속 팀을 선택하세요.', 'Please wait for room check and select your team.');
    return;
  }
  if (!selectedTeam) {
    joinErr.textContent = L('소속 반/팀을 선택하세요.', 'Please select your team.');
    return;
  }
  if (!name) {
    joinErr.textContent = L('이름을 입력하세요.', 'Please enter your name.');
    return;
  }
  joinErr.textContent = L('방 확인 중...', 'Checking room...');
  const prof = { pid: getOrCreatePid(), code, team: selectedTeam, name };
  await verifyAndConnect(prof);
});

async function verifyAndConnect(prof) {
  try {
    const res = await fetch(`/api/room?code=${encodeURIComponent(prof.code)}`);
    const data = await res.json();
    if (!res.ok || !data.exists) {
      joinErr.textContent = L('존재하지 않는 방 코드입니다.', 'Room code not found.');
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
    joinErr.textContent = L(`접속 오류: ${err.message}`, `Connection error: ${err.message}`);
  }
}

// The teacher can shuffle the teams in the lobby, so the server decides which team this student is on.
function applyServerTeam(team) {
  if (!profile || !team || team === profile.team) return;
  profile.team = team;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  const teamName = lastSnap?.teams?.[team]?.name || (team === 'A' ? L('블루팀', 'Blue Team') : L('레드팀', 'Red Team'));
  document.getElementById('me-label').textContent = `${teamName} · ${profile.name}`;
  if (lastSnap) renderSnapshot(lastSnap);
  showToast(L(`🎲 팀이 바뀌었어요! 이제 ${teamName} 소속이에요.`, `🎲 Teams shuffled! You are now on ${teamName}.`));
}

const connBannerEl = document.getElementById('stu-conn-banner');
function setConnBanner(disconnected) {
  if (!connBannerEl) return;
  connBannerEl.classList.toggle('hidden', !disconnected);
  connBannerEl.style.cursor = replaced ? 'pointer' : '';
  connBannerEl.textContent = replaced
    ? L('다른 탭에서 접속 중이에요. 여기서 계속하려면 눌러 주세요.', 'Open in another tab. Tap here to continue on this one.')
    : L('⚠️ 서버 연결이 끊겼습니다. 자동으로 다시 연결하는 중입니다...', '⚠️ Connection lost. Reconnecting automatically...');
}
connBannerEl?.addEventListener('click', () => {
  if (replaced && profile) connectWs();
});

let wsLastMsgAt = 0;
let wsReconnectTimer = null;
let wsPingTimer = null;
let wsTries = 0;
let replaced = false; // the same student is connected from another tab, so this one waits
function connectWs() {
  if (!profile) return;
  if (wsReconnectTimer) {
    clearTimeout(wsReconnectTimer);
    wsReconnectTimer = null;
  }
  if (wsPingTimer) {
    clearInterval(wsPingTimer);
    wsPingTimer = null;
  }
  if (ws) {
    ws._intentionalClose = true;
    try { ws.close(); } catch { /* ignore */ }
  }
  wasKicked = false;
  replaced = false;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = `${proto}//${location.host}/ws?code=${profile.code}&role=player&team=${profile.team}&name=${encodeURIComponent(profile.name)}&pid=${encodeURIComponent(profile.pid)}`;
  const curWs = new WebSocket(url);
  ws = curWs;
  wsLastMsgAt = Date.now();

  curWs.addEventListener('open', () => {
    if (ws !== curWs) return;
    wsLastMsgAt = Date.now();
    setConnBanner(false);
    wsPingTimer = setInterval(() => {
      if (ws !== curWs) return;
      if (Date.now() - wsLastMsgAt > 30000) {
        try { curWs.close(); } catch { /* ignore */ }
        connectWs();
        return;
      }
      if (curWs.readyState === WebSocket.OPEN) {
        try { curWs.send(JSON.stringify({ type: 'ping' })); } catch { /* ignore */ }
      }
    }, 15000);
  });

  curWs.addEventListener('message', (ev) => {
    if (ws !== curWs) return;
    wsLastMsgAt = Date.now();
    wsTries = 0;
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (msg.type === 'pong') return;
    if (msg.type === 'kicked') {
      wasKicked = true;
      profile = null;
      setConnBanner(false);
      localStorage.removeItem(STORAGE_KEY);
      sessionStorage.removeItem('mathwar_active_code');
      playView.classList.add('hidden');
      joinView.classList.remove('hidden');
      joinErr.textContent = msg.reason || L('선생님이 대기실에서 내보냈습니다.', 'Your teacher removed you from this room.');
      return;
    }
    if (msg.type === 'player_state') {
      playerState = msg.data;
      applyServerTeam(msg.data.team);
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

  curWs.addEventListener('close', (ev) => {
    if (curWs._intentionalClose || ws !== curWs) return;
    clearInterval(wsPingTimer);
    if (!wasKicked && profile) {
      // Coming back by itself would push the other tab out, and the two would swap places forever.
      replaced = ev.code === CLOSE_REPLACED;
      setConnBanner(true);
      if (!replaced) wsReconnectTimer = setTimeout(connectWs, reconnectDelay(wsTries++));
    }
  });
}

window.addEventListener('offline', () => {
  if (!wasKicked && !replaced && profile) setConnBanner(true);
});

window.addEventListener('online', () => {
  if (!wasKicked && !replaced && profile && (!ws || ws.readyState !== WebSocket.OPEN)) {
    connectWs();
  }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !wasKicked && profile && (!ws || ws.readyState !== WebSocket.OPEN || Date.now() - wsLastMsgAt > 20000)) {
    connectWs();
  }
});

// Fullscreen. Older iPads only know the webkit names; iPhones have no fullscreen for pages, so the button stays hidden.
const btnFs = document.getElementById('btn-stu-fs');
const fullscreenEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
if (btnFs && (document.fullscreenEnabled || document.webkitFullscreenEnabled)) {
  const syncFs = () => {
    const on = Boolean(fullscreenEl());
    document.documentElement.classList.toggle('is-fs', on);
    const label = on ? L('창모드', 'Exit Full') : L('전체화면', 'Fullscreen');
    btnFs.querySelector('.fs-btn-label').textContent = ` ${label}`;
    btnFs.setAttribute('aria-label', label);
  };
  btnFs.addEventListener('click', () => {
    const root = document.documentElement;
    const call = fullscreenEl()
      ? (document.exitFullscreen || document.webkitExitFullscreen).call(document)
      : (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
    call?.catch?.(() => {});
  });
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('webkitfullscreenchange', syncFs);
  syncFs();
  btnFs.classList.remove('hidden');
}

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

// A clicked button keeps focus, and the browser then "clicks" it again on Enter/Space
// (e.g. Skip, then Enter = skips the next problem too). In battle these keys only type/submit answers.
function blockButtonKeyPress(e) {
  if ((e.key === 'Enter' || e.key === ' ') && !playView.classList.contains('hidden')) e.preventDefault();
}
window.addEventListener('keyup', blockButtonKeyPress);

window.addEventListener('keydown', (e) => {
  if (playView.classList.contains('hidden')) return;
  blockButtonKeyPress(e);
  if (e.key === 'Enter') {
    if (!e.repeat) handleKey('SUBMIT');
  }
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
      fb.textContent = L(
        '분자와 분모를 모두 입력하세요. (자연수 정답은 왼쪽 자연수 칸에만 입력!)',
        'Enter both numerator and denominator (or just Whole for integers!).'
      );
      return;
    }
    let payloadStr = '';
    if (w && n && d) payloadStr = `${w} ${n}/${d}`;
    else if (n && d) payloadStr = `${n}/${d}`;
    else payloadStr = w;

    ws.send(JSON.stringify({ type: 'answer', answer: payloadStr, lane: selectedLane, problemId: currentProblemId }));
    return;
  }

  if (!inputStr.trim()) return;
  ws.send(JSON.stringify({ type: 'answer', answer: inputStr.trim(), lane: selectedLane, problemId: currentProblemId }));
}

// Give up & Gold Shop buttons
document.getElementById('btn-giveup')?.addEventListener('click', () => {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ type: 'giveup', problemId: currentProblemId }));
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
    if (showStaleProblem(res)) return;
    fb.style.color = '#8a6d1b';
    fb.textContent = L('전투 진행 중에만 문제를 넘길 수 있습니다.', 'You can only skip during battle.');
    return;
  }
  resetAnswerInputs();
  fb.style.color = '#c92a2a';
  fb.textContent = L(
    `🏳️ 문제 포기! 성채 체력 -${res.hpPenalty || 2} · 새 문제를 받았습니다.`,
    `🏳️ Skipped! Citadel HP -${res.hpPenalty || 2} · New problem ready.`
  );
}

function handleShopResult(action, res) {
  if (!res) return;
  if (!res.ok) {
    if (res.reason === 'no_gold') showToast(L(`🪙 골드가 부족합니다! (${res.cost}G 필요)`, `🪙 Not enough gold! (Need ${res.cost}G)`));
    else if (res.reason === 'full_hp') showToast(L('🏰 성채 체력이 이미 가득 찼습니다!', '🏰 Citadel HP is already full!'));
    else if (res.reason === 'max_level') showToast(L('✨ 이미 최대 레벨입니다!', '✨ Already at MAX level!'));
    else if (res.reason === 'not_playing') showToast(L('전투 진행 중에만 사용할 수 있습니다.', 'Available only during battle.'));
    return;
  }
  if (action === 'potion') {
    showToast(L(`🧪 성채 회복 포션 사용! 우리 성채 체력 +${res.healed} HP!`, `🧪 Citadel Healed! +${res.healed} HP!`));
  } else if (action === 'stat') {
    const names = IS_EN
      ? { atk: '⚔️ Attack', spd: '⚡ Speed', def: '🛡️ Defense' }
      : { atk: '⚔️ 공격력', spd: '⚡ 공격속도', def: '🛡️ 방어력' };
    showToast(L(`${names[res.stat] || res.stat} Lv.${res.level} 강화 완료!`, `${names[res.stat] || res.stat} upgraded to Lv.${res.level}!`));
  }
}

// The answer or skip was for a problem that is already gone. A double tap ('stale') keeps the first result on screen.
function showStaleProblem(res) {
  if (res.reason === 'timeout') {
    const fb = document.getElementById('feedback');
    fb.style.color = '#8a6d1b';
    fb.textContent = L('⏰ 시간이 지나 새 문제로 바뀌었어요. 오답은 아니에요!', '⏰ Time ran out, so here is a new problem. Not counted as wrong!');
  }
  return res.reason === 'timeout' || res.reason === 'stale';
}

function handleAnswerResult(res) {
  const fb = document.getElementById('feedback');
  if (!res.ok) {
    if (showStaleProblem(res)) return;
    if (res.reason === 'cooldown') {
      fb.style.color = '#c92a2a';
      fb.textContent = L(`⏳ 쿨다운 중... (${res.remaining}초)`, `⏳ Cooldown... (${res.remaining}s)`);
    } else if (res.reason === 'not_playing') {
      fb.style.color = '#8a6d1b';
      fb.textContent = L('전투 진행 중에만 출격할 수 있습니다.', 'You can only deploy during battle.');
    }
    return;
  }
  if (res.correct) {
    resetAnswerInputs();
    fb.style.color = '#1e7e34';
    const unitNames = IS_EN
      ? { warrior: '🛡️ Warrior', archer: '🏹 Archer', cavalry: '🐎 Cavalry' }
      : { warrior: '🛡️ 전사', archer: '🏹 궁수', cavalry: '🐎 말탄 기사' };
    const uLabel = unitNames[res.unitType] || L('🛡️ 전사', '🛡️ Warrior');
    const eliteTxt = res.elites > 0 ? L(` + ✨황금정예 ${res.elites}`, ` + ✨${res.elites} Golden Elite`) : '';
    const objTxt = res.objPts > 0 ? L(` · 쟁탈전 +${res.objPts}점!`, ` · Contest +${res.objPts}pts!`) : '';
    fb.textContent = L(
      `✅ 정답! ${laneLabel(res.lane)} ${uLabel} ${res.soldiers}${eliteTxt} 출격! (+${res.gold}G · +${res.exp} EXP${objTxt})`,
      `✅ Correct! Deployed ${res.soldiers} ${uLabel}${eliteTxt} to ${laneLabel(res.lane)}! (+${res.gold}G · +${res.exp} XP${objTxt})`
    );
    if (res.heroTriggered) {
      showToast(L('✨ 5연속 정답! 황금 정예 기사 출격!!', '✨ 5-Streak! Golden Elite Knight Deployed!!'));
    }
  } else {
    fb.style.color = '#c92a2a';
    fb.textContent = L(
      `❌ 오답! 성채 체력 -${res.hpPenalty || 2} · ${res.cooldown}초 뒤 다시 도전하세요.`,
      `❌ Wrong! Citadel HP -${res.hpPenalty || 2} · Try again in ${res.cooldown}s.`
    );
  }
}

function renderPlayerState() {
  if (!playerState) return;
  const myGold = playerState.gold ?? 0;
  document.getElementById('st-streak').textContent = L(`🔥 ${playerState.streak}연속`, `🔥 ${playerState.streak} streak`);
  document.getElementById('st-solved').textContent = L(`✅ ${playerState.solved}문제`, `✅ ${playerState.solved} solved`);
  document.getElementById('st-gold').textContent = `🪙 ${myGold}G`;

  // 5-Streak Golden Knight gauge
  const mod = playerState.streak > 0 ? (playerState.streak % 5 === 0 ? 5 : playerState.streak % 5) : 0;
  const dots = document.querySelectorAll('#hero-dots .hero-dot');
  dots.forEach((d, idx) => d.classList.toggle('on', idx < mod));
  const hgTxt = document.getElementById('hero-gauge-txt');
  if (hgTxt) hgTxt.textContent = mod === 4 ? L('4/5 다음 정답 시 소환!', '4/5 Next = Summon!') : `${mod}/5`;
  const shopGoldEl = document.getElementById('shop-gold-label');
  if (shopGoldEl) shopGoldEl.textContent = L(`보유 ${myGold}G`, `Gold: ${myGold}G`);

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
    document.getElementById('prob-hint').innerHTML = renderMathHtml(prob.hint || L('초등 수학', 'Elementary Math'));
    const probTextEl = document.getElementById('prob-text');
    probTextEl.innerHTML = renderMathHtml(prob.text);
    // Long word problems use smaller type, so the keypad stays on screen
    probTextEl.classList.toggle('is-long', probTextEl.textContent.length > L(45, 80));
    const pct = Math.max(0, Math.min(100, (playerState.problemRemaining / playerState.problemTimeout) * 100));
    document.getElementById('prob-time-fill').style.width = `${pct}%`;
  }

  if (lastSnap?.status === 'ended') {
    renderEndReport(lastSnap);
  }
}

function renderEndReport(snap) {
  const r = snap?.result;
  if (!r) return;
  const titleEl = document.getElementById('stu-end-title');
  const reasonEl = document.getElementById('stu-end-reason');
  const rankEl = document.getElementById('stu-end-rank');
  if (titleEl) {
    titleEl.textContent =
      r.winner === 'draw'
        ? L('🤝 경기 종료 · 무승부!', '🤝 Match Over · Draw!')
        : L(`🏆 ${snap.teams[r.winner].name} 승리!`, `🏆 ${snap.teams[r.winner].name} Wins!`);
  }
  const durMin = String(Math.floor((r.durationSec || 0) / 60)).padStart(2, '0');
  const durSec = String((r.durationSec || 0) % 60).padStart(2, '0');
  if (reasonEl) {
    reasonEl.textContent = L(
      `승리 사유: ${r.winReason} · 경기 시간 ${durMin}:${durSec}`,
      `Result: ${r.winReason} · Duration ${durMin}:${durSec}`
    );
  }

  const ps = playerState;
  if (!ps) return;
  const solved = ps.solved || 0;
  const wrong = ps.wrong || 0;
  const giveups = ps.giveups || 0;
  const attempts = solved + wrong;
  const accTxt = attempts > 0 ? `${Math.round((solved / attempts) * 100)}%` : '-';
  const soldiers = ps.soldiersSpawned || 0;
  const goldEarned = ps.goldEarned || 0;
  const maxStreak = ps.maxStreak || 0;

  const setText = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };
  setText('rep-solved', L(`${solved}문제`, `${solved}`));
  setText('rep-attempts', L(`오답 ${wrong} · 포기 ${giveups}`, `Wrong ${wrong} · Skip ${giveups}`));
  setText('rep-acc', accTxt);
  setText('rep-streak', L(`🔥 ${maxStreak}연속`, `🔥 ${maxStreak}`));
  setText('rep-soldiers', L(`⚔️ ${soldiers}명`, `⚔️ ${soldiers}`));
  setText('rep-gold', L(`누적 ${goldEarned}G 획득`, `${goldEarned}G earned`));

  if (rankEl) {
    if (ps.rankInTeam && ps.teamTotalPlayers) {
      const medal = ps.rankInTeam === 1 ? '🥇 ' : ps.rankInTeam === 2 ? '🥈 ' : ps.rankInTeam === 3 ? '🥉 ' : '🏅 ';
      const teamName = snap.teams?.[profile?.team]?.name || L('우리 반', 'Our Team');
      rankEl.textContent = L(
        `${medal}${teamName} ${ps.rankInTeam}위 / ${ps.teamTotalPlayers}명`,
        `${medal}${teamName} Rank #${ps.rankInTeam} / ${ps.teamTotalPlayers}`
      );
    } else {
      rankEl.textContent = L('🏅 수고했습니다!', '🏅 Great job!');
    }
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
    document.getElementById(`lpct-${id}`).textContent = L(`우리 진격 ${myPct}%`, `Push ${myPct}%`);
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
        ? L('👑 바론 내셔 쟁탈전! (정답 시 점수 획득)', '👑 Baron Nashor Contest! (Solve to score)')
        : L('🐉 화염 드래곤 쟁탈전! (정답 시 점수 획득)', '🐉 Infernal Dragon Contest! (Solve to score)');
      const myScore = profile.team === 'A' ? obj.scoreA : obj.scoreB;
      const oppScore = profile.team === 'A' ? obj.scoreB : obj.scoreA;
      document.getElementById('stu-obj-score').textContent = L(
        `우리 ${myScore} vs ${oppScore} · ${obj.remaining}s`,
        `Us ${myScore} vs ${oppScore} · ${obj.remaining}s`
      );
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
        buffPill.textContent = L(`👑 바론 버프 공1.6x (${myTmSnap.buffRemaining}s)`, `👑 Baron 1.6x ATK (${myTmSnap.buffRemaining}s)`);
      } else {
        buffPill.textContent = L(`🔥 드래곤 광폭화 공1.45x (${myTmSnap.buffRemaining}s)`, `🔥 Dragon 1.45x ATK (${myTmSnap.buffRemaining}s)`);
      }
    } else if (myTmSnap.underdog && snap.status === 'playing') {
      buffPill.classList.remove('hidden');
      buffPill.textContent = L('🔥 역전 보너스 EXP·G +35%', '🔥 Comeback Bonus +35% XP/G');
    } else {
      buffPill.classList.add('hidden');
    }
  }

  // Upgrade, objective & noise bonus toasts for my team
  for (const ev of snap.events || []) {
    if (seenEvents.has(ev.id)) continue;
    seenEvents.add(ev.id);
    if (ev.type === 'obj_start') {
      showToast(
        ev.objType === 'baron'
          ? L('👑 바론 내셔 출현! 60초 쟁탈전 시작!', '👑 Baron Nashor appeared! 60s contest!')
          : L('🐉 화염 드래곤 출현! 60초 쟁탈전 시작!', '🐉 Infernal Dragon appeared! 60s contest!')
      );
    } else if (ev.type === 'obj_win') {
      const wName = snap.teams?.[ev.team]?.name || ev.team;
      showToast(
        ev.team === profile.team
          ? L(`🏆 우리 반 ${ev.label} 처치! 버프 발동!`, `🏆 Our team slayed ${ev.label}! Buff active!`)
          : L(`⚠️ ${wName}이(가) ${ev.label}을(를) 처치했습니다!`, `⚠️ ${wName} slayed ${ev.label}!`)
      );
    } else if (ev.team === profile.team) {
      if (ev.type === 'army_upgrade') {
        showToast(
          L(
            `⚔️ ${ev.label} 달성! (전 병력 공·방 +${ev.pct || ev.level * 12}%)`,
            `⚔️ ${ev.label}! (All units ATK/DEF +${ev.pct || ev.level * 12}%)`
          )
        );
      } else if (ev.type === 'tower_build' || ev.type === 'tower_upgrade' || ev.type === 'base_upgrade') {
        showToast(L(`🏰 자동 업그레이드 완료: ${ev.label}!`, `🏰 Auto-upgrade: ${ev.label}!`));
      } else if (ev.type === 'noise_bonus') {
        showToast(L(`🤫 정숙 보너스! 지원군 +${ev.n} 출격!`, `🤫 Quiet Bonus! +${ev.n} knights deployed!`));
      }
    }
  }

  // Lobby / Paused / Plan / Ended / Battle screen switching
  const lobbyEl = document.getElementById('stu-lobby');
  const pausedEl = document.getElementById('stu-paused');
  const endedEl = document.getElementById('stu-ended');
  const planEl = document.getElementById('stu-plan');
  const battleEl = document.getElementById('stu-battle');

  const showOnly = (activeEl) => {
    for (const el of [lobbyEl, pausedEl, endedEl, planEl, battleEl]) {
      el?.classList.toggle('hidden', el !== activeEl);
    }
  };

  if (snap.status === 'lobby') {
    showOnly(lobbyEl);

    const myTm = snap.teams[profile.team];
    const badgeEl = document.getElementById('stu-lobby-badge');
    const titleEl = document.getElementById('stu-lobby-title');
    const cdEl = document.getElementById('stu-lobby-countdown');
    const msgEl = document.getElementById('stu-lobby-msg');

    if (badgeEl) {
      badgeEl.className = `stu-lobby-badge ${profile.team === 'B' ? 'team-b' : ''}`;
      badgeEl.textContent = L(
        `${myTm.name} · ${profile.name} 입장 완료 (${myTm.players}명 대기 중)`,
        `${myTm.name} · ${profile.name} Joined (${myTm.players} waiting)`
      );
    }
    const cd = snap.autoStartRemaining || 0;
    if (cd > 0) {
      if (titleEl) titleEl.textContent = L('⚔️ 곧 전투가 시작됩니다!', '⚔️ Battle Starting Soon!');
      if (cdEl) {
        cdEl.classList.remove('hidden');
        cdEl.textContent = `${cd}`;
      }
      if (msgEl) {
        msgEl.textContent = L(
          '양 반 모두 준비완료! 카운트다운이 끝나면 문제가 시작됩니다!',
          'Both classes ready! Problems appear when the countdown hits 0!'
        );
      }
    } else {
      if (titleEl) titleEl.textContent = L('전투 시작 대기 중...', 'Waiting for Battle...');
      if (cdEl) cdEl.classList.add('hidden');
      if (msgEl) {
        msgEl.innerHTML = L(
          '선생님이 전투를 시작하면 자동으로 문제가 나타납니다.<br/>잠시만 기다려 주세요!',
          'Problems will appear automatically when your teacher starts.<br/>Hang tight!'
        );
      }
    }
  } else if (snap.status === 'paused') {
    showOnly(pausedEl);
  } else if (snap.status === 'ended' && snap.result) {
    showOnly(endedEl);
    renderEndReport(snap);
  } else if (snap.status === 'plan') {
    showOnly(planEl);
    const sec = snap.stageRemaining;
    document.getElementById('stu-plan-sec').textContent =
      `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
    const tm = snap.teams[profile.team];
    document.getElementById('stu-plan-base').textContent = L(
      `우리 반 군단 Lv${tm.armyLevel ?? 0} (공·방 +${(tm.armyLevel ?? 0) * 12}%) · 성채 ${tm.baseHp}/${tm.baseMaxHp}`,
      `Army Lv${tm.armyLevel ?? 0} (ATK/DEF +${(tm.armyLevel ?? 0) * 12}%) · Citadel ${tm.baseHp}/${tm.baseMaxHp}`
    );
    const teamExp = tm.exp ?? 0;
    document.getElementById('stu-plan-upg').textContent = tm.nextUpgrade
      ? L(
          `다음 전체 강화: ${tm.nextUpgrade.label} (${teamExp} / ${tm.nextUpgrade.cost} EXP)`,
          `Next Army Upgrade: ${tm.nextUpgrade.label} (${teamExp} / ${tm.nextUpgrade.cost} XP)`
        )
      : L('최대 강화 달성!', 'Max upgrade reached!');
    const slots = profile.team === 'A' ? [0, 1] : [3, 2];
    document.getElementById('stu-plan-lanes').innerHTML = LANE_IDS.map((id) => {
      const l = snap.lanes[id];
      const txt = slots
        .map((s) => (l.towers[s].level > 0 ? L(`${l.towers[s].level}차`, `T${l.towers[s].level}`) : L('파괴됨', 'Destroyed')))
        .join(' / ');
      return `<div>• ${laneLabel(id)}: ${L('포탑', 'Towers')} [${txt}]</div>`;
    }).join('');
  } else {
    showOnly(battleEl);
  }
}
