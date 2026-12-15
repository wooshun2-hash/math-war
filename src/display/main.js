// Display Screen Controller: WebSocket sync, MicMonitor, 3D BattleScene, HUD updates, Waiting Room, AI Sim, & debug hook
import QRCode from 'qrcode';
import { BattleScene } from './engine/BattleScene.js';
import { MicMonitor } from './mic.js';
import { LANE_IDS, LANE_LABELS } from '../../shared/map.js';
import { Game, statUpgradeCost } from '../../shared/game.js';

const params = new URLSearchParams(location.search);
const roomCode = params.get('code') || '';
const myTeam = params.get('team') === 'B' ? 'B' : 'A';
let isIntraMode = params.get('mode') === 'intra';
const reqQuality = params.get('quality');
const initialQuality = ['high', 'medium', 'low'].includes(reqQuality) ? reqQuality : 'low';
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
const qualityBadge = document.getElementById('quality-badge');
const lobbyOverlay = document.getElementById('lobby-overlay');
const lobbyLoadPill = document.getElementById('lobby-load-pill');
const btnLobbyMic = document.getElementById('btn-lobby-mic');
const btnLobbyReady = document.getElementById('btn-lobby-ready');
const teacherDock = document.getElementById('teacher-dock');
const btnPauseToggle = document.getElementById('btn-pause-toggle');
const btnTimeout = document.getElementById('btn-timeout');
const btnUlt = document.getElementById('btn-ult');
const btnEndTimeout = document.getElementById('btn-end-timeout');
const ultBannerEl = document.getElementById('ult-banner');
const displayToastEl = document.getElementById('display-toast');
const eventCutinEl = document.getElementById('event-cutin');

document.getElementById('room-code-pill').textContent = simMode
  ? '🤖 AI 봇 실시간 시뮬레이션'
  : roomCode
  ? `방 코드: ${roomCode} (${myTeam === 'A' ? 'A반' : 'B반'} 화면)`
  : '미리보기 모드';

let battleScene = null;
let ws = null;
let mic = null;
let micEnabled = false;
let latestSnap = null;
let myReadyState = false;
let endOverlayDismissed = false;
const seenUltEvents = new Set();

function showDisplayToast(text) {
  if (!displayToastEl) return;
  displayToastEl.textContent = text;
  displayToastEl.classList.remove('hidden');
  clearTimeout(showDisplayToast._t);
  showDisplayToast._t = setTimeout(() => displayToastEl.classList.add('hidden'), 3000);
}

function showUltBanner(teamName, wiped) {
  if (!ultBannerEl) return;
  document.getElementById('ult-banner-title').textContent = `⚡ ${teamName} 궁극기 · 진영 수호!`;
  document.getElementById('ult-banner-sub').textContent = `우리 진영에 침입한 적군 ${wiped}명을 전멸시켰습니다!`;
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
  const joinUrl = intra
    ? `${location.origin}/play.html?code=${encodeURIComponent(roomCode)}`
    : `${location.origin}/play.html?code=${encodeURIComponent(roomCode)}&team=${myTeam}`;
  document.getElementById('lobby-room-code').textContent = roomCode;
  document.getElementById('lobby-join-url').textContent = joinUrl;

  const teamBadge = document.getElementById('lobby-team-badge');
  if (intra) {
    teamBadge.className = 'lobby-team-badge team-a';
    teamBadge.textContent = '한 반 대결';
  } else {
    teamBadge.className = `lobby-team-badge team-${myTeam.toLowerCase()}`;
    teamBadge.textContent = myTeam === 'A' ? '블루 성채' : '레드 성채';
  }

  document.getElementById('lcc-tag-a').textContent = myTeam === 'A' ? '우리 반' : '상대 반';
  document.getElementById('lcc-tag-b').textContent = myTeam === 'B' ? '우리 반' : '상대 반';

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
    return;
  }

  lobbyOverlay.classList.remove('hidden');
  gateOverlay.classList.add('hidden');

  if (isIntraMode) {
    const tmA = snap.teams.A;
    const tmB = snap.teams.B;
    const totalPlayers = (tmA.roster?.length || 0) + (tmB.roster?.length || 0);
    document.getElementById('lobby-team-title').textContent = `${tmA.name} vs ${tmB.name} 대기실`;
    document.getElementById('lobby-qr-label').textContent = '학생 공통 입장 QR (팀 선택 입장)';
    document.getElementById('lobby-roster-title').textContent = '양 팀 접속 학생 현황';
    document.getElementById('lobby-roster-count').textContent = `총 ${totalPlayers}명 접속`;
    document.getElementById('room-code-pill').textContent = `방 코드: ${roomCode} (한 반 대결)`;

    const renderChips = (roster, cls) =>
      roster.length
        ? roster
            .map(
              (p) =>
                `<span class="roster-chip ${cls}"><span class="roster-chip-dot"></span>${escapeHtml(p.name)}<button type="button" class="roster-kick-btn" data-pid="${escapeHtml(p.pid)}" title="내보내기">✕</button></span>`
            )
            .join('')
        : '<span style="font-size:12px;color:var(--text-muted);">입장 대기 중...</span>';

    document.getElementById('lobby-roster-list').innerHTML = `
      <div class="intra-roster-split">
        <div class="intra-roster-col team-a">
          <div class="intra-roster-head"><span>🔵 ${escapeHtml(tmA.name)}</span><span>${tmA.roster?.length || 0}명</span></div>
          <div class="intra-roster-chips">${renderChips(tmA.roster || [], 'team-a')}</div>
        </div>
        <div class="intra-roster-col team-b">
          <div class="intra-roster-head"><span>🔴 ${escapeHtml(tmB.name)}</span><span>${tmB.roster?.length || 0}명</span></div>
          <div class="intra-roster-chips">${renderChips(tmB.roster || [], 'team-b')}</div>
        </div>
      </div>
    `;

    document.querySelector('.lobby-ready-grid')?.classList.add('hidden');
    btnLobbyReady.classList.remove('is-ready');
    btnLobbyReady.textContent = '⚔️ 전투 바로 시작!';
    const hintEl = document.getElementById('lobby-ready-hint');
    hintEl.classList.remove('countdown');
    hintEl.textContent = '학생들이 블루팀/레드팀으로 입장한 뒤 전투 바로 시작 버튼을 눌러주세요. (한 반 대결에서는 담임 궁극기 비활성)';
    return;
  }

  document.querySelector('.lobby-ready-grid')?.classList.remove('hidden');

  const myTm = snap.teams[myTeam];
  const oppTeam = myTeam === 'A' ? 'B' : 'A';
  const oppTm = snap.teams[oppTeam];
  myReadyState = Boolean(myTm.ready);

  document.getElementById('lobby-team-title').textContent = `${myTm.name} 대기실`;
  document.getElementById('lobby-qr-label').textContent = `${myTm.name} 학생 전용 입장 QR`;
  document.getElementById('lobby-roster-title').textContent = `${myTm.name} 접속 학생`;
  document.getElementById('room-code-pill').textContent = `방 코드: ${roomCode} (${myTm.name})`;

  // Real-time roster for my class
  const roster = myTm.roster || [];
  document.getElementById('lobby-roster-count').textContent = `${roster.length}명 접속`;
  const rosterEl = document.getElementById('lobby-roster-list');
  if (roster.length === 0) {
    rosterEl.innerHTML =
      '<div class="lobby-roster-empty">학생들이 QR 또는 방 코드로 입장하면 닉네임이 실시간으로 표시됩니다.</div>';
  } else {
    const teamCls = myTeam === 'B' ? 'team-b' : 'team-a';
    rosterEl.innerHTML = roster
      .map(
        (p) =>
          `<span class="roster-chip ${teamCls}"><span class="roster-chip-dot"></span>${escapeHtml(p.name)}<button type="button" class="roster-kick-btn" data-pid="${escapeHtml(p.pid)}" title="내보내기">✕</button></span>`
      )
      .join('');
  }

  // Both classes' ready status
  for (const t of ['A', 'B']) {
    const lc = t.toLowerCase();
    const tm = snap.teams[t];
    document.getElementById(`lcc-name-${lc}`).textContent = tm.name;
    document.getElementById(`lcc-count-${lc}`).textContent = `${tm.players}명 접속`;
    const card = document.getElementById(`lobby-status-${lc}`);
    const badge = document.getElementById(`lcc-ready-${lc}`);
    card.classList.toggle('is-ready', Boolean(tm.ready));
    badge.textContent = tm.ready ? '✅ 준비완료' : '⏳ 대기 중';
  }

  // Homeroom teacher ready toggle button
  btnLobbyReady.classList.toggle('is-ready', myReadyState);
  btnLobbyReady.textContent = myReadyState
    ? `✅ ${myTm.name} 준비완료됨 (클릭 시 취소)`
    : `✅ ${myTm.name} 준비완료`;

  const hintEl = document.getElementById('lobby-ready-hint');
  const countdown = snap.autoStartRemaining || 0;
  hintEl.classList.toggle('countdown', countdown > 0);
  if (countdown > 0) {
    hintEl.textContent = `⚔️ 양 반 모두 준비완료! ${countdown}초 뒤 자동으로 전투가 시작됩니다!`;
  } else if (myTm.ready && oppTm.ready) {
    hintEl.textContent = '⚔️ 양 반 모두 준비완료! 곧 전투가 시작됩니다...';
  } else if (myTm.ready) {
    hintEl.textContent = `⏳ ${oppTm.name} 담임 선생님의 준비완료를 기다리는 중입니다...`;
  } else {
    hintEl.textContent = '학생 입장이 완료되면 담임 선생님이 준비완료 버튼을 눌러주세요.';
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
    document.getElementById(`lv-${lc}`).textContent = `군단 Lv${tm.armyLevel ?? 0}`;
    document.getElementById(`players-${lc}`).textContent = `${tm.players}명 참전`;
    const pct = Math.max(0, Math.min(100, (tm.baseHp / Math.max(1, tm.baseMaxHp)) * 100));
    document.getElementById(`hp-fill-${lc}`).style.width = `${pct}%`;
    document.getElementById(`hp-text-${lc}`).textContent = `${tm.baseHp} / ${tm.baseMaxHp}`;

    // Team Buffs (Dragon/Baron) & Underdog Bounty chips
    const stripEl = document.getElementById(`status-strip-${lc}`);
    if (stripEl) {
      const chips = [];
      if (tm.buffType && tm.buffRemaining > 0) {
        if (tm.buffType === 'baron') {
          chips.push(`<span class="status-chip buff-baron">👑 바론 버프 공1.6x · ${tm.buffRemaining}s</span>`);
        } else {
          chips.push(`<span class="status-chip buff-dragon">🔥 드래곤 광폭화 공1.45x · ${tm.buffRemaining}s</span>`);
        }
      }
      if (tm.underdog && snap.status === 'playing') {
        chips.push(`<span class="status-chip bounty">🔥 역전 현상금 EXP·G +35%</span>`);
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
          ? '👑 바론 내셔 쟁탈전'
          : '🐉 화염 드래곤 쟁탈전';
        document.getElementById('obj-live-timer').textContent = formatClock(obj.remaining);
        document.getElementById('obj-score-a').textContent = obj.scoreA;
        document.getElementById('obj-score-b').textContent = obj.scoreB;
        const tot = obj.scoreA + obj.scoreB;
        const pctA = tot > 0 ? Math.max(8, Math.min(92, (obj.scoreA / tot) * 100)) : 50;
        document.getElementById('obj-bar-a').style.width = `${pctA}%`;
        document.getElementById('obj-bar-b').style.width = `${100 - pctA}%`;
        document.getElementById('obj-live-sub').textContent = isBaron
          ? '정답 점수 (하1 · 중2 · 상3) · 승리 시 45초 공1.6배 + 정예 기사 2기!'
          : '정답 점수 (하1 · 중2 · 상3) · 승리 시 40초 광폭화 + 거대 정예 기사!';
      } else if (obj.nextSpawnIn > 0 && snap.stageRemaining > 90) {
        objLiveCard.classList.add('hidden');
        objNextPill.classList.remove('hidden');
        const nextIsBaron = (obj.round + 1) % 2 === 0;
        document.getElementById('obj-next-icon').textContent = nextIsBaron ? '👑' : '🐉';
        document.getElementById('obj-next-text').textContent = nextIsBaron
          ? `바론 내셔 출현까지 ${formatClock(obj.nextSpawnIn)}`
          : `화염 드래곤 출현까지 ${formatClock(obj.nextSpawnIn)}`;
      } else {
        objHud.classList.add('hidden');
      }
    }
  }

  // Center Timer & Phase
  const statusLabel =
    snap.status === 'lobby'
      ? '전투 대기 중'
      : snap.status === 'paused'
      ? '⏸️ 일시정지'
      : snap.status === 'ended'
      ? '🏁 경기 종료'
      : snap.stageLabel;
  document.getElementById('phase-label').textContent = statusLabel;
  document.getElementById('timer-clock').textContent = formatClock(snap.stageRemaining);

  // Bottom: My Team Noise
  const myTm = snap.teams[myTeam];
  const thresh = snap.cfg?.noiseThreshold ?? 45;
  document.getElementById('noise-thresh-mark').style.left = `${thresh}%`;
  if (myTm.noiseActive) {
    document.getElementById('noise-fill').style.width = `${myTm.noiseLevel}%`;
    document.getElementById('noise-val').textContent = `${myTm.noiseLevel}`;
    const quiet = myTm.noiseLevel <= thresh;
    document.getElementById('noise-sub').textContent = quiet
      ? `정숙 충전 ${Math.round(myTm.noiseQuietProgress * 100)}% · 누적 ${myTm.noiseBonuses}회`
      : `기준(${thresh}) 초과 · 조용히 하면 지원군!`;
  } else {
    document.getElementById('noise-fill').style.width = '0%';
    document.getElementById('noise-val').textContent = 'OFF';
    document.getElementById('noise-sub').textContent = '마이크 미사용';
  }

  // Bottom: Team EXP & Auto-upgrade
  const teamExp = myTm.exp ?? 0;
  if (snap.mode === 'intra') {
    const expA = snap.teams.A.exp ?? 0;
    const expB = snap.teams.B.exp ?? 0;
    document.getElementById('gold-val').textContent = `${expA} / ${expB} EXP`;
    document.getElementById('upgrade-target').textContent = `${snap.teams.A.name} vs ${snap.teams.B.name} 경험치`;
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
      document.getElementById('upgrade-target').textContent = '모든 업그레이드 완료!';
      document.getElementById('upg-fill').style.width = '100%';
    }
  }

  // Bottom: Herald Logs (latest 1 headline in compact command bar)
  const logEl = document.getElementById('herald-logs');
  const recent = (snap.logs || []).slice(-1);
  logEl.innerHTML = recent.map((l) => `<div class="herald-item">${escapeHtml(l.text)}</div>`).join('');

  // Lobby Waiting Room Overlay
  updateLobbyUI(snap);

  // Homeroom Teacher Action Dock (Timeout & Crisis Ultimate)
  if (teacherDock && roomCode && !demoMode) {
    const showDock = snap.status === 'playing' || snap.status === 'paused';
    teacherDock.classList.toggle('hidden', !showDock);
    if (showDock) {
      const tLeft = myTm.timeoutsLeft ?? 0;
      const uLeft = myTm.ultCharges ?? 0;
      const enemiesIn = myTm.enemiesInTerritory ?? 0;

      if (btnPauseToggle) {
        btnPauseToggle.textContent = snap.status === 'paused' ? '▶️ 전투 재개' : '⏸️ 일시정지';
      }

      btnTimeout.disabled = snap.status !== 'playing' || tLeft <= 0;
      btnTimeout.innerHTML = `⏱️ 1분 타임아웃 <span class="dock-badge">${tLeft}/2</span>`;

      if (snap.mode === 'intra') {
        btnUlt.classList.add('hidden');
      } else {
        btnUlt.classList.remove('hidden');
        btnUlt.disabled = snap.status !== 'playing' || uLeft <= 0;
        btnUlt.classList.toggle('alert', snap.status === 'playing' && uLeft > 0 && enemiesIn > 0);
        if (uLeft <= 0) {
          btnUlt.innerHTML = `⚡ 궁극기 사용 완료 <span class="dock-badge">0/1</span>`;
        } else if (enemiesIn > 0) {
          btnUlt.innerHTML = `⚡ 궁극기 발동! (침입 ${enemiesIn}명 전멸) <span class="dock-badge">${uLeft}/1</span>`;
        } else {
          btnUlt.innerHTML = `⚡ 궁극기 · 진영 수호 <span class="dock-badge">${uLeft}/1</span>`;
        }
      }
    }
  }

  // Trigger dramatic banners on ult_purge, objective, & 5-streak hero summon
  for (const ev of snap.events || []) {
    if (seenUltEvents.has(ev.id)) continue;
    if (ev.type === 'ult_purge') {
      seenUltEvents.add(ev.id);
      const casterName = snap.teams[ev.team]?.name || ev.team;
      showUltBanner(casterName, ev.wiped || 0);
    } else if (ev.type === 'obj_start') {
      seenUltEvents.add(ev.id);
      const isBaron = ev.objType === 'baron';
      showEventCutin({
        icon: isBaron ? '👑' : '🐉',
        eyebrow: isBaron ? 'BARON NASHOR APPEARED' : 'INFERNAL DRAGON APPEARED',
        title: `${ev.label} 출현! 60초 쟁탈전 시작!`,
        sub: isBaron
          ? '더 많은 점수를 얻은 반에게 공 1.6배 + 거대 정예 기사 2기!'
          : '더 많은 점수를 얻은 반에게 광폭화(공 1.45배) + 거대 정예 기사!',
        theme: isBaron ? 'baron' : 'dragon',
        duration: 4200,
      });
    } else if (ev.type === 'obj_win') {
      seenUltEvents.add(ev.id);
      const isBaron = ev.objType === 'baron';
      const wName = snap.teams[ev.team]?.name || ev.team;
      showEventCutin({
        icon: isBaron ? '👑' : '🔥',
        eyebrow: isBaron ? 'BARON SLAIN' : 'DRAGON SLAIN',
        title: `${wName}, ${ev.label} 처치! (${ev.scoreA} : ${ev.scoreB})`,
        sub: isBaron
          ? '45초 바론 버프(공1.6x · 이속1.25x) + 거대 정예 기사 2기 출격!'
          : '40초 드래곤 광폭화(공1.45x) + 거대 정예 기사 출격!',
        theme: isBaron ? 'baron' : 'dragon',
        duration: 4400,
      });
    } else if (ev.type === 'hero_summon') {
      seenUltEvents.add(ev.id);
      const tName = snap.teams[ev.team]?.name || ev.team;
      showEventCutin({
        icon: '✨',
        eyebrow: `${ev.streak} STREAK LEGENDARY SUMMON`,
        title: `${tName} [${ev.name}] 황금 정예 기사 소환!`,
        sub: `${ev.streak}연속 정답 달성! ${LANE_LABELS[ev.lane] || '중앙'} 공격로로 거대 기사 출격!`,
        theme: 'gold',
        duration: 3200,
      });
    }
  }

  // Plan Timeout Overlay
  const planOverlay = document.getElementById('plan-overlay');
  if (snap.status === 'plan') {
    planOverlay.classList.remove('hidden');
    document.getElementById('plan-countdown').textContent = formatClock(snap.stageRemaining);
    const callerName = snap.planCallerTeam ? snap.teams[snap.planCallerTeam]?.name : null;
    document.getElementById('plan-caller-note').textContent = callerName
      ? `${callerName} 담임 선생님 요청 · 1분 작전타임`
      : '작전타임 진행 중';
    if (btnEndTimeout) {
      btnEndTimeout.classList.toggle('hidden', Boolean(snap.planCallerTeam && snap.planCallerTeam !== myTeam));
    }
    document.getElementById('plan-team-title').textContent = `${myTm.name} 전략 현황`;
    document.getElementById('plan-base-info').textContent =
      `군단 Lv${myTm.armyLevel ?? 0} (전 병력 공·방 +${(myTm.armyLevel ?? 0) * 12}%) · 성채 ${myTm.baseHp}/${myTm.baseMaxHp} · 정답 ${myTm.totalSolved}문제`;
    document.getElementById('plan-upgrade-info').textContent = myTm.nextUpgrade
      ? `다음 전체 강화: ${myTm.nextUpgrade.label} (${teamExp} / ${myTm.nextUpgrade.cost} EXP)`
      : '최대 강화 달성!';

    const slots = myTeam === 'A' ? [0, 1] : [3, 2];
    document.getElementById('plan-lanes-list').innerHTML = LANE_IDS.map((id) => {
      const l = snap.lanes[id];
      const twTxt = slots
        .map((s) => {
          const tw = l.towers[s];
          return tw.level > 0 ? `${tw.level}차 (${Math.round((tw.hp / tw.maxHp) * 100)}%)` : '파괴됨';
        })
        .join(' / ');
      const pct = Math.round((myTeam === 'A' ? l.frontFrac : 1 - l.frontFrac) * 100);
      return `<div><strong>${LANE_LABELS[id]}</strong> · 전선 ${pct}% · 포탑: ${twTxt}</div>`;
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
      r.winner === 'draw' ? '🤝 무승부!' : `🏆 ${snap.teams[r.winner].name} 승리!`;
    document.getElementById('end-reason').textContent = `승리 사유: ${r.winReason} · 경기 시간 ${formatClock(r.durationSec)}`;

    for (const t of ['A', 'B']) {
      const lc = t.toLowerCase();
      document.getElementById(`end-name-${lc}`).textContent = snap.teams[t].name;
      const ratio = t === 'A' ? r.ratioA : r.ratioB;
      const terr = t === 'A' ? r.territoryA : r.territoryB;
      const solved = t === 'A' ? r.solvedA : r.solvedB;
      document.getElementById(`end-stat-${lc}`).textContent = `성채 ${ratio}% · 점령 ${terr}% · 정답 ${solved}문제`;
      const mvps = r.mvp?.[t] || [];
      document.getElementById(`end-mvp-${lc}`).innerHTML = mvps.length
        ? mvps.map((m) => `<li><strong>${m.name}</strong> — ${m.solved}문제 · 병력 ${m.soldiers} · ${m.gold}G</li>`).join('')
        : '<li>참여 기록 없음</li>';
    }
  } else {
    endOverlayDismissed = false;
  seenUltEvents.clear();
    endOverlay.classList.add('hidden');
  }
}

let wsReconnectTimer = null;
function connectWebSocket() {
  if (!roomCode) return;
  if (wsReconnectTimer) {
    clearTimeout(wsReconnectTimer);
    wsReconnectTimer = null;
  }
  if (ws) {
    ws._intentionalClose = true;
    try { ws.close(); } catch { /* ignore */ }
  }
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = `${proto}//${location.host}/ws?code=${encodeURIComponent(roomCode)}&role=display&team=${myTeam}`;
  const curWs = new WebSocket(url);
  ws = curWs;

  curWs.addEventListener('message', (ev) => {
    if (ws !== curWs) return;
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'snapshot') {
        updateHUD(msg.data);
        battleScene?.applySnapshot(msg.data);
      } else if (msg.type === 'action_denied') {
        if (msg.action === 'ultimate' && msg.reason === 'no_enemy_in_territory') {
          showDisplayToast('우리 진영에 침입한 적군이 아직 없습니다! 위기 상황에서 사용해 주세요.');
        } else if (msg.action === 'timeout' && msg.reason === 'no_timeouts') {
          showDisplayToast('1분 타임아웃 2회를 모두 사용했습니다.');
        }
      }
    } catch {
      // ignore
    }
  });

  curWs.addEventListener('close', () => {
    if (curWs._intentionalClose || ws !== curWs) return;
    wsReconnectTimer = setTimeout(connectWebSocket, 1500);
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
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'noise', level }));
        }
      });
      await mic.start();
    } catch (err) {
      alert(`마이크 연결 실패: ${err.message}\n마이크 없이 입장합니다.`);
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
    btnLobbyMic.textContent = '🎤 정숙 마이크: OFF';
    return;
  }
  try {
    mic = new MicMonitor((level) => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'noise', level }));
      }
    });
    await mic.start();
    micEnabled = true;
    btnLobbyMic.classList.add('active');
    btnLobbyMic.textContent = '🎤 정숙 마이크: ON';
  } catch (err) {
    alert(`마이크 연결 실패: ${err.message}`);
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

document.getElementById('btn-end-restart')?.addEventListener('click', () => {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  endOverlayDismissed = false;
  seenUltEvents.clear();
  ws.send(JSON.stringify({ type: 'restart_match' }));
});

document.getElementById('btn-end-close')?.addEventListener('click', () => {
  endOverlayDismissed = true;
  document.getElementById('end-overlay')?.classList.add('hidden');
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
  const label = isFs ? '⛶ 창모드' : '⛶ 전체화면';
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

function startLocalSim() {
  if (simTimer) clearInterval(simTimer);
  const perTeam = Number(document.getElementById('sim-count')?.value || 10);
  const ratioVal = Number(document.getElementById('sim-matchup')?.value || 1.0);
  const skillA = ratioVal >= 1 ? ratioVal : 1.0;
  const skillB = ratioVal < 1 ? 1 / ratioVal : 1.0;

  simGame = new Game({ teamNames: { A: '5반(AI)', B: '6반(AI)' }, timeScale: simSpeed });
  simGame.start();
  simBots = [];
  for (const team of ['A', 'B']) {
    const sk = team === 'A' ? skillA : skillB;
    for (let i = 0; i < perTeam; i++) {
      const pid = `sim_${team}_${i}`;
      simGame.joinPlayer(pid, team, `${team === 'A' ? '5반' : '6반'}봇${i + 1}`);
      const r = i / perTeam;
      const tier = r < 0.4 ? 'easy' : r < 0.8 ? 'mid' : 'hard';
      simGame.setPlayerTier(pid, tier);
      const baseSec = tier === 'easy' ? 18 : tier === 'mid' ? 30 : 52;
      const acc = Math.min(0.95, (tier === 'easy' ? 0.86 : tier === 'mid' ? 0.76 : 0.66) * (0.7 + 0.3 * sk));
      simBots.push({ pid, team, baseSec: baseSec / sk, acc, nextAt: Math.random() * 10 + 2 });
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
              const lane = LANE_IDS[Math.floor(Math.random() * 3)];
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
      if (stEl) stEl.textContent = `정답 ${sA} vs ${sB} (차 ${Math.abs(sA - sB)}) · 평균강화 Lv${avgLv('A')}/Lv${avgLv('B')}`;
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
      if (lobbyLoadPill) lobbyLoadPill.textContent = `3D 전장 로딩 ${pct}%`;
    });

    loadWrap.style.display = 'none';
    gateSubtitle.textContent = '전장 준비가 완료되었습니다. 입장 방식을 선택하세요.';
    gateActions.classList.remove('hidden');
    if (lobbyLoadPill) {
      lobbyLoadPill.textContent = '✅ 3D 전장 준비됨';
      lobbyLoadPill.classList.add('loaded');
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

    if (qualityBadge) {
      qualityBadge.style.pointerEvents = 'auto';
      qualityBadge.style.cursor = 'pointer';
      qualityBadge.title = '클릭하여 화질/프레임 모드 전환 (HIGH / MEDIUM / LOW)';
      qualityBadge.addEventListener('click', () => {
        const next = battleScene.quality === 'high' ? 'medium' : battleScene.quality === 'medium' ? 'low' : 'high';
        battleScene.manualQuality = true;
        battleScene.setQuality(next);
      });
    }

    setInterval(() => {
      const fps = Math.round(1000 / Math.max(1, battleScene.avgFrameMs));
      qualityBadge.textContent = `${battleScene.quality.toUpperCase()} · ${fps} FPS (${battleScene.avgFrameMs.toFixed(1)}ms)`;
    }, 800);
  } catch (err) {
    console.error(err);
    loadWrap.style.display = 'none';
    webglErrorEl.classList.remove('hidden');
    webglErrorEl.textContent =
      err.message === 'WEBGL2_UNSUPPORTED'
        ? '이 브라우저/기기에서 WebGL2를 사용할 수 없습니다. Chrome/Edge 최신 버전에서 하드웨어 가속을 켜고 다시 시도해주세요.'
        : `3D 전장 로딩 오류: ${err.message}`;
  }
})();
