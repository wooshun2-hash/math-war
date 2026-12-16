// Teacher Control Dashboard Logic (KO / EN bilingual)
import {
  CURRICULUM,
  MATH_TOPICS,
  DEFAULT_TOPIC_IDS,
  CURRICULUM_EN,
  MATH_TOPICS_EN,
  DEFAULT_TOPIC_IDS_EN,
} from '../../shared/problems.js';
import { LANG, IS_EN, L, withLangPrefix } from '../../shared/i18n.js';

const STORAGE_KEY = IS_EN ? 'mathwar_teacher_room_en' : 'mathwar_teacher_room';

const ACTIVE_CURRICULUM = IS_EN ? CURRICULUM_EN : CURRICULUM;
const ACTIVE_TOPICS = IS_EN ? MATH_TOPICS_EN : MATH_TOPICS;
const ACTIVE_DEFAULT_TOPICS = IS_EN ? DEFAULT_TOPIC_IDS_EN : DEFAULT_TOPIC_IDS;

let room = null; // { code, key, lang, mode, teamA, teamB }
let ws = null;
let selectedMode = 'vs'; // 'vs' | 'intra'

const inTeamA = document.getElementById('in-team-a');
const inTeamB = document.getElementById('in-team-b');

function applyTeacherStaticI18n() {
  if (!IS_EN) return;
  document.documentElement.lang = 'en';
  document.title = 'Math War · Teacher Console';
  const h1 = document.querySelector('header h1');
  if (h1) h1.textContent = 'Math War · Teacher Console';
  const langSw = document.getElementById('teacher-lang-switch');
  if (langSw) {
    langSw.href = '/teacher.html';
    langSw.textContent = '🌐 한국어';
  }
  const homeLk = document.getElementById('teacher-home-link');
  if (homeLk) {
    homeLk.href = '/en/';
    homeLk.textContent = 'Home';
  }
  const connEl = document.getElementById('conn-status');
  if (connEl) connEl.textContent = 'Ready';

  // Setup Panel
  const setupCards = document.querySelectorAll('#setup-panel .card');
  if (setupCards[0]) {
    const h2 = setupCards[0].querySelector('h2');
    if (h2) h2.textContent = 'Create New Battle Room';
    const p = setupCards[0].querySelector('p');
    if (p) {
      p.textContent =
        'Enter two class/team names and select math units. A 6-digit room code and links for classroom displays and students will be generated instantly.';
    }
  }
  const modeVs = document.getElementById('mode-vs');
  if (modeVs) modeVs.innerHTML = '<strong>🏫 Class vs Class</strong><span>2 classroom displays · Teacher Ultimate ON</span>';
  const modeIntra = document.getElementById('mode-intra');
  if (modeIntra) modeIntra.innerHTML = '<strong>👥 Single-Class Team Battle</strong><span>1 shared display · No Teacher Ultimate</span>';

  const lblA = document.querySelector('.field.team-a label');
  const lblB = document.querySelector('.field.team-b label');
  if (lblA) lblA.textContent = 'Team A (Blue Citadel)';
  if (lblB) lblB.textContent = 'Team B (Red Citadel)';
  if (inTeamA) {
    inTeamA.value = 'Class A';
    inTeamA.placeholder = 'e.g. Class 5A';
  }
  if (inTeamB) {
    inTeamB.value = 'Class B';
    inTeamB.placeholder = 'e.g. Class 5B';
  }
  const topicLbl = document.querySelector('.topic-head label');
  if (topicLbl) topicLbl.textContent = 'Select Math Units (Grades 3–6)';
  const btnCreate = document.getElementById('btn-create');
  if (btnCreate) btnCreate.textContent = 'Create Battle Room';

  // Guide Card
  if (setupCards[1]) {
    const h2 = setupCards[1].querySelector('h2');
    if (h2) h2.textContent = 'Quick Classroom Guide';
    const steps = setupCards[1].querySelectorAll('.step-body');
    if (steps[0]) {
      steps[0].innerHTML =
        '<strong>Open Classroom Display Links (3 min)</strong><span>Open each display link on the classroom TV/projector. Students scan the QR code or enter the 6-digit room code, then teachers click Ready.</span>';
    }
    if (steps[1]) {
      steps[1].innerHTML =
        '<strong>Real-Time 3D Battle & Teacher Skills</strong><span>Battle auto-starts 5s after both classes are ready. Homeroom teachers can trigger 1-min Timeouts (×2) and Territory Purge Ultimate (×1).</span>';
    }
    if (steps[2]) {
      steps[2].innerHTML =
        '<strong>Army EXP Upgrades & Personal Gold Shop</strong><span>Correct answers grant team EXP for automatic whole-army buffs, plus personal Gold for ATK/SPD/DEF upgrades and Citadel Heal Potions.</span>';
    }
  }

  // Dashboard KPI & Cards
  const kpiLabels = document.querySelectorAll('.kpi-label');
  if (kpiLabels[0]) kpiLabels[0].textContent = 'ROOM CODE (6-DIGIT)';
  if (kpiLabels[1]) kpiLabels[1].textContent = 'TIME REMAINING';
  const kpiSubs = document.querySelectorAll('.kpi-sub');
  if (kpiSubs[0]) kpiSubs[0].textContent = 'Share with students';
  if (kpiSubs[1]) kpiSubs[1].textContent = 'Waiting for battle';

  const dashH2s = document.querySelectorAll('#dash .card h2');
  if (dashH2s[0]?.querySelector('span')) dashH2s[0].querySelector('span').textContent = 'Classroom Big Screen';
  const linkTip = document.getElementById('link-qr-tip');
  if (linkTip) linkTip.textContent = '💡 Opening the Big Screen automatically displays the student QR code and 6-digit room code.';
  const btnNew = document.getElementById('btn-new-room');
  if (btnNew) btnNew.textContent = 'New Room';
  const rowIntraSpan = document.querySelector('#row-display-intra span');
  if (rowIntraSpan) rowIntraSpan.textContent = 'Shared Big Screen';
  document.querySelectorAll('.link-open-btn').forEach((el) => (el.textContent = 'Open'));
  document.querySelectorAll('.copy-btn').forEach((el) => (el.textContent = 'Copy'));

  if (dashH2s[1]) dashH2s[1].textContent = 'Match Controls';
  document.getElementById('ctl-start').textContent = '⚔️ Start Battle';
  document.getElementById('ctl-pause').textContent = '⏸️ Pause';
  document.getElementById('ctl-resume').textContent = '▶️ Resume';
  document.getElementById('ctl-end').textContent = '🏁 End Match';

  if (dashH2s[2]) dashH2s[2].textContent = 'Live Balance & Quiet Bonus';
  const slLabels = document.querySelectorAll('.slider-row label span');
  if (slLabels[0]) slLabels[0].textContent = 'Noise Threshold (Quiet Bonus below this)';
  if (slLabels[1]) slLabels[1].textContent = 'Time Speed (Testing)';
  if (slLabels[2]) slLabels[2].textContent = 'Citadel Base HP';

  if (dashH2s[3]) dashH2s[3].textContent = 'Team Battle Status';
  if (dashH2s[4]) dashH2s[4].textContent = 'Live Herald Log';
  if (dashH2s[5]?.querySelector('span')) dashH2s[5].querySelector('span').textContent = 'Live Student Monitor & Export';

  const btnCsv = document.getElementById('btn-export-csv');
  if (btnCsv) btnCsv.textContent = '📥 Download CSV';
  const allTab = document.querySelector('.filter-tab[data-filter="all"]');
  if (allTab) allTab.innerHTML = 'All (<span id="cnt-stu-all">0</span>)';
  const ths = document.querySelectorAll('.student-table thead th');
  const enThs = ['Team', 'Name', 'Status', 'Solved / Wrong (Skip)', 'Accuracy', 'Streak (Max)', 'Knights', 'Stats (A/S/D)', 'Action'];
  ths.forEach((th, i) => {
    if (enThs[i]) th.textContent = enThs[i];
  });
}

applyTeacherStaticI18n();

for (const btn of document.querySelectorAll('.mode-btn')) {
  btn.addEventListener('click', () => {
    selectedMode = btn.dataset.mode === 'intra' ? 'intra' : 'vs';
    document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b === btn));
    if (IS_EN) {
      if (selectedMode === 'intra') {
        if (inTeamA.value.trim() === 'Class A') inTeamA.value = 'Blue Team';
        if (inTeamB.value.trim() === 'Class B') inTeamB.value = 'Red Team';
      } else {
        if (inTeamA.value.trim() === 'Blue Team') inTeamA.value = 'Class A';
        if (inTeamB.value.trim() === 'Red Team') inTeamB.value = 'Class B';
      }
    } else {
      if (selectedMode === 'intra') {
        if (inTeamA.value.trim() === '5반') inTeamA.value = '블루팀';
        if (inTeamB.value.trim() === '6반') inTeamB.value = '레드팀';
      } else {
        if (inTeamA.value.trim() === '블루팀') inTeamA.value = '5반';
        if (inTeamB.value.trim() === '레드팀') inTeamB.value = '6반';
      }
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

const TOPIC_LABEL_MAP = Object.fromEntries(
  [...MATH_TOPICS, ...MATH_TOPICS_EN].map((t) => [t.id, t.label])
);
const DEFAULT_SET = new Set(ACTIVE_DEFAULT_TOPICS);

// Render collapsible folder tree: Grade -> Semester/Core -> Unit
if (topicTree) {
  topicTree.innerHTML = ACTIVE_CURRICULUM.map((g) => {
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
        const semTitle = IS_EN ? `📂 ${g.label} · ${s.label}` : `📂 ${g.grade}학년 ${s.label}`;
        return `
          <div class="tree-sem" data-sem="${semKey}">
            <div class="tree-row sem-row">
              <button type="button" class="tree-expander" data-target="sem-body-${semKey}" aria-label="Toggle">${isExpanded ? '▾' : '▸'}</button>
              <input type="checkbox" class="tree-cb cb-sem" data-grade="${g.grade}" data-sem="${semKey}" />
              <span class="tree-label" data-toggle-cb="cb-sem">${semTitle}</span>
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
          <button type="button" class="tree-expander" data-target="grade-body-${g.grade}" aria-label="Toggle">${isExpanded ? '▾' : '▸'}</button>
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

    for (const scb of topicTree.querySelectorAll('.cb-sem')) {
      const semKey = scb.dataset.sem;
      const kids = [...topicTree.querySelectorAll(`.cb-unit[data-sem="${semKey}"]`)];
      const checkedKids = kids.filter((k) => k.checked).length;
      scb.checked = checkedKids === kids.length && kids.length > 0;
      scb.indeterminate = checkedKids > 0 && checkedKids < kids.length;
      const cntEl = document.getElementById(`cnt-${semKey}`);
      if (cntEl) cntEl.textContent = `${checkedKids}/${kids.length}`;
    }

    for (const gcb of topicTree.querySelectorAll('.cb-grade')) {
      const gr = gcb.dataset.grade;
      const kids = [...topicTree.querySelectorAll(`.cb-unit[data-grade="${gr}"]`)];
      const checkedKids = kids.filter((k) => k.checked).length;
      gcb.checked = checkedKids === kids.length && kids.length > 0;
      gcb.indeterminate = checkedKids > 0 && checkedKids < kids.length;
      const cntEl = document.getElementById(`cnt-g${gr}`);
      if (cntEl) cntEl.textContent = `${checkedKids}/${kids.length}`;
    }

    if (topicCountEl) {
      topicCountEl.textContent = L(`${totalChecked}개 단원 선택`, `${totalChecked} units selected`);
    }
    if (btnToggleTopics) {
      btnToggleTopics.textContent =
        totalChecked === allUnits.length ? L('전체 해제', 'Deselect All') : L('전체 선택', 'Select All');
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
  if (!topicTree) return [...ACTIVE_DEFAULT_TOPICS];
  return [...topicTree.querySelectorAll('.cb-unit:checked')].map((cb) => cb.value);
}

function renderActiveTopics(topics) {
  if (!activeTopicsBar || !Array.isArray(topics)) return;
  const shown = topics.slice(0, 8);
  const more =
    topics.length > 8
      ? `<span class="active-topic-chip">${L(`외 ${topics.length - 8}개 단원`, `+${topics.length - 8} more`)}</span>`
      : '';
  activeTopicsBar.innerHTML =
    `<span style="font-size:11.5px;color:var(--text-muted);align-self:center;margin-right:2px;">${L('출제 단원:', 'Units:')}</span>` +
    shown.map((id) => `<span class="active-topic-chip">${escapeHtml(TOPIC_LABEL_MAP[id] || id)}</span>`).join('') +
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
  btnResumeSaved.textContent = L(`이전 방 이어서 열기 (${saved.code})`, `Reopen Previous Room (${saved.code})`);
  btnResumeSaved.addEventListener('click', () => openRoom(saved));
}

document.getElementById('btn-create').addEventListener('click', async () => {
  const defaultA = IS_EN ? (selectedMode === 'intra' ? 'Blue Team' : 'Class A') : (selectedMode === 'intra' ? '블루팀' : '5반');
  const defaultB = IS_EN ? (selectedMode === 'intra' ? 'Red Team' : 'Class B') : (selectedMode === 'intra' ? '레드팀' : '6반');
  const teamA = document.getElementById('in-team-a').value.trim() || defaultA;
  const teamB = document.getElementById('in-team-b').value.trim() || defaultB;
  const topics = getSelectedTopics();
  if (topics.length === 0) {
    setupMsg.textContent = L('최소 1개 이상의 문제 출제 영역을 선택하세요.', 'Please select at least 1 math unit.');
    return;
  }
  setupMsg.textContent = L('방을 생성하는 중...', 'Creating room...');
  try {
    const res = await fetch('/api/create', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lang: LANG, mode: selectedMode, teamA, teamB, topics }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    openRoom(data);
  } catch (err) {
    setupMsg.textContent = L(`방 생성 실패: ${err.message}`, `Failed to create room: ${err.message}`);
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
  const roomLang = room.lang === 'en' || IS_EN ? 'en' : 'ko';
  const dispPath = withLangPrefix('/display.html', roomLang);
  const isIntra = room.mode === 'intra';
  const urlIntra = `${origin}${dispPath}?code=${room.code}&mode=intra`;
  const urlA = `${origin}${dispPath}?code=${room.code}&team=A`;
  const urlB = `${origin}${dispPath}?code=${room.code}&team=B`;
  const nameA = room.teamA || (isIntra ? L('블루팀', 'Blue Team') : L('A반', 'Class A'));
  const nameB = room.teamB || (isIntra ? L('레드팀', 'Red Team') : L('B반', 'Class B'));

  document.getElementById('row-display-intra')?.classList.toggle('hidden', !isIntra);
  document.getElementById('row-display-a')?.classList.toggle('hidden', isIntra);
  document.getElementById('row-display-b')?.classList.toggle('hidden', isIntra);

  document.getElementById('link-display-intra').textContent = urlIntra;
  document.getElementById('open-display-intra').href = urlIntra;
  document.getElementById('label-display-a').textContent = L(`${nameA} 큰 화면`, `${nameA} Big Screen`);
  document.getElementById('label-display-b').textContent = L(`${nameB} 큰 화면`, `${nameB} Big Screen`);
  document.getElementById('link-display-a').textContent = urlA;
  document.getElementById('link-display-b').textContent = urlB;
  document.getElementById('open-display-a').href = urlA;
  document.getElementById('open-display-b').href = urlB;

  // Configure Next-Step Action Banner
  const ctaIntra = document.getElementById('cta-open-intra');
  const ctaA = document.getElementById('cta-open-a');
  const ctaB = document.getElementById('cta-open-b');
  const nsTitle = document.getElementById('next-step-title');
  const nsDesc = document.getElementById('next-step-desc');

  if (ctaIntra) {
    ctaIntra.href = urlIntra;
    ctaIntra.textContent = L('📺 교실 큰 화면 열기', '📺 Open Big Screen');
    ctaIntra.classList.toggle('hidden', !isIntra);
  }
  if (ctaA) {
    ctaA.href = urlA;
    ctaA.textContent = L(`📺 ${nameA} 큰 화면 열기`, `📺 Open ${nameA} Screen`);
    ctaA.classList.toggle('hidden', isIntra);
  }
  if (ctaB) {
    ctaB.href = urlB;
    ctaB.textContent = L(`📺 ${nameB} 큰 화면 열기`, `📺 Open ${nameB} Screen`);
    ctaB.classList.toggle('hidden', isIntra);
  }
  if (nsTitle) {
    nsTitle.textContent = L('👉 방이 개설되었습니다! 지금 할 일', '👉 Room Ready! What to do next');
  }
  if (nsDesc) {
    nsDesc.innerHTML = isIntra
      ? L(
          '① 오른쪽 <strong>[교실 큰 화면 열기]</strong>를 눌러 TV에 띄우세요 → ② 학생들이 큰 화면의 <strong>QR코드</strong>로 팀을 선택해 입장하면 → ③ 큰 화면 또는 아래 <strong>[전투 시작]</strong>을 누르세요!',
          '① Click <strong>[Open Big Screen]</strong> on your classroom TV → ② Students scan the <strong>QR code</strong> to join Blue/Red → ③ Click <strong>[Start Battle]</strong>!'
        )
      : L(
          '① 각 반 교실 TV에서 <strong>큰 화면 링크</strong>를 열어주세요 → ② 학생들이 QR로 입장하고 양 반 선생님이 <strong>[준비완료]</strong>를 누르면 → ③ 5초 뒤 자동으로 전투가 시작됩니다!',
          '① Open each class’s <strong>Big Screen</strong> link on the TV → ② Students scan QR & both teachers click <strong>[Ready]</strong> → ③ Battle auto-starts in 5s!'
        );
  }

  if (room.topics) renderActiveTopics(room.topics);

  connectWs();
}

let latestSnap = null;
let latestReport = null;
let studentFilter = 'all';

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
    connStatus.textContent = L(`🟢 연결됨 (${room.code})`, `🟢 Connected (${room.code})`);
  });
  curWs.addEventListener('close', () => {
    if (curWs._intentionalClose || ws !== curWs) return;
    connStatus.textContent = L('🔴 연결 끊김 (재연결 중...)', '🔴 Disconnected (reconnecting...)');
    setTimeout(() => {
      if (room && ws === curWs) connectWs();
    }, 2000);
  });
  curWs.addEventListener('message', (ev) => {
    if (ws !== curWs) return;
    const msg = JSON.parse(ev.data);
    if (msg.type === 'snapshot') {
      latestSnap = msg.data;
      renderSnap(msg.data);
    } else if (msg.type === 'teacher_report') {
      latestReport = msg.data;
      renderTeacherReport(msg.data);
    }
  });
}

function sendCtl(cmd, cfg, extra = {}) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ type: 'ctl', cmd, cfg, ...extra }));
}

document.getElementById('ctl-start').addEventListener('click', () => sendCtl('start'));
document.getElementById('ctl-pause').addEventListener('click', () => sendCtl('pause'));
document.getElementById('ctl-resume').addEventListener('click', () => sendCtl('resume'));
document.getElementById('ctl-end').addEventListener('click', () => {
  if (confirm(L('정말 경기를 종료하시겠습니까?', 'End the match now?'))) sendCtl('end');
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
    btn.textContent = L('복사됨!', 'Copied!');
    setTimeout(() => (btn.textContent = prev), 1200);
  });
}

function renderSnap(snap) {
  if (snap.cfg?.topics) renderActiveTopics(snap.cfg.topics);

  // Show next-step onboarding banner only while in lobby
  document.getElementById('next-step-banner')?.classList.toggle('hidden', snap.status !== 'lobby');

  // Enable only valid match control buttons for current status
  const btnStart = document.getElementById('ctl-start');
  const btnPause = document.getElementById('ctl-pause');
  const btnResume = document.getElementById('ctl-resume');
  const btnEnd = document.getElementById('ctl-end');
  if (btnStart) btnStart.disabled = snap.status !== 'lobby';
  if (btnPause) btnPause.disabled = snap.status !== 'playing';
  if (btnResume) btnResume.disabled = snap.status !== 'paused';
  if (btnEnd) btnEnd.disabled = snap.status === 'lobby' || snap.status === 'ended';

  const clockEl = document.getElementById('kpi-clock');
  if (snap.status === 'lobby' && snap.autoStartRemaining > 0) {
    if (clockEl) clockEl.textContent = `00:0${snap.autoStartRemaining}`;
    document.getElementById('timeline-info').textContent = L(
      `⚔️ 양 반 준비완료 · ${snap.autoStartRemaining}초 뒤 자동 시작!`,
      `⚔️ Both Ready · Auto-start in ${snap.autoStartRemaining}s!`
    );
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
    if (lvEl) lvEl.textContent = L(`군단 Lv${tm.armyLevel ?? 0}`, `Army Lv${tm.armyLevel ?? 0}`);
    const barEl = document.getElementById(`t-bar-${lc}`);
    if (barEl) barEl.style.width = `${pct}%`;

    const kName = document.getElementById(`kpi-name-${lc}`);
    if (kName) kName.textContent = `${tm.name} (${t === 'A' ? L('블루', 'Blue') : L('레드', 'Red')})`;
    const kHp = document.getElementById(`kpi-hp-${lc}`);
    if (kHp) kHp.textContent = `${tm.baseHp} / ${tm.baseMaxHp}`;
    const kSub = document.getElementById(`kpi-sub-${lc}`);
    if (kSub) {
      const readyTxt =
        snap.status === 'lobby'
          ? tm.ready
            ? L(' · ✅ 준비완료', ' · ✅ Ready')
            : L(' · ⏳ 대기중', ' · ⏳ Waiting')
          : L(` · 군단 Lv${tm.armyLevel ?? 0}`, ` · Army Lv${tm.armyLevel ?? 0}`);
      kSub.textContent = L(`접속 ${tm.players}명${readyTxt}`, `${tm.players} online${readyTxt}`);
    }

    const readyEl = document.getElementById(`t-ready-${lc}`);
    if (readyEl) {
      if (snap.status === 'lobby') {
        readyEl.classList.remove('hidden');
        readyEl.classList.toggle('is-ready', Boolean(tm.ready));
        readyEl.textContent = tm.ready ? L('✅ 준비완료', '✅ Ready') : L('⏳ 대기 중', '⏳ Waiting');
      } else {
        readyEl.classList.add('hidden');
      }
    }

    document.getElementById(`t-players-${lc}`).textContent = L(`접속 인원: ${tm.players}명`, `Students online: ${tm.players}`);
    document.getElementById(`t-hp-${lc}`).textContent = L(`성채: ${tm.baseHp} / ${tm.baseMaxHp}`, `Citadel: ${tm.baseHp} / ${tm.baseMaxHp}`);
    document.getElementById(`t-gold-${lc}`).textContent = L(
      `경험치: ${tm.exp ?? 0} EXP · 누적 정답 ${tm.totalSolved}개`,
      `EXP: ${tm.exp ?? 0} · Solved: ${tm.totalSolved}`
    );
    const skillsEl = document.getElementById(`t-skills-${lc}`);
    if (skillsEl) {
      if (snap.mode === 'intra') {
        skillsEl.textContent = L('한 반 대결 모드 · 담임 궁극기 비활성', 'Single-class mode · Ultimate disabled');
      } else {
        const uLeft = tm.ultCharges ?? 3;
        skillsEl.textContent = L(
          `타임아웃: ${tm.timeoutsLeft ?? 2}회 남음 · 궁극기: ${uLeft > 0 ? `⚡ ${uLeft}회 남음` : '사용 완료'}`,
          `Timeouts: ${tm.timeoutsLeft ?? 2} left · Ultimate: ${uLeft > 0 ? `⚡ ${uLeft} left` : 'Used'}`
        );
      }
    }
    document.getElementById(`t-noise-${lc}`).textContent = tm.noiseActive
      ? L(
          `소음: ${tm.noiseLevel} / 기준 ${snap.cfg.noiseThreshold} (보너스 ${tm.noiseBonuses}회)`,
          `Noise: ${tm.noiseLevel} / Thresh ${snap.cfg.noiseThreshold} (Bonuses: ${tm.noiseBonuses})`
        )
      : L('소음: 마이크 미연결', 'Noise: Mic OFF');
  }

  const logList = document.getElementById('log-list');
  logList.innerHTML = (snap.logs || [])
    .slice()
    .reverse()
    .map((l) => `<div class="log-item">[${formatClock(l.t)}] ${escapeHtml(l.text)}</div>`)
    .join('');
}

// ---- Student Monitor & CSV Export ----
for (const tab of document.querySelectorAll('.filter-tab')) {
  tab.addEventListener('click', () => {
    studentFilter = tab.dataset.filter || 'all';
    document.querySelectorAll('.filter-tab').forEach((b) => b.classList.toggle('active', b === tab));
    if (latestReport) renderTeacherReport(latestReport);
  });
}

document.getElementById('student-tbody')?.addEventListener('click', (e) => {
  const btn = e.target.closest('.kick-btn');
  if (!btn) return;
  const pid = btn.dataset.pid;
  const name = btn.dataset.name || L('학생', 'Student');
  if (pid && confirm(L(`[${name}] 학생을 방에서 내보내시겠습니까?`, `Remove [${name}] from the room?`))) {
    sendCtl('kick', undefined, { pid });
  }
});

function renderTeacherReport(report) {
  if (!report) return;
  const players = report.players || [];
  const teamNames = report.teamNames || { A: L('A팀', 'Team A'), B: L('B팀', 'Team B') };

  const countA = players.filter((p) => p.team === 'A').length;
  const countB = players.filter((p) => p.team === 'B').length;
  const setTxt = (id, t) => {
    const el = document.getElementById(id);
    if (el) el.textContent = t;
  };
  setTxt('cnt-stu-all', String(players.length));
  setTxt('cnt-stu-a', String(countA));
  setTxt('cnt-stu-b', String(countB));
  const tabA = document.getElementById('tab-stu-a');
  const tabB = document.getElementById('tab-stu-b');
  if (tabA) tabA.innerHTML = `${escapeHtml(teamNames.A)} (<span id="cnt-stu-a">${countA}</span>)`;
  if (tabB) tabB.innerHTML = `${escapeHtml(teamNames.B)} (<span id="cnt-stu-b">${countB}</span>)`;

  const filtered = studentFilter === 'all' ? players : players.filter((p) => p.team === studentFilter);
  const tbody = document.getElementById('student-tbody');
  if (tbody) {
    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;color:var(--text-muted);padding:18px;">${L('표시할 학생이 없습니다.', 'No students connected yet.')}</td></tr>`;
    } else {
      tbody.innerHTML = filtered
        .map((p) => {
          const teamCls = p.team === 'B' ? 'b' : 'a';
          const teamLabel = teamNames[p.team] || p.team;
          const accCls = p.accuracy === null ? '' : p.accuracy >= 80 ? 'acc-high' : p.accuracy >= 50 ? 'acc-mid' : 'acc-low';
          const accTxt = p.accuracy === null ? '-' : `${p.accuracy}%`;
          return `
            <tr>
              <td><span class="stu-team-tag ${teamCls}">${escapeHtml(teamLabel)}</span></td>
              <td><strong>${escapeHtml(p.name)}</strong></td>
              <td><span class="stu-status-dot ${p.connected ? 'on' : 'off'}"></span>${p.connected ? L('접속', 'Online') : L('이탈', 'Offline')}</td>
              <td>${p.solved} / ${p.wrong} <span style="color:var(--text-muted);">(${p.giveups})</span></td>
              <td class="${accCls}">${accTxt}</td>
              <td>${p.streak} <span style="color:var(--text-muted);">(${L('최대', 'Max')} ${p.maxStreak})</span></td>
              <td>⚔️ ${p.soldiersSpawned}</td>
              <td>${p.atkLevel}/${p.spdLevel}/${p.defLevel}</td>
              <td><button type="button" class="kick-btn" data-pid="${escapeHtml(p.pid)}" data-name="${escapeHtml(p.name)}">${L('내보내기', 'Kick')}</button></td>
            </tr>
          `;
        })
        .join('');
    }
  }

  // Per-topic accuracy chips (sorted by lowest accuracy first to spotlight weak units)
  const topicWrap = document.getElementById('topic-stats-wrap');
  if (topicWrap) {
    const entries = Object.entries(report.topicStats || {})
      .map(([tid, st]) => {
        const attempts = (st.correct || 0) + (st.wrong || 0);
        const acc = attempts > 0 ? Math.round((st.correct / attempts) * 100) : null;
        return { tid, label: TOPIC_LABEL_MAP[tid] || tid, ...st, attempts, acc };
      })
      .filter((e) => e.attempts > 0 || e.giveup > 0)
      .sort((a, b) => (a.acc ?? 101) - (b.acc ?? 101));

    if (entries.length === 0) {
      topicWrap.innerHTML = '';
    } else {
      topicWrap.innerHTML =
        `<span style="font-size:11.5px;color:var(--text-muted);font-weight:700;">${L('단원별 정답률:', 'Unit Accuracy:')}</span>` +
        entries
          .map((e) => {
            const weak = e.acc !== null && e.acc < 60;
            const accStr = e.acc === null ? '-' : `${e.acc}%`;
            const skipStr = e.giveup ? L(`, 포기 ${e.giveup}`, `, skip ${e.giveup}`) : '';
            return `<span class="topic-stat-chip ${weak ? 'weak' : ''}">${escapeHtml(e.label)} · ${accStr} (${e.correct}/${e.attempts}${skipStr})</span>`;
          })
          .join('');
    }
  }
}

function csvCell(val) {
  const s = String(val ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

document.getElementById('btn-export-csv')?.addEventListener('click', () => {
  if (!latestReport) {
    alert(L('아직 집계된 학생 데이터가 없습니다.', 'No student data collected yet.'));
    return;
  }
  const r = latestReport;
  const snap = latestSnap;
  const teamNames = r.teamNames || { A: L('A팀', 'Team A'), B: L('B팀', 'Team B') };
  const lines = [];

  // 1. Match summary
  lines.push([L('[경기 요약]', '[Match Summary]')].map(csvCell).join(','));
  lines.push(
    [L('방코드', 'Room Code'), room?.code || '', L('경기시간', 'Duration'), formatClock(r.elapsed || 0), L('상태', 'Status'), r.status || '']
      .map(csvCell)
      .join(',')
  );
  if (snap?.result) {
    const wName = snap.result.winner === 'draw' ? L('무승부', 'Draw') : teamNames[snap.result.winner] || snap.result.winner;
    lines.push([L('승리팀', 'Winner'), wName, L('승리사유', 'Win Reason'), snap.result.winReason || ''].map(csvCell).join(','));
  }
  lines.push('');

  // 2. Per-student results
  lines.push(L('[학생별 성적]', '[Student Results]'));
  lines.push(
    (IS_EN
      ? ['Team', 'Name', 'Status', 'Solved', 'Wrong', 'Skipped', 'Accuracy(%)', 'Max Streak', 'Knights', 'Gold Earned', 'ATK Lv', 'SPD Lv', 'DEF Lv']
      : ['팀', '이름', '접속상태', '정답수', '오답수', '포기수', '정답률(%)', '최대연속정답', '출격병력', '누적골드', '공격력Lv', '공격속도Lv', '방어력Lv']
    )
      .map(csvCell)
      .join(',')
  );
  for (const p of r.players || []) {
    lines.push(
      [
        teamNames[p.team] || p.team,
        p.name,
        p.connected ? L('접속', 'Online') : L('이탈', 'Offline'),
        p.solved,
        p.wrong,
        p.giveups,
        p.accuracy === null ? '' : p.accuracy,
        p.maxStreak,
        p.soldiersSpawned,
        p.goldEarned,
        p.atkLevel,
        p.spdLevel,
        p.defLevel,
      ]
        .map(csvCell)
        .join(',')
    );
  }
  lines.push('');

  // 3. Per-topic stats
  lines.push(L('[단원별 통계]', '[Unit Statistics]'));
  lines.push((IS_EN ? ['Unit', 'Correct', 'Wrong', 'Skipped', 'Accuracy(%)'] : ['단원명', '정답수', '오답수', '포기수', '정답률(%)']).map(csvCell).join(','));
  for (const [tid, st] of Object.entries(r.topicStats || {})) {
    const attempts = (st.correct || 0) + (st.wrong || 0);
    const acc = attempts > 0 ? Math.round((st.correct / attempts) * 100) : '';
    lines.push([TOPIC_LABEL_MAP[tid] || tid, st.correct || 0, st.wrong || 0, st.giveup || 0, acc].map(csvCell).join(','));
  }

  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `mathwar_${room?.code || 'result'}_${dateStr}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});
