// Display Screen Controller: WebSocket sync, MicMonitor, 3D BattleScene, HUD updates, & debug hook
import { BattleScene } from './engine/BattleScene.js';
import { MicMonitor } from './mic.js';
import { LANE_IDS, LANE_LABELS } from '../../shared/map.js';

const params = new URLSearchParams(location.search);
const roomCode = params.get('code') || '';
const myTeam = params.get('team') === 'B' ? 'B' : 'A';
const reqQuality = params.get('quality');
const initialQuality = ['high', 'medium', 'low'].includes(reqQuality) ? reqQuality : 'high';
const demoMode = params.get('demo') === '1';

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

document.getElementById('room-code-pill').textContent = roomCode
  ? `방 코드: ${roomCode} (${myTeam === 'A' ? '5반' : '6반'} 화면)`
  : '미리보기 모드';

let battleScene = null;
let ws = null;
let mic = null;
let latestSnap = null;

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
    document.getElementById(`lv-${lc}`).textContent = `기지 Lv${tm.baseLevel}`;
    document.getElementById(`players-${lc}`).textContent = `${tm.players}명 참전`;
    const pct = Math.max(0, Math.min(100, (tm.baseHp / Math.max(1, tm.baseMaxHp)) * 100));
    document.getElementById(`hp-fill-${lc}`).style.width = `${pct}%`;
    document.getElementById(`hp-text-${lc}`).textContent = `${tm.baseHp} / ${tm.baseMaxHp}`;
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

  // Bottom: Gold & Auto-upgrade
  document.getElementById('gold-val').textContent = `${myTm.gold.toFixed(1)} G`;
  if (myTm.nextUpgrade) {
    const u = myTm.nextUpgrade;
    const pct = Math.min(100, (myTm.gold / Math.max(1, u.cost)) * 100);
    document.getElementById('upgrade-target').textContent = `${u.label} (${myTm.gold.toFixed(1)}/${u.cost}G)`;
    document.getElementById('upg-fill').style.width = `${pct}%`;
  } else {
    document.getElementById('upgrade-target').textContent = '모든 업그레이드 완료!';
    document.getElementById('upg-fill').style.width = '100%';
  }

  // Bottom: Herald Logs (latest 1 headline in compact command bar)
  const logEl = document.getElementById('herald-logs');
  const recent = (snap.logs || []).slice(-1);
  logEl.innerHTML = recent.map((l) => `<div class="herald-item">${l.text}</div>`).join('');

  // Plan Timeout Overlay
  const planOverlay = document.getElementById('plan-overlay');
  if (snap.status === 'plan') {
    planOverlay.classList.remove('hidden');
    document.getElementById('plan-countdown').textContent = formatClock(snap.stageRemaining);
    document.getElementById('plan-team-title').textContent = `${myTm.name} 전략 현황`;
    document.getElementById('plan-base-info').textContent =
      `성채: Lv${myTm.baseLevel} (체력 ${myTm.baseHp}/${myTm.baseMaxHp}) · 누적 정답 ${myTm.totalSolved}문제`;
    document.getElementById('plan-upgrade-info').textContent = myTm.nextUpgrade
      ? `다음 자동 업그레이드: ${myTm.nextUpgrade.label} (${myTm.gold.toFixed(1)} / ${myTm.nextUpgrade.cost} G)`
      : '모든 자동 업그레이드 완료!';

    const slots = myTeam === 'A' ? [0, 1] : [3, 2];
    document.getElementById('plan-lanes-list').innerHTML = LANE_IDS.map((id) => {
      const l = snap.lanes[id];
      const twTxt = slots
        .map((s) => {
          const tw = l.towers[s];
          return tw.level > 0 ? `Lv${tw.level} (${Math.round((tw.hp / tw.maxHp) * 100)}%)` : tw.destroyed ? '파괴됨' : '빈 슬롯';
        })
        .join(' / ');
      const pct = Math.round((myTeam === 'A' ? l.frontFrac : 1 - l.frontFrac) * 100);
      return `<div><strong>${LANE_LABELS[id]}</strong> · 전선 ${pct}% · 거점: ${twTxt}</div>`;
    }).join('');
  } else {
    planOverlay.classList.add('hidden');
  }

  // End Overlay
  const endOverlay = document.getElementById('end-overlay');
  if (snap.status === 'ended' && snap.result) {
    endOverlay.classList.remove('hidden');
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
    endOverlay.classList.add('hidden');
  }
}

function connectWebSocket() {
  if (!roomCode) return;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = `${proto}//${location.host}/ws?code=${encodeURIComponent(roomCode)}&role=display&team=${myTeam}`;
  ws = new WebSocket(url);

  ws.addEventListener('message', (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'snapshot') {
        updateHUD(msg.data);
        battleScene?.applySnapshot(msg.data);
      }
    } catch {
      // ignore
    }
  });

  ws.addEventListener('close', () => {
    setTimeout(connectWebSocket, 2000);
  });
}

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

document.getElementById('btn-enter-mic').addEventListener('click', () => enterBattle(true));
document.getElementById('btn-enter-nomic').addEventListener('click', () => enterBattle(false));

window.addEventListener('resize', () => battleScene?.resize());

// Initialize 3D engine immediately while gate screen is displayed
(async () => {
  try {
    battleScene = new BattleScene(canvas, worldOverlay, {
      quality: initialQuality,
      manualQuality: Boolean(reqQuality),
    });

    await battleScene.init((pct, label) => {
      loadBar.style.width = `${pct}%`;
      loadText.textContent = `${pct}% · ${label}`;
    });

    loadWrap.style.display = 'none';
    gateSubtitle.textContent = '전장 준비가 완료되었습니다. 입장 방식을 선택하세요.';
    gateActions.classList.remove('hidden');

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
