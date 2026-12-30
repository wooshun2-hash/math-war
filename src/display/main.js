// Display Screen Controller: WebSocket sync, MicMonitor, 3D BattleScene, HUD updates, Waiting Room, AI Sim, & debug hook (KO / EN)
import QRCode from 'qrcode';
import { BattleScene } from './engine/BattleScene.js';
import { MicMonitor } from './mic.js';
import { SoundFX, BgmPlayer } from './sfx.js';
import { LANE_IDS, LANE_LABELS } from '../../shared/map.js';
import { Game, statUpgradeCost, SIM_BALANCE, SIM_BALANCE_LARGE } from '../../shared/game.js';
import { LANG, IS_EN, L, withLangPrefix } from '../../shared/i18n.js';
import { isRoomGone, reconnectDelay } from '../../shared/reconnect.js';
import { showRankButton } from '../../ranking/popup.js'; // [랭킹]

const LANE_LABELS_EN = { top: 'Top Lane', mid: 'Mid Lane', bot: 'Bot Lane' };
const laneLabel = (id) => (IS_EN ? LANE_LABELS_EN[id] || id : LANE_LABELS[id] || id);

function applyDisplayStaticI18n() {
  if (!IS_EN) return;
  document.documentElement.lang = 'en';
  document.title = 'Math War · 3D Classroom Display';
  const setText = (sel, txt) => {
    const el = document.querySelector(sel);
    if (el) el.textContent = txt;
  };
  setText('#btn-fullscreen', '⛶ Fullscreen');
  setText('#btn-lobby-fs', '⛶ Fullscreen');
  setText('#btn-lobby-mic', '🎤 Quiet Mic: OFF');
  setText('#btn-lobby-shuffle', '🎲 Shuffle Teams');
  setText('#phase-label', 'Waiting for Battle');
  setText('#sim-dock .sim-title', '🤖 AI Simulation');
  const matchup = document.getElementById('sim-matchup');
  if (matchup) {
    matchup.innerHTML = `
      <option value="1.0" selected>Even Skill (1 : 1)</option>
      <option value="1.25">Blue Lead (1.25 : 1)</option>
      <option value="0.8">Red Lead (1 : 1.25)</option>
      <option value="1.4">Blue Dominant (1.4 : 1)</option>
    `;
  }
  const fillStratEn = (id, dot) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = `
      <option value="reactive" selected>${dot} Defensive (Weak Lane)</option>
      <option value="balanced">${dot} Balanced (1:1:1)</option>
      <option value="mid_focus">${dot} Mid Focus (70%)</option>
      <option value="top_focus">${dot} Top Focus (70%)</option>
      <option value="bot_focus">${dot} Bot Focus (70%)</option>
      <option value="all_mid">${dot} All-In Mid (100%)</option>
      <option value="all_top">${dot} All-In Top (100%)</option>
      <option value="all_bot">${dot} All-In Bot (100%)</option>
      <option value="random">${dot} Random</option>
    `;
  };
  fillStratEn('sim-strat-a', '🔵');
  fillStratEn('sim-strat-b', '🔴');
  setText('#sim-restart', '🔄 Restart');
  setText('.seg-noise .seg-label', '🎤 Quiet Bonus');
  setText('#noise-sub', 'Mic OFF');
  setText('.seg-log .seg-label', 'Herald News');
  setText('#plan-title', '1-Min Tactical Timeout');
  const planH3s = document.querySelectorAll('.plan-sec h3');
  if (planH3s[1]) planH3s[1].textContent = 'Lane Defense Towers';
  setText('#btn-end-timeout', 'End Timeout Now');
  setText('#btn-end-restart', '🔄 New Match');
  setText('#btn-end-close', '✕ Close Window');
  setText('.lobby-code-label', 'Room Code (6 digits)');
  setText('.lobby-qr-tip', 'Scanning QR auto-fills the room code & team.');
  const readySecLbl = document.querySelector('.lobby-ready-section .lobby-section-label');
  if (readySecLbl) readySecLbl.textContent = 'Class Ready Status';
  setText('.gate-card h1', 'Math War');
  setText('#gate-subtitle', 'Loading 3D battlefield assets...');
  setText('#load-text', '0% · Preparing');
  setText('#btn-enter-mic', 'Start with Mic (Quiet Bonus ON)');
  setText('#btn-enter-nomic', 'Enter without Mic');
  setText('#gate-note', '※ Mic only measures volume level (0–100). Audio is never recorded or sent.');
  // HUD defaults shown until the first snapshot arrives
  for (const [lc, name] of [['a', 'Class A'], ['b', 'Class B']]) {
    setText(`#name-${lc}`, name);
    setText(`#lv-${lc}`, 'Army Lv0');
    setText(`#players-${lc}`, '0 fighting');
  }
  setText('#upgrade-target', 'Army Upgrade Lv1');
  setText('.q-opt[data-q="low"]', 'Low');
  setText('.q-opt[data-q="medium"]', 'Med');
  setText('.q-opt[data-q="high"]', 'High');
  const titles = {
    'btn-bgm': 'Toggle music',
    'btn-sfx': 'Toggle sound effects',
    'btn-fullscreen': 'Toggle fullscreen',
    'sim-strat-a': 'Blue Team (A) lane strategy',
    'sim-strat-b': 'Red Team (B) lane strategy',
  };
  for (const [id, title] of Object.entries(titles)) {
    const el = document.getElementById(id);
    if (el) el.title = title;
  }
  document.documentElement.classList.remove('i18n-pending');
}

applyDisplayStaticI18n();

const params = new URLSearchParams(location.search);
const roomCode = params.get('code') || '';
const myTeam = params.get('team') === 'B' ? 'B' : 'A';
let isIntraMode = params.get('mode') === 'intra';
const reqQuality = params.get('quality');
const savedQuality = (() => {
  try { return localStorage.getItem('mathwar_quality'); } catch { return null; }
})();
const initialQuality = ['high', 'medium', 'low'].includes(reqQuality)
  ? reqQuality
  : ['high', 'medium', 'low'].includes(savedQuality)
    ? savedQuality
    : 'medium';
const demoMode = params.get('demo') === '1';
const simMode = params.get('sim') === '1';

const canvas = document.getElementById('gl-canvas');
const worldOverlay = document.getElementById('world-overlay');
const gateOverlay = document.getElementById('gate-overlay');
const gateSubtitle = document.getElementById('gate-subtitle');
const loadWrap = document.getElementById('load-wrap');
const loadBar = document.getElementById('load-bar');
const loadText = document.getElementById('load-text');
const gateActions = document.getElementById('gate-actions');
const webglErrorEl = document.getElementById('webgl-error');
const qualitySwitch = document.getElementById('quality-switch');
const qualityFps = document.getElementById('quality-fps');
const lobbyOverlay = document.getElementById('lobby-overlay');
const lobbyLoadPill = document.getElementById('lobby-load-pill');
const btnLobbyMic = document.getElementById('btn-lobby-mic');
const btnLobbyReady = document.getElementById('btn-lobby-ready');
const btnLobbyShuffle = document.getElementById('btn-lobby-shuffle');
const teacherDock = document.getElementById('teacher-dock');
const btnPauseToggle = document.getElementById('btn-pause-toggle');
const btnTimeout = document.getElementById('btn-timeout');
const btnUlt = document.getElementById('btn-ult');
const btnSurrender = document.getElementById('btn-surrender');
const btnEndMatch = document.getElementById('btn-end-match');
const btnBgm = document.getElementById('btn-bgm');
const btnSfx = document.getElementById('btn-sfx');
const btnEndTimeout = document.getElementById('btn-end-timeout');
const sfx = new SoundFX();
const bgm = new BgmPlayer();
// The home-page AI simulation is mostly opened on student devices; keep BGM off there
// unless this browser chose otherwise, so the tracks are not downloaded on every device.
if (simMode) {
  let savedBgmPref = null;
  try { savedBgmPref = localStorage.getItem('mathwar_bgm_muted'); } catch { /* ignore */ }
  if (savedBgmPref === null) bgm.muted = true;
}
sfx.attachBgm(bgm);
const ultBannerEl = document.getElementById('ult-banner');
const displayToastEl = document.getElementById('display-toast');
const eventCutinEl = document.getElementById('event-cutin');

document.getElementById('room-code-pill').textContent = simMode
  ? L('🤖 AI 봇 실시간 시뮬레이션', '🤖 Live AI Bot Simulation')
  : roomCode
  ? L(`방 코드: ${roomCode} (${myTeam === 'A' ? 'A반' : 'B반'} 화면)`, `Room: ${roomCode} (Team ${myTeam})`)
  : L('미리보기 모드', 'Preview Mode');

let battleScene = null;
let ws = null;
let mic = null;
// Keeps the quiet-mic meter live from the local mic while no battle snapshots are arriving.
function paintLocalNoise(level) {
  const fill = document.getElementById('noise-fill');
  const val = document.getElementById('noise-val');
  if (!fill || !val) return;
  fill.style.width = `${level}%`;
  val.textContent = `${level}`;
}
let micEnabled = false;
let latestSnap = null;
let myReadyState = false;
let endOverlayDismissed = false;
let prevSnapStatus = null;
const seenUltEvents = new Set();

function showDisplayToast(text, stay = false) {
  if (!displayToastEl) return;
  displayToastEl.textContent = text;
  displayToastEl.classList.remove('hidden');
  clearTimeout(showDisplayToast._t);
  displayToastEl.classList.toggle('stay', stay);
  if (stay) return;
  showDisplayToast._t = setTimeout(() => displayToastEl.classList.add('hidden'), 3000);
}

function showUltBanner(teamName, wiped) {
  if (!ultBannerEl) return;
  document.getElementById('ult-banner-title').textContent = L(
    `⚡ ${teamName} 궁극기 · 진영 수호!`,
    `⚡ ${teamName} Ultimate · Territory Purge!`
  );
  document.getElementById('ult-banner-sub').textContent = L(
    `우리 진영에 침입한 적군 ${wiped}명을 전멸시켰습니다!`,
    `Wiped out ${wiped} invading enemies in our territory!`
  );
  ultBannerEl.classList.remove('hidden');
  clearTimeout(showUltBanner._t);
  showUltBanner._t = setTimeout(() => ultBannerEl.classList.add('hidden'), 3400);
}

function showEventCutin({ icon, eyebrow, title, sub, theme = 'gold', duration = 3600 }) {
  if (!eventCutinEl) return;
  document.getElementById('ec-icon').textContent = icon;
  document.getElementById('ec-eyebrow').textContent = eyebrow;
  document.getElementById('ec-title').textContent = title;
  document.getElementById('ec-sub').textContent = sub;
  eventCutinEl.classList.remove('hidden', 'theme-dragon', 'theme-baron');
  if (theme === 'dragon') eventCutinEl.classList.add('theme-dragon');
  if (theme === 'baron') eventCutinEl.classList.add('theme-baron');
  // Re-trigger animation cleanly
  eventCutinEl.style.animation = 'none';
  void eventCutinEl.offsetWidth;
  eventCutinEl.style.animation = '';
  clearTimeout(showEventCutin._t);
  showEventCutin._t = setTimeout(() => eventCutinEl.classList.add('hidden'), duration);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

let renderedQrUrl = '';

function initLobbyQR(intra = isIntraMode) {
  if (!roomCode) return;
  const playPath = withLangPrefix('/play', LANG);
  const joinUrl = intra
    ? `${location.origin}${playPath}?code=${encodeURIComponent(roomCode)}`
    : `${location.origin}${playPath}?code=${encodeURIComponent(roomCode)}&team=${myTeam}`;
  document.getElementById('lobby-room-code').textContent = roomCode;
  document.getElementById('lobby-join-url').textContent = joinUrl;

  const teamBadge = document.getElementById('lobby-team-badge');
  if (intra) {
    teamBadge.className = 'lobby-team-badge team-a';
    teamBadge.textContent = L('한 반 대결', 'Single Class');
  } else {
    teamBadge.className = `lobby-team-badge team-${myTeam.toLowerCase()}`;
    teamBadge.textContent = myTeam === 'A' ? L('블루 성채', 'Blue Citadel') : L('레드 성채', 'Red Citadel');
  }

  document.getElementById('lcc-tag-a').textContent = myTeam === 'A' ? L('우리 반', 'Our Class') : L('상대 반', 'Opponent');
  document.getElementById('lcc-tag-b').textContent = myTeam === 'B' ? L('우리 반', 'Our Class') : L('상대 반', 'Opponent');

  const qrCanvas = document.getElementById('lobby-qr');
  if (qrCanvas && renderedQrUrl !== joinUrl) {
    renderedQrUrl = joinUrl;
    QRCode.toCanvas(qrCanvas, joinUrl, {
      width: 196,
      margin: 1,
      color: { dark: '#0b1220', light: '#ffffff' },
    }).catch((err) => console.error('QR render error:', err));
  }
}

function updateLobbyUI(snap) {
  if (!roomCode || demoMode) {
    lobbyOverlay.classList.add('hidden');
    return;
  }

  if (snap.mode === 'intra') {
    isIntraMode = true;
    initLobbyQR(true);
  }

  if (snap.status !== 'lobby') {
    lobbyOverlay.classList.add('hidden');
    if (battleScene && !battleScene.ready) {
      gateOverlay.classList.remove('hidden');
    }
    return;
  }

  lobbyOverlay.classList.remove('hidden');
  gateOverlay.classList.add('hidden');

  if (isIntraMode) {
    const tmA = snap.teams.A;
    const tmB = snap.teams.B;
    const totalPlayers = (tmA.roster?.length || 0) + (tmB.roster?.length || 0);
    document.getElementById('lobby-team-title').textContent = L(`${tmA.name} vs ${tmB.name} 대기실`, `${tmA.name} vs ${tmB.name} Lobby`);
    document.getElementById('lobby-qr-label').textContent = L('학생 공통 입장 QR (팀 선택 입장)', 'Shared Student QR (Pick Team)');
    document.getElementById('lobby-roster-title').textContent = L('양 팀 접속 학생 현황', 'Connected Students');
    document.getElementById('lobby-roster-count').textContent = L(`총 ${totalPlayers}명 접속`, `${totalPlayers} online`);
    document.getElementById('room-code-pill').textContent = L(`방 코드: ${roomCode} (한 반 대결)`, `Room: ${roomCode} (Single Class)`);

    const renderChips = (roster, cls) =>
      roster.length
        ? roster
            .map(
              (p) =>
                `<span class="roster-chip ${cls}"><span class="roster-chip-dot"></span>${escapeHtml(p.name)}<button type="button" class="roster-kick-btn" data-pid="${escapeHtml(p.pid)}" title="${L('내보내기', 'Kick')}">✕</button></span>`
            )
            .join('')
        : `<span style="font-size:12px;color:var(--text-muted);">${L('입장 대기 중...', 'Waiting for students...')}</span>`;

    document.getElementById('lobby-roster-list').innerHTML = `
      <div class="intra-roster-split">
        <div class="intra-roster-col team-a">
          <div class="intra-roster-head"><span>🔵 ${escapeHtml(tmA.name)}</span><span>${tmA.roster?.length || 0}${L('명', '')}</span></div>
          <div class="intra-roster-chips">${renderChips(tmA.roster || [], 'team-a')}</div>
        </div>
        <div class="intra-roster-col team-b">
          <div class="intra-roster-head"><span>🔴 ${escapeHtml(tmB.name)}</span><span>${tmB.roster?.length || 0}${L('명', '')}</span></div>
          <div class="intra-roster-chips">${renderChips(tmB.roster || [], 'team-b')}</div>
        </div>
      </div>
    `;

    btnLobbyShuffle?.classList.remove('hidden');
    if (btnLobbyShuffle) btnLobbyShuffle.disabled = totalPlayers < 2;
    document.querySelector('.lobby-ready-grid')?.classList.add('hidden');
    btnLobbyMic?.classList.add('hidden');
    btnLobbyReady.classList.remove('is-ready');
    btnLobbyReady.textContent = L('⚔️ 전투 바로 시작!', '⚔️ Start Battle Now!');
    const hintEl = document.getElementById('lobby-ready-hint');
    hintEl.classList.remove('countdown');
    hintEl.textContent = L(
      '학생들이 블루팀/레드팀으로 입장한 뒤 전투 바로 시작 버튼을 눌러주세요. (한 반 대결에서는 담임 궁극기 비활성)',
      'Once students join Blue/Red teams, click Start Battle! (Teacher Ultimate disabled in single-class mode)'
    );
    return;
  }

  document.querySelector('.lobby-ready-grid')?.classList.remove('hidden');
  btnLobbyMic?.classList.remove('hidden');

  const myTm = snap.teams[myTeam];
  const oppTeam = myTeam === 'A' ? 'B' : 'A';
  const oppTm = snap.teams[oppTeam];
  myReadyState = Boolean(myTm.ready);

  document.getElementById('lobby-team-title').textContent = L(`${myTm.name} 대기실`, `${myTm.name} Lobby`);
  document.getElementById('lobby-qr-label').textContent = L(`${myTm.name} 학생 전용 입장 QR`, `${myTm.name} Student QR`);
  document.getElementById('lobby-roster-title').textContent = L(`${myTm.name} 접속 학생`, `${myTm.name} Students`);
  document.getElementById('room-code-pill').textContent = L(`방 코드: ${roomCode} (${myTm.name})`, `Room: ${roomCode} (${myTm.name})`);

  // Real-time roster for my class
  const roster = myTm.roster || [];
  document.getElementById('lobby-roster-count').textContent = L(`${roster.length}명 접속`, `${roster.length} online`);
  const rosterEl = document.getElementById('lobby-roster-list');
  if (roster.length === 0) {
    rosterEl.innerHTML = `<div class="lobby-roster-empty">${L(
      '학생들이 QR 또는 방 코드로 입장하면 닉네임이 실시간으로 표시됩니다.',
      'Student names will appear here in real time once they scan the QR or enter the room code.'
    )}</div>`;
  } else {
    const teamCls = myTeam === 'B' ? 'team-b' : 'team-a';
    rosterEl.innerHTML = roster
      .map(
        (p) =>
          `<span class="roster-chip ${teamCls}"><span class="roster-chip-dot"></span>${escapeHtml(p.name)}<button type="button" class="roster-kick-btn" data-pid="${escapeHtml(p.pid)}" title="${L('내보내기', 'Kick')}">✕</button></span>`
      )
      .join('');
  }

  // Both classes' ready status
  for (const t of ['A', 'B']) {
    const lc = t.toLowerCase();
    const tm = snap.teams[t];
    document.getElementById(`lcc-name-${lc}`).textContent = tm.name;
    document.getElementById(`lcc-count-${lc}`).textContent = L(`${tm.players}명 접속`, `${tm.players} online`);
    const card = document.getElementById(`lobby-status-${lc}`);
    const badge = document.getElementById(`lcc-ready-${lc}`);
    card.classList.toggle('is-ready', Boolean(tm.ready));
    badge.textContent = tm.ready ? L('✅ 준비완료', '✅ Ready') : L('⏳ 대기 중', '⏳ Waiting');
  }

  // Homeroom teacher ready toggle button
  btnLobbyReady.classList.toggle('is-ready', myReadyState);
  btnLobbyReady.textContent = myReadyState
    ? L(`✅ ${myTm.name} 준비완료됨 (클릭 시 취소)`, `✅ ${myTm.name} Ready (Click to cancel)`)
    : L(`✅ ${myTm.name} 준비완료`, `✅ ${myTm.name} Ready`);

  const hintEl = document.getElementById('lobby-ready-hint');
  const countdown = snap.autoStartRemaining || 0;
  hintEl.classList.toggle('countdown', countdown > 0);
  if (countdown > 0) {
    hintEl.textContent = L(
      `⚔️ 양 반 모두 준비완료! ${countdown}초 뒤 자동으로 전투가 시작됩니다!`,
      `⚔️ Both classes ready! Battle starts in ${countdown}s!`
    );
  } else if (myTm.ready && oppTm.ready) {
    hintEl.textContent = L('⚔️ 양 반 모두 준비완료! 곧 전투가 시작됩니다...', '⚔️ Both classes ready! Starting...');
  } else if (myTm.ready) {
    hintEl.textContent = L(`⏳ ${oppTm.name} 담임 선생님의 준비완료를 기다리는 중입니다...`, `⏳ Waiting for ${oppTm.name} to be ready...`);
  } else {
    hintEl.textContent = L(
      '학생 입장이 완료되면 담임 선생님이 준비완료 버튼을 눌러주세요.',
      'Click Ready once your students have joined.'
    );
  }
}

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function updateHUD(snap) {
  if (!snap) return;
  latestSnap = snap;

  // Top Citadels
  for (const t of ['A', 'B']) {
    const lc = t.toLowerCase();
    const tm = snap.teams[t];
    document.getElementById(`name-${lc}`).textContent = tm.name;
    document.getElementById(`lv-${lc}`).textContent = L(`군단 Lv${tm.armyLevel ?? 0}`, `Army Lv${tm.armyLevel ?? 0}`);
    document.getElementById(`players-${lc}`).textContent = L(`${tm.players}명 참전`, `${tm.players} fighting`);
    const pct = Math.max(0, Math.min(100, (tm.baseHp / Math.max(1, tm.baseMaxHp)) * 100));
    document.getElementById(`hp-fill-${lc}`).style.width = `${pct}%`;
    document.getElementById(`hp-text-${lc}`).textContent = `${tm.baseHp} / ${tm.baseMaxHp}`;

    // Team Buffs (Dragon/Baron) & Underdog Bounty chips
    const stripEl = document.getElementById(`status-strip-${lc}`);
    if (stripEl) {
      const chips = [];
      if (tm.buffType && tm.buffRemaining > 0) {
        if (tm.buffType === 'baron') {
          chips.push(
            `<span class="status-chip buff-baron">${L(`👑 바론 버프 공1.6x · ${tm.buffRemaining}s`, `👑 Baron 1.6x ATK · ${tm.buffRemaining}s`)}</span>`
          );
        } else {
          chips.push(
            `<span class="status-chip buff-dragon">${L(`🔥 드래곤 광폭화 공1.45x · ${tm.buffRemaining}s`, `🔥 Dragon 1.45x ATK · ${tm.buffRemaining}s`)}</span>`
          );
        }
      }
      if (tm.underdog && snap.status === 'playing') {
        chips.push(`<span class="status-chip bounty">${L('🔥 역전 현상금 EXP·G +35%', '🔥 Comeback +35% XP/G')}</span>`);
      }
      const html = chips.join('');
      if (stripEl._lastHtml !== html) {
        stripEl._lastHtml = html;
        stripEl.innerHTML = html;
      }
    }
  }

  // Central Objective Contest HUD (Dragon / Baron)
  const objHud = document.getElementById('obj-hud');
  const objNextPill = document.getElementById('obj-countdown-pill');
  const objLiveCard = document.getElementById('obj-live-card');
  const obj = snap.objective;
  if (objHud && obj) {
    if (snap.status !== 'playing') {
      objHud.classList.add('hidden');
    } else {
      objHud.classList.remove('hidden');
      if (obj.active) {
        objNextPill.classList.add('hidden');
        objLiveCard.classList.remove('hidden');
        const isBaron = obj.type === 'baron';
        objLiveCard.classList.toggle('baron', isBaron);
        document.getElementById('obj-live-badge').textContent = isBaron
          ? L('👑 바론 내셔 쟁탈전', '👑 Baron Nashor Contest')
          : L('🐉 화염 드래곤 쟁탈전', '🐉 Infernal Dragon Contest');
        document.getElementById('obj-live-timer').textContent = formatClock(obj.remaining);
        document.getElementById('obj-score-a').textContent = obj.scoreA;
        document.getElementById('obj-score-b').textContent = obj.scoreB;
        const tot = obj.scoreA + obj.scoreB;
        const pctA = tot > 0 ? Math.max(8, Math.min(92, (obj.scoreA / tot) * 100)) : 50;
        document.getElementById('obj-bar-a').style.width = `${pctA}%`;
        document.getElementById('obj-bar-b').style.width = `${100 - pctA}%`;
        document.getElementById('obj-live-sub').textContent = isBaron
          ? L(
              '정답 점수 (하1 · 중2 · 상3) · 승리 시 상대 전 병력 소멸 + 공1.6배 + 정예 기사 2기!',
              'Points: Easy 1 · Med 2 · Hard 3 · Winner WIPES all enemy troops + 1.6x ATK + 2 Elites!'
            )
          : L(
              '정답 점수 (하1 · 중2 · 상3) · 승리 시 상대 병력 절반 소멸 + 광폭화 + 정예 기사!',
              'Points: Easy 1 · Med 2 · Hard 3 · Winner HALVES enemy troops + Fury + Giant Elite!'
            );
      } else if (obj.nextSpawnIn > 0 && snap.stageRemaining > 90) {
        objLiveCard.classList.add('hidden');
        objNextPill.classList.remove('hidden');
        const nextIsBaron = (obj.round + 1) % 2 === 0;
        document.getElementById('obj-next-icon').textContent = nextIsBaron ? '👑' : '🐉';
        document.getElementById('obj-next-text').textContent = nextIsBaron
          ? L(`바론 내셔 출현까지 ${formatClock(obj.nextSpawnIn)}`, `Baron Nashor in ${formatClock(obj.nextSpawnIn)}`)
          : L(`화염 드래곤 출현까지 ${formatClock(obj.nextSpawnIn)}`, `Infernal Dragon in ${formatClock(obj.nextSpawnIn)}`);
      } else {
        objHud.classList.add('hidden');
      }
    }
  }

  // Center Timer & Phase
  const statusLabel =
    snap.status === 'lobby'
      ? L('전투 대기 중', 'Waiting for Battle')
      : snap.status === 'paused'
      ? L('⏸️ 일시정지', '⏸️ Paused')
      : snap.status === 'ended'
      ? L('🏁 경기 종료', '🏁 Match Over')
      : snap.stageLabel;
  document.getElementById('phase-label').textContent = statusLabel;
  document.getElementById('timer-clock').textContent = formatClock(snap.stageRemaining);

  // Bottom: My Team Noise (hidden in intra-class mode where both teams share one classroom)
  const noiseSeg = document.querySelector('.seg-noise');
  const firstSep = noiseSeg?.nextElementSibling;
  const hideNoise = snap.mode === 'intra';
  if (noiseSeg) noiseSeg.style.display = hideNoise ? 'none' : '';
  if (firstSep && firstSep.classList.contains('cmd-sep')) firstSep.style.display = hideNoise ? 'none' : '';
  document.querySelector('.cmd-bar')?.classList.toggle('intra-bar', hideNoise);

  const myTm = snap.teams[myTeam];
  const thresh = snap.cfg?.noiseThreshold ?? 45;
  document.getElementById('noise-thresh-mark').style.left = `${thresh}%`;
  // Outside the battle the level is not sent to the server, so show the local mic reading.
  const localMicOn = Boolean(mic && mic.active) && snap.status !== 'playing';
  const noiseLevel = localMicOn ? mic.level : myTm.noiseLevel;
  if (myTm.noiseActive || localMicOn) {
    document.getElementById('noise-fill').style.width = `${noiseLevel}%`;
    document.getElementById('noise-val').textContent = `${noiseLevel}`;
    const quiet = noiseLevel <= thresh;
    document.getElementById('noise-sub').textContent = quiet
      ? L(
          `정숙 충전 ${Math.round(myTm.noiseQuietProgress * 100)}% · 누적 ${myTm.noiseBonuses}회`,
          `Quiet ${Math.round(myTm.noiseQuietProgress * 100)}% · ${myTm.noiseBonuses} bonuses`
        )
      : L(`기준(${thresh}) 초과 · 조용히 하면 지원군!`, `Above ${thresh} · Stay quiet for bonus knights!`);
  } else {
    document.getElementById('noise-fill').style.width = '0%';
    document.getElementById('noise-val').textContent = 'OFF';
    document.getElementById('noise-sub').textContent = L('마이크 미사용', 'Mic OFF');
  }

  // Bottom: Team EXP & Auto-upgrade
  const teamExp = myTm.exp ?? 0;
  if (snap.mode === 'intra') {
    const expA = snap.teams.A.exp ?? 0;
    const expB = snap.teams.B.exp ?? 0;
    document.getElementById('gold-val').textContent = `${expA} / ${expB} EXP`;
    document.getElementById('upgrade-target').textContent = L(
      `${snap.teams.A.name} vs ${snap.teams.B.name} 경험치`,
      `${snap.teams.A.name} vs ${snap.teams.B.name} EXP`
    );
    const ratio = Math.min(100, (expA / Math.max(1, expA + expB)) * 100);
    document.getElementById('upg-fill').style.width = `${expA + expB > 0 ? ratio : 50}%`;
  } else {
    document.getElementById('gold-val').textContent = `${teamExp} EXP`;
    if (myTm.nextUpgrade) {
      const u = myTm.nextUpgrade;
      const pct = Math.min(100, (teamExp / Math.max(1, u.cost)) * 100);
      document.getElementById('upgrade-target').textContent = `${u.label} (${teamExp}/${u.cost} EXP)`;
      document.getElementById('upg-fill').style.width = `${pct}%`;
    } else {
      document.getElementById('upgrade-target').textContent = L('모든 업그레이드 완료!', 'All upgrades maxed!');
      document.getElementById('upg-fill').style.width = '100%';
    }
  }

  // Bottom: Herald Logs (latest 1 headline in compact command bar)
  const logEl = document.getElementById('herald-logs');
  const recent = (snap.logs || []).slice(-1);
  logEl.innerHTML = recent.map((l) => `<div class="herald-item">${escapeHtml(l.text)}</div>`).join('');

  // Lobby Waiting Room Overlay
  updateLobbyUI(snap);

  // Sync sequential battle BGM with match state (fade in on playing, fade out on pause/plan/lobby/ended)
  bgm.setMatchStatus(snap.status);

  // Homeroom Teacher Action Dock (Timeout & Crisis Ultimate)
  if (teacherDock && roomCode && !demoMode) {
    const showDock = snap.status === 'playing' || snap.status === 'paused';
    teacherDock.classList.toggle('hidden', !showDock);
    if (showDock) {
      const tLeft = myTm.timeoutsLeft ?? 0;
      const uLeft = myTm.ultCharges ?? 0;
      const enemiesIn = myTm.enemiesInTerritory ?? 0;

      if (btnPauseToggle) {
        btnPauseToggle.textContent = snap.status === 'paused' ? L('▶️ 전투 재개', '▶️ Resume') : L('⏸️ 일시정지', '⏸️ Pause');
      }

      btnTimeout.disabled = snap.status !== 'playing' || tLeft <= 0;
      btnTimeout.innerHTML = `${L('⏱️ 1분 타임아웃', '⏱️ 1m Timeout')} <span class="dock-badge">${tLeft}/2</span>`;

      if (btnEndMatch) {
        btnEndMatch.textContent = L('🏁 경기 종료', '🏁 End Match');
        btnEndMatch.disabled = snap.status !== 'playing' && snap.status !== 'paused';
      }

      if (snap.mode === 'intra') {
        btnUlt.classList.add('hidden');
        btnSurrender?.classList.add('hidden');
      } else {
        btnUlt.classList.remove('hidden');
        btnSurrender?.classList.remove('hidden');
        if (btnSurrender) {
          btnSurrender.textContent = L('🏳️ 항복하고 나가기', '🏳️ Surrender & Exit');
          btnSurrender.disabled = snap.status !== 'playing' && snap.status !== 'paused';
        }
        btnUlt.disabled = snap.status !== 'playing' || uLeft <= 0;
        btnUlt.classList.toggle('alert', snap.status === 'playing' && uLeft > 0 && enemiesIn > 0);
        if (uLeft <= 0) {
          btnUlt.innerHTML = `${L('⚡ 궁극기 사용 완료', '⚡ Ultimate Used')} <span class="dock-badge">0/3</span>`;
        } else if (enemiesIn > 0) {
          btnUlt.innerHTML = `${L(`⚡ 궁극기 발동! (침입 ${enemiesIn}명 전멸)`, `⚡ Cast Purge! (Wipe ${enemiesIn})`)} <span class="dock-badge">${uLeft}/3</span>`;
        } else {
          btnUlt.innerHTML = `${L('⚡ 궁극기 · 진영 수호', '⚡ Ultimate · Purge')} <span class="dock-badge">${uLeft}/3</span>`;
        }
      }
    }
  }

  // Trigger dramatic banners & SFX on game events
  for (const ev of snap.events || []) {
    if (seenUltEvents.has(ev.id)) continue;
    if (ev.type === 'ult_purge') {
      seenUltEvents.add(ev.id);
      sfx.playUltimate();
      const casterName = snap.teams[ev.team]?.name || ev.team;
      showUltBanner(casterName, ev.wiped || 0);
    } else if (ev.type === 'obj_start') {
      seenUltEvents.add(ev.id);
      const isBaron = ev.objType === 'baron';
      sfx.playObjStart(isBaron);
      showEventCutin({
        icon: isBaron ? '👑' : '🐉',
        eyebrow: isBaron ? 'BARON NASHOR APPEARED' : 'INFERNAL DRAGON APPEARED',
        title: L(`${ev.label} 출현! 60초 쟁탈전 시작!`, `${ev.label} Appeared! 60s Contest!`),
        sub: isBaron
          ? L('더 많은 점수를 얻은 반에게 상대 전 병력 소멸 + 공 1.6배 + 정예 기사 2기!', 'Higher score WIPES all enemy troops + 1.6x ATK + 2 Giant Elites!')
          : L('더 많은 점수를 얻은 반에게 상대 병력 절반 소멸 + 광폭화 + 거대 정예 기사!', 'Higher score HALVES enemy troops + Fury + Giant Elite Knight!'),
        theme: isBaron ? 'baron' : 'dragon',
        duration: 4200,
      });
    } else if (ev.type === 'obj_win') {
      seenUltEvents.add(ev.id);
      const isBaron = ev.objType === 'baron';
      sfx.playObjWin(isBaron);
      const wName = snap.teams[ev.team]?.name || ev.team;
      showEventCutin({
        icon: isBaron ? '👑' : '🔥',
        eyebrow: isBaron ? 'BARON SLAIN' : 'DRAGON SLAIN',
        title: L(`${wName}, ${ev.label} 처치! (${ev.scoreA} : ${ev.scoreB})`, `${wName} Slayed ${ev.label}! (${ev.scoreA} : ${ev.scoreB})`),
        sub: isBaron
          ? L(
              `상대 전 병력 ${ev.wiped ?? 0}명 전멸! + 45초 바론 버프(공1.6x·속1.25x) + 정예 기사 2기!`,
              `WIPED ${ev.wiped ?? 0} enemy troops! + 45s Baron Buff (1.6x ATK · 1.25x SPD) + 2 Elites!`
            )
          : L(
              `상대 병력 절반(${ev.wiped ?? 0}명) 화염 소멸! + 40초 광폭화 + 거대 정예 기사 출격!`,
              `HALVED enemy troops (-${ev.wiped ?? 0})! + 40s Fury + Giant Elite Knight!`
            ),
        theme: isBaron ? 'baron' : 'dragon',
        duration: 4400,
      });
    } else if (ev.type === 'hero_summon') {
      seenUltEvents.add(ev.id);
      sfx.playHeroSummon();
      const tName = snap.teams[ev.team]?.name || ev.team;
      showEventCutin({
        icon: '✨',
        eyebrow: `${ev.streak} STREAK LEGENDARY SUMMON`,
        title: L(`${tName} [${ev.name}] 황금 정예 기사 소환!`, `${tName} [${ev.name}] Summoned a Golden Elite!`),
        sub: L(
          `${ev.streak}연속 정답 달성! ${laneLabel(ev.lane)}로 거대 기사 출격!`,
          `${ev.streak}-streak achieved! Giant Knight deployed to ${laneLabel(ev.lane)}!`
        ),
        theme: 'gold',
        duration: 3200,
      });
    } else if (ev.type === 'tower_destroy') {
      seenUltEvents.add(ev.id);
      sfx.playTowerDestroy();
    } else if (ev.type === 'army_upgrade') {
      seenUltEvents.add(ev.id);
      sfx.playArmyUpgrade();
    } else if (ev.type === 'phase_change') {
      seenUltEvents.add(ev.id);
      sfx.playMatchStart();
    } else if (ev.type === 'match_end') {
      seenUltEvents.add(ev.id);
      sfx.playMatchEnd();
    }
  }

  // Plan Timeout Overlay
  const planOverlay = document.getElementById('plan-overlay');
  if (snap.status === 'plan') {
    planOverlay.classList.remove('hidden');
    document.getElementById('plan-countdown').textContent = formatClock(snap.stageRemaining);
    const callerName = snap.planCallerTeam ? snap.teams[snap.planCallerTeam]?.name : null;
    document.getElementById('plan-caller-note').textContent = callerName
      ? L(`${callerName} 담임 선생님 요청 · 1분 작전타임`, `Requested by ${callerName} · 1-Min Timeout`)
      : L('작전타임 진행 중', 'Tactical Timeout in Progress');
    if (btnEndTimeout) {
      btnEndTimeout.classList.toggle('hidden', Boolean(snap.planCallerTeam && snap.planCallerTeam !== myTeam));
    }
    document.getElementById('plan-team-title').textContent = L(`${myTm.name} 전략 현황`, `${myTm.name} Tactical Status`);
    document.getElementById('plan-base-info').textContent = L(
      `군단 Lv${myTm.armyLevel ?? 0} (전 병력 공·방 +${(myTm.armyLevel ?? 0) * 12}%) · 성채 ${myTm.baseHp}/${myTm.baseMaxHp} · 정답 ${myTm.totalSolved}문제`,
      `Army Lv${myTm.armyLevel ?? 0} (ATK/DEF +${(myTm.armyLevel ?? 0) * 12}%) · Citadel ${myTm.baseHp}/${myTm.baseMaxHp} · Solved ${myTm.totalSolved}`
    );
    document.getElementById('plan-upgrade-info').textContent = myTm.nextUpgrade
      ? L(
          `다음 전체 강화: ${myTm.nextUpgrade.label} (${teamExp} / ${myTm.nextUpgrade.cost} EXP)`,
          `Next Army Upgrade: ${myTm.nextUpgrade.label} (${teamExp} / ${myTm.nextUpgrade.cost} EXP)`
        )
      : L('최대 강화 달성!', 'Max upgrade reached!');

    const slots = myTeam === 'A' ? [0, 1] : [3, 2];
    document.getElementById('plan-lanes-list').innerHTML = LANE_IDS.map((id) => {
      const l = snap.lanes[id];
      const twTxt = slots
        .map((s) => {
          const tw = l.towers[s];
          return tw.level > 0 ? L(`${tw.level}차 (${Math.round((tw.hp / tw.maxHp) * 100)}%)`, `T${tw.level} (${Math.round((tw.hp / tw.maxHp) * 100)}%)`) : L('파괴됨', 'Destroyed');
        })
        .join(' / ');
      const pct = Math.round((myTeam === 'A' ? l.frontFrac : 1 - l.frontFrac) * 100);
      return `<div><strong>${laneLabel(id)}</strong> · ${L('전선', 'Front')} ${pct}% · ${L('포탑', 'Towers')}: ${twTxt}</div>`;
    }).join('');
  } else {
    planOverlay.classList.add('hidden');
  }

  // End Overlay
  const endOverlay = document.getElementById('end-overlay');
  if (snap.status === 'ended' && snap.result) {
    if (!endOverlayDismissed) {
      endOverlay.classList.remove('hidden');
    }
    const r = snap.result;
    document.getElementById('end-banner').textContent =
      r.winner === 'draw' ? L('🤝 무승부!', '🤝 Draw!') : L(`🏆 ${snap.teams[r.winner].name} 승리!`, `🏆 ${snap.teams[r.winner].name} Wins!`);
    document.getElementById('end-reason').textContent = L(
      `승리 사유: ${r.winReason} · 경기 시간 ${formatClock(r.durationSec)}`,
      `Reason: ${r.winReason} · Duration ${formatClock(r.durationSec)}`
    );

    if (!simMode) showRankButton(roomCode, myTeam, r.endedAt); // [랭킹]

    for (const t of ['A', 'B']) {
      const lc = t.toLowerCase();
      document.getElementById(`end-name-${lc}`).textContent = snap.teams[t].name;
      const ratio = t === 'A' ? r.ratioA : r.ratioB;
      const terr = t === 'A' ? r.territoryA : r.territoryB;
      const solved = t === 'A' ? r.solvedA : r.solvedB;
      document.getElementById(`end-stat-${lc}`).textContent = L(
        `성채 ${ratio}% · 점령 ${terr}% · 정답 ${solved}문제`,
        `Citadel ${ratio}% · Territory ${terr}% · Solved ${solved}`
      );
      const mvps = r.mvp?.[t] || [];
      document.getElementById(`end-mvp-${lc}`).innerHTML = mvps.length
        ? mvps
            .map(
              (m) =>
                `<li><strong>${escapeHtml(m.name)}</strong> — ${L(`${m.solved}문제 · 병력 ${m.soldiers} · ${m.gold}G`, `${m.solved} solved · ${m.soldiers} knights · ${m.gold}G`)}</li>`
            )
            .join('')
        : `<li>${L('참여 기록 없음', 'No records')}</li>`;
    }
  } else {
    if (prevSnapStatus === 'ended') {
      seenUltEvents.clear();
    }
    endOverlayDismissed = false;
    endOverlay.classList.add('hidden');
  }
  prevSnapStatus = snap.status;
}

let wsLastMsgAt = 0;
let wsReconnectTimer = null;
let wsPingTimer = null;
let wsTries = 0;
let roomGone = false;
function connectWebSocket() {
  if (!roomCode || roomGone) return;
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
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = `${proto}//${location.host}/ws?code=${encodeURIComponent(roomCode)}&role=display&team=${myTeam}`;
  const curWs = new WebSocket(url);
  ws = curWs;
  wsLastMsgAt = Date.now();

  curWs.addEventListener('open', () => {
    if (ws !== curWs) return;
    wsLastMsgAt = Date.now();
    wsPingTimer = setInterval(() => {
      if (ws !== curWs) return;
      if (Date.now() - wsLastMsgAt > 30000) {
        // Zombie half-open socket detected -> force clean reconnect
        try { curWs.close(); } catch { /* ignore */ }
        connectWebSocket();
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
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'pong') return;
      if (msg.type === 'snapshot') {
        updateHUD(msg.data);
        battleScene?.applySnapshot(msg.data);
      } else if (msg.type === 'action_denied') {
        if (msg.action === 'ultimate' && msg.reason === 'no_enemy_in_territory') {
          showDisplayToast(L('우리 진영에 침입한 적군이 아직 없습니다! 위기 상황에서 사용해 주세요.', 'No enemies inside your territory yet! Save it for an emergency.'));
        } else if (msg.action === 'timeout' && msg.reason === 'no_timeouts') {
          showDisplayToast(L('1분 타임아웃 2회를 모두 사용했습니다.', 'All 2 timeouts have been used.'));
        }
      }
    } catch {
      // ignore
    }
  });

  curWs.addEventListener('close', (ev) => {
    if (curWs._intentionalClose || ws !== curWs) return;
    clearInterval(wsPingTimer);
    if (isRoomGone(ev.code)) {
      roomGone = true;
      showDisplayToast(L('종료된 방이에요. 선생님 화면에서 새 방을 만들어 주세요.', 'This room has ended. Create a new one on the teacher page.'), true);
      return;
    }
    wsReconnectTimer = setTimeout(connectWebSocket, reconnectDelay(wsTries++));
  });
}

window.addEventListener('online', () => {
  if (roomCode && !simMode && (!ws || ws.readyState !== WebSocket.OPEN)) {
    connectWebSocket();
  }
});

async function enterBattle(withMic) {
  if (withMic) {
    try {
      mic = new MicMonitor((level) => {
        // The server only uses noise while the battle runs; staying silent otherwise lets the room sleep.
        if (prevSnapStatus !== 'playing') paintLocalNoise(level);
        if (prevSnapStatus === 'playing' && ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'noise', level }));
        }
      });
      await mic.start();
    } catch (err) {
      alert(L(`마이크 연결 실패: ${err.message}\n마이크 없이 입장합니다.`, `Mic error: ${err.message}\nEntering without mic.`));
    }
  }
  gateOverlay.classList.add('hidden');
  connectWebSocket();
}

async function toggleLobbyMic() {
  if (micEnabled) {
    if (mic && typeof mic.stop === 'function') mic.stop();
    mic = null;
    micEnabled = false;
    btnLobbyMic.classList.remove('active');
    btnLobbyMic.textContent = L('🎤 정숙 마이크: OFF', '🎤 Quiet Mic: OFF');
    return;
  }
  try {
    mic = new MicMonitor((level) => {
      if (prevSnapStatus !== 'playing') paintLocalNoise(level);
      if (prevSnapStatus === 'playing' && ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'noise', level }));
      }
    });
    await mic.start();
    micEnabled = true;
    btnLobbyMic.classList.add('active');
    btnLobbyMic.textContent = L('🎤 정숙 마이크: ON', '🎤 Quiet Mic: ON');
  } catch (err) {
    alert(L(`마이크 연결 실패: ${err.message}`, `Mic connection failed: ${err.message}`));
  }
}

btnLobbyMic.addEventListener('click', toggleLobbyMic);

btnLobbyReady.addEventListener('click', () => {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  if (isIntraMode) {
    ws.send(JSON.stringify({ type: 'start_intra' }));
  } else {
    ws.send(JSON.stringify({ type: 'ready', ready: !myReadyState }));
  }
});

btnLobbyShuffle?.addEventListener('click', () => {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'shuffle_teams' }));
});

document.getElementById('lobby-roster-list')?.addEventListener('click', (e) => {
  const btn = e.target.closest('.roster-kick-btn');
  if (!btn || !ws || ws.readyState !== WebSocket.OPEN) return;
  const pid = btn.dataset.pid;
  if (pid) {
    ws.send(JSON.stringify({ type: 'kick', pid }));
  }
});

btnPauseToggle?.addEventListener('click', () => {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ type: 'toggle_pause' }));
});

btnTimeout?.addEventListener('click', () => {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ type: 'timeout' }));
});

btnEndTimeout?.addEventListener('click', () => {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ type: 'end_timeout' }));
});

btnUlt?.addEventListener('click', () => {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ type: 'ultimate' }));
});

btnSurrender?.addEventListener('click', () => {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  const ok = confirm(
    L(
      '정말 항복하고 경기를 종료하시겠습니까?\n상대 반의 승리로 즉시 처리됩니다.',
      'Are you sure you want to surrender?\nThe opposing class will win immediately.'
    )
  );
  if (!ok) return;
  ws.send(JSON.stringify({ type: 'surrender' }));
});

btnEndMatch?.addEventListener('click', () => {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  const ok = confirm(
    L(
      '지금 경기를 종료하시겠습니까?\n현재까지 푼 문제 수로 승패가 결정됩니다.',
      'End the match now?\nThe winner will be decided by total problems solved.'
    )
  );
  if (!ok) return;
  ws.send(JSON.stringify({ type: 'end_match' }));
});

function syncBgmButton() {
  if (!btnBgm) return;
  btnBgm.classList.toggle('muted', bgm.muted);
  btnBgm.textContent = bgm.muted ? L('🔇 브금 OFF', '🔇 BGM OFF') : L('🎵 브금', '🎵 BGM');
}
syncBgmButton();
btnBgm?.addEventListener('click', () => {
  bgm.toggleMute();
  syncBgmButton();
});

function syncSfxButton() {
  if (!btnSfx) return;
  btnSfx.classList.toggle('muted', sfx.muted);
  btnSfx.textContent = sfx.muted ? L('🔇 음소거', '🔇 Muted') : L('🔊 효과음', '🔊 SFX');
}
syncSfxButton();
btnSfx?.addEventListener('click', () => {
  sfx.toggleMute();
  syncSfxButton();
});

document.getElementById('btn-end-restart')?.addEventListener('click', () => {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  const ok = confirm(
    L(
      '새 경기를 시작하면 이번 경기의 학생별 결과가 지워져요.\n필요하면 방을 만든 선생님 화면에서 「결과지 PDF 출력」을 먼저 눌러 주세요.\n\n새 경기를 시작할까요?',
      'Starting a new match erases the student results of this one.\nTo keep them, first press "Save PDF report" on the screen of the teacher who made the room.\n\nStart a new match?'
    )
  );
  if (!ok) return;
  endOverlayDismissed = false;
  seenUltEvents.clear();
  ws.send(JSON.stringify({ type: 'restart_match' }));
});

document.getElementById('btn-end-close')?.addEventListener('click', () => {
  window.close();
  // Fallback if browser blocks closing a non-script-opened tab
  setTimeout(() => {
    location.href = withLangPrefix('/');
  }, 150);
});

document.getElementById('btn-enter-mic').addEventListener('click', () => enterBattle(true));
document.getElementById('btn-enter-nomic').addEventListener('click', () => enterBattle(false));

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}

function syncFullscreenButtons() {
  const isFs = Boolean(document.fullscreenElement);
  const label = isFs ? L('⛶ 창모드', '⛶ Exit Full') : L('⛶ 전체화면', '⛶ Fullscreen');
  const b1 = document.getElementById('btn-fullscreen');
  const b2 = document.getElementById('btn-lobby-fs');
  if (b1) b1.textContent = label;
  if (b2) b2.textContent = label;
}

document.getElementById('btn-fullscreen')?.addEventListener('click', toggleFullscreen);
document.getElementById('btn-lobby-fs')?.addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', () => {
  syncFullscreenButtons();
  battleScene?.resize();
});

window.addEventListener('resize', () => battleScene?.resize());

// If opened with ?sim=1, run local 3D AI bot simulation directly in browser!
let simGame = null;
let simBots = [];
let simSpeed = 5;
let simTimer = null;

function pickSimLane(b, game) {
  const strat =
    b.team === 'A'
      ? document.getElementById('sim-strat-a')?.value || 'reactive'
      : document.getElementById('sim-strat-b')?.value || 'reactive';

  if (strat === 'all_top') return 'top';
  if (strat === 'all_mid') return 'mid';
  if (strat === 'all_bot') return 'bot';
  if (strat === 'top_focus') {
    const x = Math.random();
    return x < 0.7 ? 'top' : x < 0.85 ? 'mid' : 'bot';
  }
  if (strat === 'mid_focus') {
    const x = Math.random();
    return x < 0.7 ? 'mid' : x < 0.85 ? 'top' : 'bot';
  }
  if (strat === 'bot_focus') {
    const x = Math.random();
    return x < 0.7 ? 'bot' : x < 0.85 ? 'mid' : 'top';
  }
  if (strat === 'balanced') {
    const lane = LANE_IDS[b.rr % 3];
    b.rr += 1;
    return lane;
  }
  if (strat === 'reactive') {
    if (Math.random() < 0.7) {
      return LANE_IDS.reduce((best, id) => {
        const l = game.lanes[id];
        const bL = game.lanes[best];
        const th = b.team === 'A' ? 1 - l.front / l.total : l.front / l.total;
        const bTh = b.team === 'A' ? 1 - bL.front / bL.total : bL.front / bL.total;
        return th > bTh ? id : best;
      }, 'mid');
    }
    const lane = LANE_IDS[b.rr % 3];
    b.rr += 1;
    return lane;
  }
  return LANE_IDS[Math.floor(Math.random() * 3)];
}

function startLocalSim() {
  if (simTimer) clearInterval(simTimer);
  const perTeam = Number(document.getElementById('sim-count')?.value || 10);
  const ratioVal = Number(document.getElementById('sim-matchup')?.value || 1.0);
  const skillA = ratioVal >= 1 ? ratioVal : 1.0;
  const skillB = ratioVal < 1 ? 1 / ratioVal : 1.0;

  simGame = new Game({
    ...(perTeam >= 20 ? SIM_BALANCE_LARGE : SIM_BALANCE),
    lang: LANG,
    teamNames: IS_EN ? { A: 'Blue (AI)', B: 'Red (AI)' } : { A: '5반(AI)', B: '6반(AI)' },
    timeScale: simSpeed,
  });
  simGame.start();
  simBots = [];
  for (const team of ['A', 'B']) {
    const sk = team === 'A' ? skillA : skillB;
    for (let i = 0; i < perTeam; i++) {
      const pid = `sim_${team}_${i}`;
      simGame.joinPlayer(pid, team, IS_EN ? `${team === 'A' ? 'Blue' : 'Red'}Bot${i + 1}` : `${team === 'A' ? '5반' : '6반'}봇${i + 1}`);
      const r = i / perTeam;
      const tier = r < 0.4 ? 'easy' : r < 0.8 ? 'mid' : 'hard';
      simGame.setPlayerTier(pid, tier);
      const baseSec = tier === 'easy' ? 18 : tier === 'mid' ? 30 : 52;
      const acc = Math.min(0.95, (tier === 'easy' ? 0.86 : tier === 'mid' ? 0.76 : 0.66) * (0.7 + 0.3 * sk));
      simBots.push({ pid, team, baseSec: baseSec / sk, acc, nextAt: Math.random() * 10 + 2, rr: i % 3 });
    }
  }
  endOverlayDismissed = false;
  seenUltEvents.clear();

  const snap0 = simGame.getSnapshot([]);
  updateHUD(snap0);
  battleScene?.applySnapshot(snap0);

  let stepCounter = 0;
  simTimer = setInterval(() => {
    if (!simGame) return;
    // Step in small substeps so high speed (10x/20x) stays accurate
    const subSteps = Math.max(1, Math.min(10, Math.ceil(simSpeed / 2)));
    const subDt = 0.1 / subSteps;
    for (let s = 0; s < subSteps; s++) {
      if (simGame.status === 'ended') break;
      simGame.tick(subDt);
      if (simGame.status === 'playing') {
        for (const b of simBots) {
          if (simGame.elapsed >= b.nextAt) {
            const p = simGame.players.get(b.pid);
            if (p && p.problem && simGame.elapsed >= p.cooldownUntil) {
              const lane = pickSimLane(b, simGame);
              const ok = Math.random() < b.acc;
              simGame.submitAnswer(b.pid, ok ? String(p.problem.answer) : '999999', lane);
              const stats = [['atk', p.atkLevel], ['spd', p.spdLevel], ['def', p.defLevel]].sort((x, y) => x[1] - y[1]);
              const [st, lv] = stats[0];
              if (lv < 10 && p.gold >= statUpgradeCost(lv)) simGame.upgradePlayerStat(b.pid, st);
            }
            b.nextAt = simGame.elapsed + b.baseSec * (0.7 + Math.random() * 0.6);
          }
        }
      }
    }
    stepCounter++;
    if (stepCounter % 2 === 0 || simGame.status === 'ended') {
      const snap = simGame.getSnapshot(simGame.drainEvents());
      updateHUD(snap);
      battleScene?.applySnapshot(snap);
      const sA = simGame.teams.A.totalSolved;
      const sB = simGame.teams.B.totalSolved;
      const avgLv = (t) => {
        const ps = [...simGame.players.values()].filter((p) => p.team === t);
        return ps.length ? (ps.reduce((a, p) => a + p.atkLevel + p.spdLevel + p.defLevel, 0) / (ps.length * 3)).toFixed(1) : '0.0';
      };
      const stEl = document.getElementById('sim-stats');
      if (stEl) {
        stEl.textContent = L(
          `정답 ${sA} vs ${sB} (차 ${Math.abs(sA - sB)}) · 평균강화 Lv${avgLv('A')}/Lv${avgLv('B')}`,
          `Solved ${sA} vs ${sB} (Δ${Math.abs(sA - sB)}) · Avg Lv${avgLv('A')}/Lv${avgLv('B')}`
        );
      }
    }
  }, 100);
}

if (simMode) {
  gateOverlay.classList.add('hidden');
  lobbyOverlay.classList.add('hidden');
  document.getElementById('sim-dock')?.classList.remove('hidden');
  for (const btn of document.querySelectorAll('.sim-speed-btn')) {
    btn.addEventListener('click', () => {
      simSpeed = Number(btn.dataset.speed) || 1;
      document.querySelectorAll('.sim-speed-btn').forEach((b) => b.classList.toggle('active', b === btn));
      if (simGame) simGame.updateConfig({ timeScale: simSpeed });
    });
  }
  document.getElementById('sim-matchup')?.addEventListener('change', startLocalSim);
  document.getElementById('sim-count')?.addEventListener('change', startLocalSim);
  document.getElementById('sim-restart')?.addEventListener('click', startLocalSim);
  document.getElementById('btn-end-restart')?.addEventListener('click', () => {
    if (simMode) startLocalSim();
  });
} else if (roomCode && !demoMode) {
  initLobbyQR();
  gateOverlay.classList.add('hidden');
  lobbyOverlay.classList.remove('hidden');
  connectWebSocket();
}

// Initialize 3D engine immediately while gate/waiting screen is displayed
(async () => {
  try {
    battleScene = new BattleScene(canvas, worldOverlay, {
      quality: initialQuality,
      manualQuality: Boolean(reqQuality),
    });

    await battleScene.init((pct, label) => {
      loadBar.style.width = `${pct}%`;
      loadText.textContent = `${pct}% · ${label}`;
      if (lobbyLoadPill) lobbyLoadPill.textContent = L(`3D 전장 로딩 ${pct}%`, `3D Loading ${pct}%`);
    });

    loadWrap.style.display = 'none';
    gateSubtitle.textContent = L('전장 준비가 완료되었습니다. 입장 방식을 선택하세요.', 'Battlefield ready! Choose how to enter.');
    gateActions.classList.remove('hidden');
    if (lobbyLoadPill) {
      lobbyLoadPill.textContent = L('✅ 3D 전장 준비됨', '✅ 3D Ready');
      lobbyLoadPill.classList.add('loaded');
    }
    if (roomCode && !demoMode) {
      gateOverlay.classList.add('hidden');
    }
    if (latestSnap) {
      battleScene.applySnapshot(latestSnap);
    }

    // Expose debug/verification hook for Playwright automated visual tests
    window.__BATTLE_DEBUG__ = {
      scene: battleScene,
      dismissGate: () => gateOverlay.classList.add('hidden'),
      pauseLoop: () => battleScene.pauseLoop(),
      stepFrames: (n, dt) => battleScene.stepFrames(n, dt),
      injectSnapshot: (snap) => {
        updateHUD(snap);
        battleScene.applySnapshot(snap);
      },
      setQuality: (q) => battleScene.setQuality(q),
      getPerf: () => ({
        quality: battleScene.quality,
        avgFrameMs: Number(battleScene.avgFrameMs.toFixed(2)),
        fps: Number((1000 / Math.max(1, battleScene.avgFrameMs)).toFixed(1)),
      }),
    };

    if (demoMode) {
      gateOverlay.classList.add('hidden');
    }
    if (simMode) {
      startLocalSim();
    }

    const syncQualitySwitch = () => {
      if (!qualitySwitch) return;
      for (const btn of qualitySwitch.querySelectorAll('.q-opt')) {
        const active = btn.dataset.q === battleScene.quality;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-checked', active ? 'true' : 'false');
      }
    };

    if (qualitySwitch) {
      if (IS_EN) {
        qualitySwitch.setAttribute('aria-label', 'Graphics quality');
      }
      qualitySwitch.title = L(
        '그래픽 화질 전환: 저(30FPS·저사양) / 중(균형) / 고(고화질)',
        'Graphics quality: Low (30FPS) / Med (Balanced) / High'
      );
      qualitySwitch.addEventListener('click', (e) => {
        const btn = e.target.closest('.q-opt');
        if (!btn) return;
        const q = btn.dataset.q;
        if (!['low', 'medium', 'high'].includes(q)) return;
        battleScene.manualQuality = true;
        battleScene.setQuality(q);
        try { localStorage.setItem('mathwar_quality', q); } catch {}
        syncQualitySwitch();
      });
      syncQualitySwitch();
    }

    setInterval(() => {
      if (!battleScene) return;
      syncQualitySwitch();
      if (qualityFps) {
        const rawFps = Math.round(1000 / Math.max(1, battleScene.avgFrameMs));
        qualityFps.textContent = `${Math.min(60, rawFps)} FPS`;
      }
    }, 800);
  } catch (err) {
    console.error(err);
    loadWrap.style.display = 'none';
    webglErrorEl.classList.remove('hidden');
    webglErrorEl.textContent =
      err.message === 'WEBGL2_UNSUPPORTED'
        ? L(
            '이 브라우저/기기에서 WebGL2를 사용할 수 없습니다. Chrome/Edge 최신 버전에서 하드웨어 가속을 켜고 다시 시도해주세요.',
            'WebGL2 is not supported on this browser/device. Please use the latest Chrome or Edge with hardware acceleration enabled.'
          )
        : L(`3D 전장 로딩 오류: ${err.message}`, `3D loading error: ${err.message}`);
  }
})();
