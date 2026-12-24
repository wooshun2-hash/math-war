// "Join the ranking" button on the big-screen result popup. Adds its own elements,
// and adds nothing at all when the ranking server doesn't answer.
import { L, LANG, withLangPrefix } from '../shared/i18n.js';
import { rankLoginUrl, RANK_MIN_PLAYERS, RANK_SEC } from './rules.js';

let shownFor = 0;
let added = null;

export async function showRankButton(code, team, endedAt) {
  if (!code || !endedAt || shownFor === endedAt) return;
  shownFor = endedAt;
  added?.remove();
  try {
    const query = new URLSearchParams({ code, team, match: endedAt });
    const res = await fetch(`/api/rank/match?${query}`);
    if (!res.ok) throw new Error(`ranking ${res.status}`);
    const { rankable, loggedIn } = await res.json();
    if (shownFor !== endedAt) return;

    if (rankable) {
      added = document.createElement('a');
      added.className = 'mw-btn mw-btn-gold';
      added.style.textDecoration = 'none';
      const page = `${location.origin}${withLangPrefix('/ranking.html')}?${query}`;
      added.href = loggedIn ? page : rankLoginUrl(page, LANG);
      added.textContent = loggedIn
        ? L('🏅 랭킹 등록하기', '🏅 Join the Ranking')
        : L('🏅 로그인 후 랭킹 등록하기', '🏅 Sign in to Join the Ranking');
      document.querySelector('.end-actions').prepend(added);
    } else {
      added = document.createElement('p');
      added.style.cssText = 'margin-top:12px;font-size:13.5px;color:var(--text-muted)';
      added.textContent = L(
        `랭킹 등록은 ${RANK_SEC / 60}분 이상 진행하고 우리 반 ${RANK_MIN_PLAYERS}명 이상이 문제를 푼 경기만 할 수 있어요.`,
        `Only matches of ${RANK_SEC / 60}+ minutes with ${RANK_MIN_PLAYERS}+ students solving can join the ranking.`
      );
      document.querySelector('.end-actions').after(added);
    }
  } catch (err) {
    console.warn(err);
    if (shownFor === endedAt) shownFor = 0; // try again on the next update
  }
}
