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

// One board per grade, however many of its units were played, plus one for mixed grades.
export function boardKey(topics, lang) {
  const grades = new Set(topicList(lang).filter((t) => topics.includes(t.id)).map((t) => t.grade));
  return grades.size === 1 ? `${lang}:g${[...grades][0]}` : `${lang}:mix`;
}

export function boardLabel(key) {
  const [lang, id] = key.split(':');
  const en = lang === 'en';
  if (id === 'mix') return en ? 'Mixed grades' : '여러 학년 섞어서';
  const grade = /^g(\d)$/.exec(id);
  return grade ? (en ? `Grade ${grade[1]}` : `${grade[1]}학년`) : id;
}

// Units a class played, shown with its score because some units are easier than others.
export function unitLabel(topics, lang) {
  if (topics.length > 1) return lang === 'en' ? `${topics.length} units` : `단원 ${topics.length}개`;
  return topicList(lang).find((t) => t.id === topics[0])?.label || '';
}

// ChubbyEdu login that comes back to the registration form for this match.
// Already signed-in teachers are sent straight through.
export function rankLoginUrl(rankingUrl, lang) {
  return `https://auth.chubbyedu.com/login?lang=${lang}&return=${encodeURIComponent(rankingUrl)}`;
}
