// Class ranking, server side. Everything here fails on its own: the match never depends on it.
import { boardKey, classScore, isRankable, RANK_SEC } from './rules.js';

const json = (data, status = 200) =>
  Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

// ---- Inside the match room ----

const FINISHED_TABLE = 'CREATE TABLE IF NOT EXISTS finished_matches (ended_at INTEGER PRIMARY KEY, rank_json TEXT NOT NULL)';
const TEN_MIN_TABLE = 'CREATE TABLE IF NOT EXISTS ten_min_score (id INTEGER PRIMARY KEY CHECK (id = 1), rank_json TEXT NOT NULL)';

function rankOf(game, sec) {
  const all = [...game.players.values()];
  return {
    A: classScore(all.filter((p) => p.team === 'A'), sec),
    B: classScore(all.filter((p) => p.team === 'B'), sec),
    all: classScore(all, sec),
  };
}

// Called after every tick: takes the score at the moment the match passes the 10-minute mark.
export function keepTenMinuteScore(sql, game, playedBefore) {
  if (playedBefore >= RANK_SEC || game.playedSec < RANK_SEC) return;
  try {
    sql.exec(TEN_MIN_TABLE);
    sql.exec('INSERT OR REPLACE INTO ten_min_score (id, rank_json) VALUES (1, ?)', JSON.stringify(rankOf(game, RANK_SEC)));
  } catch (err) {
    console.error('ranking keepTenMinuteScore error:', err);
  }
}

// Called on every room save. The first save after the end wins, so later joins, kicks or a restart
// can't change or lose the score while a teacher is still signing in.
export function keepFinishedMatch(sql, game) {
  if (game.status !== 'ended' || !game.result?.endedAt) return;
  try {
    // Shorter matches keep their score only to show why they can't be registered.
    let rank = rankOf(game, game.playedSec);
    if (game.playedSec >= RANK_SEC) {
      sql.exec(TEN_MIN_TABLE);
      const row = sql.exec('SELECT rank_json FROM ten_min_score').toArray()[0];
      if (!row) return; // was already past 10 minutes when this feature was deployed
      rank = JSON.parse(row.rank_json);
    }
    sql.exec(FINISHED_TABLE);
    sql.exec('INSERT OR IGNORE INTO finished_matches (ended_at, rank_json) VALUES (?, ?)', game.result.endedAt, JSON.stringify(rank));
  } catch (err) {
    console.error('ranking keepFinishedMatch error:', err);
  }
}

export function readFinishedMatch(sql, meta, url) {
  if (!meta) return json({ error: 'no_match' }, 404);
  sql.exec(FINISHED_TABLE);
  const row = sql.exec('SELECT rank_json FROM finished_matches WHERE ended_at = ?', Number(url.searchParams.get('match'))).toArray()[0];
  if (!row) return json({ error: 'no_match' }, 404);
  return json({
    rank: JSON.parse(row.rank_json),
    lang: meta.lang,
    mode: meta.mode,
    topics: meta.topics,
    teamNames: { A: meta.teamA, B: meta.teamB },
  });
}

// ---- Public API ----

// ChubbyEdu account (auth.chubbyedu.com). Its login cookie is shared by every *.chubbyedu.com site.
async function chubbyUser(request, env) {
  const cookie = request.headers.get('Cookie') || '';
  if (!/(?:^|;\s*)(?:__Secure-)?chubby_sid=/.test(cookie)) return null;
  if (env.CHUBBY_AUTH_ORIGIN) {
    // local tests only: no service binding there
    const res = await fetch(`${env.CHUBBY_AUTH_ORIGIN}/api/session`, { headers: { Cookie: cookie } });
    return (await res.json()).user;
  }
  return (await env.CHUBBY_AUTH.session(cookie, request.cf?.country)).user;
}

// Site admin (ADMIN_EMAILS of the account server). Any failure means "not an admin".
async function isAdmin(request, env) {
  try {
    const user = await chubbyUser(request, env);
    if (!user) return false;
    if (env.CHUBBY_AUTH_ORIGIN) return user.admin === true;
    return (await env.CHUBBY_AUTH.isAdmin(request.headers.get('Cookie'))) === true;
  } catch (err) {
    console.error('ranking isAdmin error:', err);
    return false;
  }
}

const cleanName = (value, max) =>
  String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

// GET  /api/rank?lang=&board=             -> boards and the top 100 of one board
// GET  /api/rank/match?code=&team=&match= -> this class's score and whether it can be registered
// POST /api/rank/match (same fields + school, className) -> register, returns the class's place
// GET  /api/rank/admin                    -> whether to show delete buttons
// POST /api/rank/delete { id }            -> admin only: removes every record under that class name
export async function handleRank(request, env, url) {
  try {
    if (url.pathname === '/api/rank' && request.method === 'GET') {
      const lang = url.searchParams.get('lang') === 'en' ? 'en' : 'ko';
      return json(await board(env).list(lang, url.searchParams.get('board') || ''));
    }
    if (request.method === 'POST' && !(request.headers.get('content-type') || '').startsWith('application/json')) {
      // A JSON body forces a CORS preflight, which we never answer, so other sites can't post with the cookie.
      return json({ error: 'bad_request' }, 415);
    }
    if (url.pathname === '/api/rank/match') return await handleMatch(request, env, url);
    if (url.pathname === '/api/rank/admin' && request.method === 'GET') return json({ admin: await isAdmin(request, env) });
    if (url.pathname === '/api/rank/delete' && request.method === 'POST') {
      if (!(await isAdmin(request, env))) return json({ error: 'forbidden' }, 403);
      const { id } = await request.json();
      return json({ deleted: await board(env).removeClass(String(id)) });
    }
    return json({ error: 'not_found' }, 404);
  } catch (err) {
    console.error('ranking error:', err);
    return json({ error: 'unavailable' }, 503);
  }
}

const board = (env) => env.RANKING.get(env.RANKING.idFromName('main'));

async function handleMatch(request, env, url) {
  const post = request.method === 'POST';
  const input = post ? await request.json().catch(() => null) : Object.fromEntries(url.searchParams);
  const code = String(input?.code || '');
  const match = Number(input?.match);
  if (!/^\d{6}$/.test(code) || !Number.isSafeInteger(match)) return json({ error: 'bad_request' }, 400);

  const room = env.ROOMS.get(env.ROOMS.idFromName(code));
  const res = await room.fetch(`https://room/finished?match=${match}`);
  if (res.status !== 200) return json({ error: 'no_match' }, 404);
  const finished = await res.json();
  // One class split into two teams ranks as a single class.
  const team = finished.mode === 'intra' ? 'all' : input.team === 'B' ? 'B' : 'A';
  const rank = finished.rank[team];
  const id = `${code}:${match}:${team}`;
  const key = boardKey(finished.topics, finished.lang);
  const user = await chubbyUser(request, env);

  if (!post) {
    const entry = await board(env).find(id);
    return json({
      loggedIn: Boolean(user),
      rankable: isRankable(rank),
      rank,
      board: key,
      className: team === 'all' ? '' : finished.teamNames[team],
      entry: entry && { school: entry.school, className: entry.class_name, mine: entry.owner === user?.id },
    });
  }

  if (!user) return json({ error: 'login' }, 401);
  if (!isRankable(rank)) return json({ error: 'not_rankable' }, 400);
  const school = cleanName(input.school, 20);
  const className = cleanName(input.className, 12);
  if (!school || !className) return json({ error: 'name' }, 400);
  const placed = await board(env).register({ id, owner: user.id, board: key, school, className, ...rank });
  return placed ? json({ board: key, ...placed }) : json({ error: 'taken' }, 409);
}
