// Teacher Control Dashboard Logic
import { CURRICULUM, MATH_TOPICS, DEFAULT_TOPIC_IDS } from '../../shared/problems.js';

const STORAGE_KEY = 'mathwar_teacher_room';

let room = null; // { code, key, mode, teamA, teamB }
let ws = null;
let selectedMode = 'vs'; // 'vs' | 'intra'

const inTeamA = document.getElementById('in-team-a');
const inTeamB = document.getElementById('in-team-b');
for (const btn of document.querySelectorAll('.mode-btn')) {
  btn.addEventListener('click', () => {
    selectedMode = btn.dataset.mode === 'intra' ? 'intra' : 'vs';
    document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b === btn));
    if (selectedMode === 'intra') {
      if (inTeamA.value.trim() === '5반') inTeamA.value = '블루팀';
      if (inTeamB.value.trim() === '6반') inTeamB.value = '레드팀';
    } else {
      if (inTeamA.value.trim() === '블루팀') inTeamA.value = '5반';
      if (inTeamB.value.trim() === '레드팀') inTeamB.value = '6반';
    }
  });
}

const setupPanel = document.getElementById('setup-panel');
const dash = document.getElementById('dash');
const connStatus = document.getElementById('conn-status');
const setupMsg = document.getElementById('setup-msg');
const btnResumeSaved = document.getElementById('btn-resume-saved');
const topicTree = document.getElementById('topic-tree');
const topicCountEl = document.getElementById('topic-selected-count');
const btnToggleTopics = document.getElementById('btn-toggle-topics');
const activeTopicsBar = document.getElementById('active-topics-bar');

const TOPIC_LABEL_MAP = Object.fromEntries(MATH_TOPICS.map((t) => [t.id, t.label]));
const DEFAULT_SET = new Set(DEFAULT_TOPIC_IDS);

// Render 3-level collapsible folder tree: Grade -> Semester -> Unit
if (topicTree) {
  topicTree.innerHTML = CURRICULUM.map((g) => {
    const isExpanded = g.grade === 6; // Default expand 6th grade
    const semHtml = g.semesters
      .map((s) => {
        const semKey = `g${g.grade}s${s.semester}`;
        const unitsHtml = s.units
          .map((u) => {
            const isChecked = DEFAULT_SET.has(u.id);
            return `
              <label class="tree-row unit-row ${isChecked ? 'checked' : ''}" data-unit="${u.id}">
                <input type="checkbox" class="tree-cb cb-unit" data-grade="${g.grade}" data-sem="${semKey}" value="${u.id}" ${isChecked ? 'checked' : ''} />
                <span class="tree-label">${u.label}</span>
              </label>
            `;
          })
          .join('');
        return `
          <div class="tree-sem" data-sem="${semKey}">
            <div class="tree-row sem-row">
              <button type="button" class="tree-expander" data-target="sem-body-${semKey}" aria-label="펼치기/접기">${isExpanded ? '▾' : '▸'}</button>
              <input type="checkbox" class="tree-cb cb-sem" data-grade="${g.grade}" data-sem="${semKey}" />
              <span class="tree-label" data-toggle-cb="cb-sem">📂 ${g.grade}학년 ${s.label}</span>
              <span class="tree-cnt" id="cnt-${semKey}"></span>
            </div>
            <div id="sem-body-${semKey}" class="tree-children ${isExpanded ? '' : 'collapsed'}">
              ${unitsHtml}
            </div>
          </div>
        `;
      })
      .join('');
    return `
      <div class="tree-grade" data-grade="${g.grade}">
        <div class="tree-row grade-row">
          <button type="button" class="tree-expander" data-target="grade-body-${g.grade}" aria-label="펼치기/접기">${isExpanded ? '▾' : '▸'}</button>
          <input type="checkbox" class="tree-cb cb-grade" data-grade="${g.grade}" />
          <span class="tree-label" data-toggle-cb="cb-grade">📁 ${g.label}</span>
          <span class="tree-cnt" id="cnt-g${g.grade}"></span>
        </div>
        <div id="grade-body-${g.grade}" class="tree-children ${isExpanded ? '' : 'collapsed'}">
          ${semHtml}
        </div>
      </div>
    `;
  }).join('');

  const syncTreeStates = () => {
    const allUnits = [...topicTree.querySelectorAll('.cb-unit')];
    let totalChecked = 0;

    for (const ucb of allUnits) {
      if (ucb.checked) totalChecked++;
      ucb.closest('.unit-row')?.classList.toggle('checked', ucb.checked);
    }

    // Sync semester checkboxes (tri-state)
    for (const scb of topicTree.querySelectorAll('.cb-sem')) {
      const semKey = scb.dataset.sem;
      const kids = [...topicTree.querySelectorAll(`.cb-unit[data-sem="${semKey}"]`)];
      const checkedKids = kids.filter((k) => k.checked).length;
      scb.checked = checkedKids === kids.length && kids.length > 0;
      scb.indeterminate = checkedKids > 0 && checkedKids < kids.length;
      const cntEl = document.getElementById(`cnt-${semKey}`);
      if (cntEl) cntEl.textContent = `${checkedKids}/${kids.length}`;
    }

    // Sync grade checkboxes (tri-state)
    for (const gcb of topicTree.querySelectorAll('.cb-grade')) {
      const gr = gcb.dataset.grade;
      const kids = [...topicTree.querySelectorAll(`.cb-unit[data-grade="${gr}"]`)];
      const checkedKids = kids.filter((k) => k.checked).length;
      gcb.checked = checkedKids === kids.length && kids.length > 0;
      gcb.indeterminate = checkedKids > 0 && checkedKids < kids.length;
      const cntEl = document.getElementById(`cnt-g${gr}`);
      if (cntEl) cntEl.textContent = `${checkedKids}/${kids.length}`;
    }

    if (topicCountEl) topicCountEl.textContent = `${totalChecked}개 단원 선택`;
    if (btnToggleTopics) {
      btnToggleTopics.textContent = totalChecked === allUnits.length ? '전체 해제' : '전체 선택';
    }
  };

  topicTree.addEventListener('click', (e) => {
    const exp = e.target.closest('.tree-expander');
    if (exp) {
      const targetEl = document.getElementById(exp.dataset.target);
      if (targetEl) {
        const collapsed = targetEl.classList.toggle('collapsed');
        exp.textContent = collapsed ? '▸' : '▾';
      }
      return;
    }
    const lbl = e.target.closest('.tree-label[data-toggle-cb]');
    if (lbl) {
      const row = lbl.closest('.tree-row');
      const cb = row?.querySelector(`.${lbl.dataset.toggleCb}`);
      if (cb) {
        cb.checked = !cb.checked;
        cb.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
  });

  topicTree.addEventListener('change', (e) => {
    const t = e.target;
    if (t.classList.contains('cb-grade')) {
      const gr = t.dataset.grade;
      for (const u of topicTree.querySelectorAll(`.cb-unit[data-grade="${gr}"]`)) {
        u.checked = t.checked;
      }
    } else if (t.classList.contains('cb-sem')) {
      const semKey = t.dataset.sem;
      for (const u of topicTree.querySelectorAll(`.cb-unit[data-sem="${semKey}"]`)) {
        u.checked = t.checked;
      }
    }
    syncTreeStates();
  });

  if (btnToggleTopics) {
    btnToggleTopics.addEventListener('click', () => {
      const allUnits = [...topicTree.querySelectorAll('.cb-unit')];
      const allChecked = allUnits.every((cb) => cb.checked);
      for (const cb of allUnits) cb.checked = !allChecked;
      syncTreeStates();
    });
  }

  syncTreeStates();
}

function getSelectedTopics() {
  if (!topicTree) return [...DEFAULT_TOPIC_IDS];
  return [...topicTree.querySelectorAll('.cb-unit:checked')].map((cb) => cb.value);
}

function renderActiveTopics(topics) {
  if (!activeTopicsBar || !Array.isArray(topics)) return;
  const shown = topics.slice(0, 8);
  const more = topics.length > 8 ? `<span class="active-topic-chip">외 ${topics.length - 8}개 단원</span>` : '';
  activeTopicsBar.innerHTML =
    '<span style="font-size:11.5px;color:var(--text-muted);align-self:center;margin-right:2px;">출제 단원:</span>' +
    shown.map((id) => `<span class="active-topic-chip">${TOPIC_LABEL_MAP[id] || id}</span>`).join('') +
    more;
}

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function loadSavedRoom() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const saved = loadSavedRoom();
if (saved && saved.code && saved.key) {
  btnResumeSaved.classList.remove('hidden');
  btnResumeSaved.textContent = `이전 방 이어서 열기 (${saved.code})`;
  btnResumeSaved.addEventListener('click', () => openRoom(saved));
}

document.getElementById('btn-create').addEventListener('click', async () => {
  const defaultA = selectedMode === 'intra' ? '블루팀' : '5반';
  const defaultB = selectedMode === 'intra' ? '레드팀' : '6반';
  const teamA = document.getElementById('in-team-a').value.trim() || defaultA;
  const teamB = document.getElementById('in-team-b').value.trim() || defaultB;
  const topics = getSelectedTopics();
  if (topics.length === 0) {
    setupMsg.textContent = '최소 1개 이상의 문제 출제 영역을 선택하세요.';
    return;
  }
  setupMsg.textContent = '방을 생성하는 중...';
  try {
    const res = await fetch('/api/create', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mode: selectedMode, teamA, teamB, topics }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    openRoom(data);
  } catch (err) {
    setupMsg.textContent = `방 생성 실패: ${err.message}`;
  }
});

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

document.getElementById('btn-new-room').addEventListener('click', () => {
  room = null;
  if (ws) {
    ws._intentionalClose = true;
    ws.close();
    ws = null;
  }
  dash.classList.add('hidden');
  setupPanel.classList.remove('hidden');
});

function openRoom(data) {
  room = data;
  setupPanel.classList.add('hidden');
  dash.classList.remove('hidden');

  document.getElementById('room-code').textContent = room.code;
  const origin = location.origin;
  const isIntra = room.mode === 'intra';
  const urlIntra = `${origin}/display.html?code=${room.code}&mode=intra`;
  const urlA = `${origin}/display.html?code=${room.code}&team=A`;
  const urlB = `${origin}/display.html?code=${room.code}&team=B`;
  const urlPlayA = `${origin}/play.html?code=${room.code}&team=A`;
  const urlPlayB = `${origin}/play.html?code=${room.code}&team=B`;
  const nameA = room.teamA || (isIntra ? '블루팀' : 'A반');
  const nameB = room.teamB || (isIntra ? '레드팀' : 'B반');

  document.getElementById('row-display-intra')?.classList.toggle('hidden', !isIntra);
  document.getElementById('row-display-a')?.classList.toggle('hidden', isIntra);
  document.getElementById('row-display-b')?.classList.toggle('hidden', isIntra);

  document.getElementById('link-display-intra').textContent = urlIntra;
  document.getElementById('open-display-intra').href = urlIntra;
  document.getElementById('label-display-a').textContent = `${nameA} 교사 접속 링크`;
  document.getElementById('label-display-b').textContent = `${nameB} 교사 접속 링크`;
  document.getElementById('label-play-a').textContent = `${nameA} 학생 입장 링크`;
  document.getElementById('label-play-b').textContent = `${nameB} 학생 입장 링크`;
  document.getElementById('link-display-a').textContent = urlA;
  document.getElementById('link-display-b').textContent = urlB;
  document.getElementById('link-play-a').textContent = urlPlayA;
  document.getElementById('link-play-b').textContent = urlPlayB;
  document.getElementById('open-display-a').href = urlA;
  document.getElementById('open-display-b').href = urlB;
  document.getElementById('open-play-a').href = urlPlayA;
  document.getElementById('open-play-b').href = urlPlayB;
  if (room.topics) renderActiveTopics(room.topics);

  connectWs();
}

function connectWs() {
  if (!room) return;
  if (ws) {
    ws._intentionalClose = true;
    ws.close();
  }
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const curWs = new WebSocket(`${proto}//${location.host}/ws?code=${room.code}&role=teacher&key=${encodeURIComponent(room.key)}`);
  ws = curWs;

  curWs.addEventListener('open', () => {
    if (ws !== curWs) return;
    connStatus.textContent = `🟢 연결됨 (${room.code})`;
  });
  curWs.addEventListener('close', () => {
    if (curWs._intentionalClose || ws !== curWs) return;
    connStatus.textContent = '🔴 연결 끊김 (재연결 중...)';
    setTimeout(() => {
      if (room && ws === curWs) connectWs();
    }, 2000);
  });
  curWs.addEventListener('message', (ev) => {
    if (ws !== curWs) return;
    const msg = JSON.parse(ev.data);
    if (msg.type === 'snapshot') renderSnap(msg.data);
  });
}

function sendCtl(cmd, cfg) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ type: 'ctl', cmd, cfg }));
}

document.getElementById('ctl-start').addEventListener('click', () => sendCtl('start'));
document.getElementById('ctl-pause').addEventListener('click', () => sendCtl('pause'));
document.getElementById('ctl-resume').addEventListener('click', () => sendCtl('resume'));
document.getElementById('ctl-end').addEventListener('click', () => {
  if (confirm('정말 경기를 종료하시겠습니까?')) sendCtl('end');
});

// Sliders
const slNoise = document.getElementById('sl-noise');
const slSpeed = document.getElementById('sl-speed');
const slHp = document.getElementById('sl-hp');

slNoise.addEventListener('input', () => {
  document.getElementById('val-noise').textContent = slNoise.value;
});
slNoise.addEventListener('change', () => sendCtl('cfg', { noiseThreshold: Number(slNoise.value) }));

slSpeed.addEventListener('input', () => {
  document.getElementById('val-speed').textContent = `${Number(slSpeed.value).toFixed(1)}x`;
});
slSpeed.addEventListener('change', () => sendCtl('cfg', { timeScale: Number(slSpeed.value) }));

slHp.addEventListener('input', () => {
  document.getElementById('val-hp').textContent = slHp.value;
});
slHp.addEventListener('change', () => sendCtl('cfg', { baseMaxHp: Number(slHp.value) }));

// Copy buttons
for (const btn of document.querySelectorAll('.copy-btn')) {
  btn.addEventListener('click', async () => {
    const text = document.getElementById(btn.dataset.target).textContent;
    await navigator.clipboard.writeText(text);
    const prev = btn.textContent;
    btn.textContent = '복사됨!';
    setTimeout(() => (btn.textContent = prev), 1200);
  });
}

function renderSnap(snap) {
  if (snap.cfg?.topics) renderActiveTopics(snap.cfg.topics);
  const clockEl = document.getElementById('kpi-clock');
  if (snap.status === 'lobby' && snap.autoStartRemaining > 0) {
    if (clockEl) clockEl.textContent = `00:0${snap.autoStartRemaining}`;
    document.getElementById('timeline-info').textContent = `⚔️ 양 반 준비완료 · ${snap.autoStartRemaining}초 뒤 자동 시작!`;
  } else {
    if (clockEl) clockEl.textContent = formatClock(snap.stageRemaining);
    document.getElementById('timeline-info').textContent = `${snap.stageLabel} (${snap.status.toUpperCase()})`;
  }

  if (snap.cfg) {
    const slNoise = document.getElementById('sl-noise');
    const slSpeed = document.getElementById('sl-speed');
    const slHp = document.getElementById('sl-hp');
    if (slNoise && document.activeElement !== slNoise) {
      slNoise.value = snap.cfg.noiseThreshold;
      document.getElementById('val-noise').textContent = snap.cfg.noiseThreshold;
    }
    if (slSpeed && document.activeElement !== slSpeed) {
      slSpeed.value = snap.cfg.timeScale;
      document.getElementById('val-speed').textContent = `${Number(snap.cfg.timeScale).toFixed(1)}x`;
    }
    if (slHp && document.activeElement !== slHp) {
      slHp.value = snap.cfg.baseMaxHp;
      document.getElementById('val-hp').textContent = snap.cfg.baseMaxHp;
    }
  }

  for (const t of ['A', 'B']) {
    const lc = t.toLowerCase();
    const tm = snap.teams[t];
    const pct = Math.max(0, Math.min(100, (tm.baseHp / Math.max(1, tm.baseMaxHp)) * 100));
    document.getElementById(`t-name-${lc}`).textContent = tm.name;
    const lvEl = document.getElementById(`t-lv-${lc}`);
    if (lvEl) lvEl.textContent = `군단 Lv${tm.armyLevel ?? 0}`;
    const barEl = document.getElementById(`t-bar-${lc}`);
    if (barEl) barEl.style.width = `${pct}%`;

    const kName = document.getElementById(`kpi-name-${lc}`);
    if (kName) kName.textContent = `${tm.name} (${t === 'A' ? '블루' : '레드'})`;
    const kHp = document.getElementById(`kpi-hp-${lc}`);
    if (kHp) kHp.textContent = `${tm.baseHp} / ${tm.baseMaxHp}`;
    const kSub = document.getElementById(`kpi-sub-${lc}`);
    if (kSub) {
      const readyTxt = snap.status === 'lobby' ? (tm.ready ? ' · ✅ 준비완료' : ' · ⏳ 대기중') : ` · 군단 Lv${tm.armyLevel ?? 0}`;
      kSub.textContent = `접속 ${tm.players}명${readyTxt}`;
    }

    const readyEl = document.getElementById(`t-ready-${lc}`);
    if (readyEl) {
      if (snap.status === 'lobby') {
        readyEl.classList.remove('hidden');
        readyEl.classList.toggle('is-ready', Boolean(tm.ready));
        readyEl.textContent = tm.ready ? '✅ 준비완료' : '⏳ 대기 중';
      } else {
        readyEl.classList.add('hidden');
      }
    }

    document.getElementById(`t-players-${lc}`).textContent = `접속 인원: ${tm.players}명`;
    document.getElementById(`t-hp-${lc}`).textContent = `성채: ${tm.baseHp} / ${tm.baseMaxHp}`;
    document.getElementById(`t-gold-${lc}`).textContent = `경험치: ${tm.exp ?? 0} EXP · 누적 정답 ${tm.totalSolved}개`;
    const skillsEl = document.getElementById(`t-skills-${lc}`);
    if (skillsEl) {
      if (snap.mode === 'intra') {
        skillsEl.textContent = `한 반 대결 모드 · 담임 궁극기 비활성`;
      } else {
        skillsEl.textContent = `타임아웃: ${tm.timeoutsLeft ?? 2}회 남음 · 궁극기: ${(tm.ultCharges ?? 1) > 0 ? '⚡ 준비됨' : '사용 완료'}`;
      }
    }
    document.getElementById(`t-noise-${lc}`).textContent = tm.noiseActive
      ? `소음: ${tm.noiseLevel} / 기준 ${snap.cfg.noiseThreshold} (보너스 ${tm.noiseBonuses}회)`
      : '소음: 마이크 미연결';
  }

  const logList = document.getElementById('log-list');
  logList.innerHTML = (snap.logs || [])
    .slice()
    .reverse()
    .map((l) => `<div class="log-item">[${formatClock(l.t)}] ${escapeHtml(l.text)}</div>`)
    .join('');
}
