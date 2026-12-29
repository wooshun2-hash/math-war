// Class ranking page. Opened from the result popup (through ChubbyEdu login) with ?code=&team=&match=,
// or on its own to just look at the boards.
import { L, LANG, applyStaticI18n } from '../shared/i18n.js';
import { boardLabel, rankLoginUrl, seasonLabel, seasonPeriod, solvedPer10Min, tierOf, unitLabel, RANK_MIN_PLAYERS, RANK_SEC, TIERS } from './rules.js';

applyStaticI18n();

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const match = { code: params.get('code'), team: params.get('team'), match: params.get('match') };
const form = $('match-form');
const select = $('board-select');
const seasonSelect = $('season-select');
seasonSelect.setAttribute('aria-label', L('시즌 고르기', 'Choose a season'));
select.setAttribute('aria-label', L('학년 고르기', 'Choose a grade'));
let score = 0; // of the match being registered
const SCHOOL_KEY = 'mathwar_rank_school';
select.setAttribute('aria-label', L('학년 고르기', 'Choose a grade'));

function cell(text, className = '') {
  const td = document.createElement('td');
  td.className = className;
  td.textContent = text;
  return td;
}

const tierName = (tier) => L(tier.ko, tier.en);

function tierBadge(place, total) {
  const tier = tierOf(place, total);
  const badge = document.createElement('span');
  badge.className = `tier tier-${tier.id}`;
  badge.textContent = tierName(tier);
  return badge;
}

$('tier-note').textContent = L(
  `티어는 순위표 안에서 상위 비율로 정해요: ${TIERS.map((t) => (t.top < 100 ? `${t.ko} ${t.top}%` : `나머지 ${t.ko}`)).join(' · ')}. 1위는 항상 챌린저예요.`,
  `Tiers go by top share of each board: ${TIERS.map((t) => (t.top < 100 ? `${t.en} ${t.top}%` : `${t.en} the rest`)).join(' · ')}. First place is always Challenger.`
);

const admin = fetch('/api/rank/admin').then((r) => r.json()).then((d) => d.admin === true, () => false);

function deleteButton(entry, board) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'delete';
  button.textContent = L('삭제', 'Delete');
  button.setAttribute('aria-label', L(`${entry.school} ${entry.className} 삭제`, `Delete ${entry.school} ${entry.className}`));
  button.addEventListener('click', async () => {
    const ok = confirm(L(
      `'${entry.school} ${entry.className}' 기록을 삭제할까요?\n이 선생님이 그 시즌에 같은 반으로 올린 기록은 다른 순위표에서도 모두 지워지고 되돌릴 수 없어요.`,
      `Delete '${entry.school} ${entry.className}'?\nEverything this teacher registered for this class in that season is removed from all boards. This can't be undone.`
    ));
    if (!ok) return;
    button.disabled = true;
    const res = await fetch('/api/rank/delete', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: entry.id }),
    }).catch(() => null);
    if (res?.ok) return showBoard(board, seasonSelect.value);
    button.disabled = false;
    alert(L('삭제하지 못했어요. 관리자 계정으로 로그인했는지 확인해 주세요.', 'Could not delete. Check that you are signed in as an admin.'));
  });
  return button;
}

async function showBoard(asked = '', season = '', mineId = '') {
  const empty = $('board-empty');
  let data;
  try {
    const res = await fetch(`/api/rank?lang=${LANG}&board=${encodeURIComponent(asked)}&season=${encodeURIComponent(season)}`);
    if (!res.ok) throw new Error(res.status);
    data = await res.json();
  } catch {
    empty.textContent = L('순위표를 불러오지 못했어요. 새로고침해 주세요.', 'Could not load the ranking. Please refresh.');
    return null;
  }
  const canDelete = await admin;
  const boards = data.board && !data.boards.includes(data.board) ? [data.board, ...data.boards] : data.boards;
  select.replaceChildren(...boards.map((key) => new Option(boardLabel(key), key, false, key === data.board)));
  select.hidden = boards.length === 0;
  seasonSelect.replaceChildren(...data.seasons.map((key) => new Option(seasonLabel(key, LANG), key, false, key === data.season)));
  seasonSelect.hidden = false;
  $('season-note').textContent = L(
    `${seasonLabel(data.season, LANG)}: ${seasonPeriod(data.season, LANG)} 새 시즌이 되면 순위표를 처음부터 다시 시작해요. 지난 시즌 기록은 시즌을 골라 볼 수 있어요.`,
    `${seasonLabel(data.season, LANG)}: ${seasonPeriod(data.season, LANG)}. Boards start over each season. Pick a season to see past results.`
  );

  $('board').hidden = data.entries.length === 0;
  empty.hidden = data.entries.length > 0;
  empty.textContent = L('아직 등록한 반이 없어요. 첫 번째 반이 되어 보세요!', 'No classes yet. Be the first!');
  $('board').tBodies[0].replaceChildren(
    ...data.entries.map((e) => {
      const tr = document.createElement('tr');
      if (e.id === mineId) tr.className = 'mine';
      const name = cell('', 'name');
      const strong = document.createElement('strong');
      strong.textContent = e.school;
      const unit = document.createElement('small');
      unit.textContent = unitLabel(e.topics.split(','), LANG);
      name.append(strong, e.className);
      if (canDelete) name.append(deleteButton(e, data.board));
      name.append(unit);
      const tier = cell('');
      tier.append(tierBadge(e.place, data.total));
      tr.append(
        cell(e.place),
        tier,
        name,
        cell(e.score.toLocaleString(), 'num score'),
        cell(L(`${solvedPer10Min(e)}문제`, solvedPer10Min(e)), 'num extra'),
        cell(`${e.accuracy}%`, 'num extra'),
        cell(L(`${e.players}명`, e.players), 'num extra')
      );
      return tr;
    })
  );
  return data;
}

const say = (text) => { $('match-msg').textContent = text; };

// How far to the class right above, or the lead over the next one when in first place.
function gapText({ best, place, total }, entries) {
  const points = (n) => n.toLocaleString();
  if (place > 1) {
    const above = entries.filter((e) => e.score > best);
    if (!above.length || above.length < place - 1) return ''; // beyond the listed top 100
    const next = above[above.length - 1];
    const name = `${next.school} ${next.className}`;
    return L(`${next.place}위 ${name}까지 ${points(next.score - best)}점!`, `${points(next.score - best)} points behind #${next.place} ${name}`);
  }
  if (total === 1) return L('이 순위표의 첫 번째 반이에요!', 'The first class on this board!');
  const next = entries.find((e) => e.score < best);
  if (!entries.length) return '';
  if (!next) return L('공동 1위예요!', 'Tied for first place!');
  return L(`${next.place}위와 ${points(best - next.score)}점 차이!`, `${points(best - next.score)} points ahead of #${next.place}`);
}

function showResult(placed, entries) {
  const tier = tierOf(placed.place, placed.total);
  $('match-result').className = `tier-${tier.id}`;
  $('result-place').textContent = L(`${placed.place}위`, `#${placed.place}`);
  $('result-of').textContent = L(
    `${seasonLabel(placed.season, LANG)} · ${boardLabel(placed.board)} ${placed.total}개 반 중`,
    `${seasonLabel(placed.season, LANG)} · ${boardLabel(placed.board)} · ${placed.total} ${placed.total === 1 ? 'class' : 'classes'}`
  );
  $('result-tier').textContent = tierName(tier);
  $('result-gap').textContent = gapText(placed, entries);
  $('result-ladder').replaceChildren(
    ...[...TIERS].reverse().map((t) => {
      const li = document.createElement('li');
      li.className = `tier-${t.id}${t === tier ? ' now' : ''}`;
      li.textContent = tierName(t);
      return li;
    })
  );
  $('match-result').hidden = false;
}

function askLogin() {
  form.hidden = true;
  $('match-login').href = rankLoginUrl(location.href, LANG);
  $('match-login').hidden = false;
  say(L('로그인하면 바로 랭킹에 등록할 수 있어요.', 'Sign in to add this match to the ranking.'));
}

async function showMatch() {
  $('match').hidden = false;
  let info;
  try {
    const res = await fetch(`/api/rank/match?${new URLSearchParams(match)}`);
    if (res.status === 404 || res.status === 400) {
      document.querySelector('.match-score').hidden = true;
      say(L('경기 기록을 찾을 수 없어요. 방은 만든 지 48시간이 지나면 사라져요.', 'Match not found. Rooms disappear 48 hours after they are created.'));
      return [];
    }
    if (!res.ok) throw new Error(res.status);
    info = await res.json();
  } catch {
    document.querySelector('.match-score').hidden = true;
    say(L('경기 기록을 불러오지 못했어요. 새로고침해 주세요.', 'Could not load the match. Please refresh.'));
    return [];
  }

  const { rank } = info;
  score = rank.score;
  $('match-score').textContent = score.toLocaleString();
  const minutes = Math.floor(rank.seconds / 60);
  $('match-detail').textContent = L(
    `${rank.players}명 · ${minutes}분 · 정답률 ${rank.accuracy}%\n정답 ${rank.solved}문제 (10분당 ${solvedPer10Min(rank)}문제)`,
    `${rank.players} students · ${minutes} min · ${rank.accuracy}% accuracy\n${rank.solved} solved (${solvedPer10Min(rank)} per 10 min)`
  );

  if (!info.rankable) {
    say(L(
      `${RANK_SEC / 60}분 이상 진행하고 ${RANK_MIN_PLAYERS}명 이상이 문제를 푼 경기만 등록할 수 있어요.`,
      `Only matches of ${RANK_SEC / 60}+ minutes with ${RANK_MIN_PLAYERS}+ students solving can be registered.`
    ));
  } else if (info.entry && !info.entry.mine) {
    say(L(`이미 등록된 경기예요. (${info.entry.school} ${info.entry.className})`, `Already registered as ${info.entry.school} ${info.entry.className}.`));
  } else if (!info.loggedIn) {
    askLogin();
  } else {
    form.school.value = info.entry?.school || localStorage.getItem(SCHOOL_KEY) || '';
    form.className.value = info.entry?.className || info.className;
    if (info.entry) form.querySelector('button').textContent = L('이름 고치기', 'Update names');
    say(info.entry
      ? L('이미 등록한 경기예요. 이름은 고칠 수 있어요.', 'Already registered. You can still fix the names.')
      : L('랭킹에 보일 이름을 적어 주세요.', 'Enter the names to show on the ranking.'));
    if (info.board.endsWith(':mix')) {
      $('match-msg').append(document.createElement('br'), L(
        `${unitLabel(info.topics, LANG)}를 섞은 경기라 「${boardLabel(info.board)}」 순위표에 올라가요. 학년 순위표에는 한 학년 단원만 고른 경기가 올라가요.`,
        `This match mixed grades (${unitLabel(info.topics, LANG)}), so it goes on the "${boardLabel(info.board)}" board. Grade boards take matches with units from one grade.`
      ));
    }
    form.hidden = false;
  }
  return [info.board, info.season];
}

form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const res = await fetch('/api/rank/match', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...match, school: form.school.value, className: form.className.value }),
    });
    if (res.status === 401) return askLogin();
    if (res.status === 409) {
      form.hidden = true;
      return say(L('다른 선생님이 이미 등록한 경기예요.', 'Another teacher already registered this match.'));
    }
    if (!res.ok) throw new Error(res.status);
    const placed = await res.json();
    localStorage.setItem(SCHOOL_KEY, form.school.value.trim());
    form.hidden = true;
    say(placed.best > score
      ? L(`등록했어요! 이번 시즌 우리 반 최고 기록은 ${placed.best.toLocaleString()}점이에요.`, `Registered! Your class's best this season is ${placed.best.toLocaleString()}.`)
      : L('랭킹에 등록했어요!', 'You are on the ranking!'));
    const data = await showBoard(placed.board, placed.season, placed.id);
    showResult(placed, data?.entries || []);
  } catch {
    say(L('등록하지 못했어요. 잠시 뒤 다시 눌러 주세요.', 'Could not register. Please try again in a moment.'));
  } finally {
    button.disabled = false;
  }
});

for (const menu of [select, seasonSelect]) menu.addEventListener('change', () => showBoard(select.value, seasonSelect.value));

(async () => showBoard(...(match.code ? await showMatch() : [params.get('board') || '', params.get('season') || ''])))();
