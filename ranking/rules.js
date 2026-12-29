// Class ranking: score formula, eligibility, tiers and board grouping (shared by server and pages)
import { MATH_TOPICS, MATH_TOPICS_EN } from '../shared/problems.js';

export const TIER_POINTS = { easy: 1, mid: 2, hard: 3 };
export const RANK_SEC = 600; // matches shorter than 10 real minutes can't be registered
export const RANK_MIN_PLAYERS = 5;

// Points per student per minute, times accuracy, times 1000. Only students who tried a problem count.
export function classScore(players, sec) {
  let points = 0;
  let solved = 0;
  let wrong = 0;
  let count = 0;
  for (const p of players) {
    if (p.solved + p.wrong + (p.giveups || 0) === 0) continue;
    count += 1;
    for (const tier of Object.keys(TIER_POINTS)) points += (p.solvedByTier?.[tier] || 0) * TIER_POINTS[tier];
    solved += p.solved;
    wrong += p.wrong;
  }
  const accuracy = solved + wrong > 0 ? solved / (solved + wrong) : 0;
  const minutes = sec / 60;
  return {
    score: count > 0 && minutes > 0 ? Math.round((points / count / minutes) * accuracy * 1000) : 0,
    points,
    solved,
    accuracy: Math.round(accuracy * 100),
    players: count,
    seconds: Math.round(sec),
  };
}

// Solved problems per 10 minutes: 40 minutes of play divides the total by 4.
export const solvedPer10Min = (rank) => Math.round((rank.solved * 600) / (rank.seconds || 600));

export function isRankable(rank) {
  return Boolean(rank) && rank.seconds >= RANK_SEC && rank.players >= RANK_MIN_PLAYERS;
}

// Tiers by share of classes placed above, within one board. First place is always Challenger.
export const TIERS = [
  { id: 'challenger', ko: '챌린저', en: 'Challenger', top: 3 },
  { id: 'master', ko: '마스터', en: 'Master', top: 10 },
  { id: 'diamond', ko: '다이아', en: 'Diamond', top: 25 },
  { id: 'platinum', ko: '플래티넘', en: 'Platinum', top: 45 },
  { id: 'gold', ko: '골드', en: 'Gold', top: 65 },
  { id: 'silver', ko: '실버', en: 'Silver', top: 85 },
  { id: 'bronze', ko: '브론즈', en: 'Bronze', top: 100 },
];

export function tierOf(place, total) {
  return TIERS.find((t) => (place - 1) * 100 < t.top * total) || TIERS[TIERS.length - 1];
}

const topicList = (lang) => (lang === 'en' ? MATH_TOPICS_EN : MATH_TOPICS);

const gradesOf = (topics, lang) =>
  [...new Set(topicList(lang).filter((t) => topics.includes(t.id)).map((t) => Number(t.grade)))].sort((a, b) => a - b);

// One board per grade, however many of its units were played, plus one for mixed grades: points don't depend
// on the grade, so easier units would lift a class on a grade board.
export function boardKey(topics, lang) {
  const grades = gradesOf(topics, lang);
  return grades.length === 1 ? `${lang}:g${grades[0]}` : `${lang}:mix`;
}

// Every board of a language, also the ones nobody is on yet.
export const boardKeys = (lang) => [...gradesOf(topicList(lang).map((t) => t.id), lang).map((g) => `${lang}:g${g}`), `${lang}:mix`];

export function boardLabel(key) {
  const [lang, id] = key.split(':');
  const en = lang === 'en';
  if (id === 'mix') return en ? 'Mixed grades' : '여러 학년 섞어서';
  const grade = /^g(\d)$/.exec(id);
  return grade ? (en ? `Grade ${grade[1]}` : `${grade[1]}학년`) : id;
}

// ---- Seasons ----
// Every board starts over with each Korean school semester: season 1 is March to August,
// season 2 is September to February and keeps the year it began in. Written as "2027-1".

const KST = 9 * 3600 * 1000;

export function seasonOf(ms) {
  const day = new Date(ms + KST);
  const year = day.getUTCFullYear();
  const month = day.getUTCMonth() + 1;
  if (month < 3) return `${year - 1}-2`;
  return `${year}-${month < 9 ? 1 : 2}`;
}

// A match belongs to the season it was played in, even if it is registered later.
// Entry ids are "room code:end of match:team".
export const seasonOfEntry = (id) => seasonOf(Number(id.split(':')[1]));

export function seasonLabel(season, lang) {
  const [year, half] = season.split('-');
  return lang === 'en' ? `${year} Season ${half}` : `${year} 시즌 ${half}`;
}

export function seasonPeriod(season, lang) {
  const [year, half] = season.split('-').map(Number);
  const days = half === 1
    ? [[year, 3, 1], [year, 8, 31]]
    : [[year, 9, 1], [year + 1, 2, new Date(Date.UTC(year + 1, 2, 0)).getUTCDate()]];
  return days.map((d) => (lang === 'en' ? d.join('/') : `${d.join('.')}.`)).join(' ~ ');
}

// Units a class played, shown with its score because some units are easier than others.
export function unitLabel(topics, lang) {
  if (topics.length > 1) {
    const grades = gradesOf(topics, lang);
    const mixed = grades.length > 1 ? `${grades[0]}~${grades[grades.length - 1]}` : '';
    if (lang === 'en') return `${mixed && `Grades ${mixed.replace('~', '–')}, `}${topics.length} units`;
    return `${mixed && `${mixed}학년 `}단원 ${topics.length}개`;
  }
  return topicList(lang).find((t) => t.id === topics[0])?.label || '';
}

// ChubbyEdu login that comes back to the registration form for this match.
// Already signed-in teachers are sent straight through.
export function rankLoginUrl(rankingUrl, lang) {
  return `https://auth.chubbyedu.com/login?lang=${lang}&return=${encodeURIComponent(rankingUrl)}`;
}

// ---- Telling one teacher's classes apart ----
// Names are typed by hand, so "3", "3반" and "6학년 3반" on the grade 6 board are one class.

const squash = (text) => String(text || '').normalize('NFKC').toLowerCase().replace(/\s+/g, '');
const schoolName = (text) => squash(text).replace(/초등학교/g, '초').replace(/\d학년.*$/, '');

function classParts(entry) {
  const school = schoolName(entry.school);
  let name = squash(entry.className).replace(/초등학교/g, '초');
  if (school && name.length > school.length && name.startsWith(school)) name = name.slice(school.length);
  const typed = /^(\d)(?:학년|[-–.])(.+)$/.exec(name) || /^grade(\d)[-,]?(.+)$/.exec(name);
  const grade = typed?.[1] || /(\d)학년/.exec(squash(entry.school))?.[1] || /:g(\d)$/.exec(entry.board)?.[1] || '';
  name = (typed ? typed[2] : name).replace(/^(?:class|room)(?=.)/, '').replace(/(.)반$/, '$1');
  return { school, grade, name };
}

// Both entries must come from the same account. A region in front of the school ("광주 월계초") or a missing
// grade is not a difference; another class number or another grade is.
export function sameClass(a, b) {
  const x = classParts(a);
  const y = classParts(b);
  return (
    x.name === y.name &&
    (!x.grade || !y.grade || x.grade === y.grade) &&
    (x.school === y.school || (x.school && y.school && (x.school.endsWith(y.school) || y.school.endsWith(x.school))))
  );
}

// Class name as shown on the board: "군산부설초 6학년 2반" next to that school is "6학년 2반", and "3" is "3반".
export function shownClassName({ board, school, className }) {
  const rest = school && className.startsWith(school) ? className.slice(school.length).trim() : '';
  const name = rest || className;
  return board.startsWith('ko:') && /^\d+$/.test(name) ? `${name}반` : name;
}

// Keeps the best match of each class. Entries must be sorted best first.
export function bestPerClass(entries) {
  const kept = new Map(); // owner -> entries
  return entries.filter((entry) => {
    const mine = kept.get(entry.owner) || [];
    if (mine.some((other) => sameClass(entry, other))) return false;
    kept.set(entry.owner, [...mine, entry]);
    return true;
  });
}
