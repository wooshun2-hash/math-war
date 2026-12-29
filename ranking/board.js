// Class ranking storage: one SQLite-backed Durable Object for the whole site.
// Holds school and class names only, never student names.
import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';
import { bestPerClass, boardKey, sameClass, shownClassName } from './rules.js';

const COLUMNS = 'id, owner, board, school, class_name AS className, score, solved, accuracy, players, seconds, topics';

export class RankingBoard extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS entries (
        id TEXT PRIMARY KEY,
        owner TEXT NOT NULL,
        board TEXT NOT NULL,
        school TEXT NOT NULL,
        class_name TEXT NOT NULL,
        score INTEGER NOT NULL,
        points INTEGER NOT NULL,
        solved INTEGER NOT NULL,
        accuracy INTEGER NOT NULL,
        players INTEGER NOT NULL,
        seconds INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        topics TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS entries_board ON entries (board);
    `);
    // Boards created before units were stored
    if (!this.sql.exec("SELECT 1 FROM pragma_table_info('entries') WHERE name = 'topics'").toArray().length) {
      this.sql.exec("ALTER TABLE entries ADD COLUMN topics TEXT NOT NULL DEFAULT ''");
    }
    // Matches that mixed grades used to sit on a board of their own
    for (const row of this.sql.exec(`SELECT ${COLUMNS} FROM entries WHERE board LIKE '%:mix'`).toArray()) {
      this.sql.exec('UPDATE entries SET board = ? WHERE id = ?', boardKey(row.topics.split(','), row.board.split(':')[0], row), row.id);
    }
  }

  find(id) {
    return this.sql.exec('SELECT owner, school, class_name FROM entries WHERE id = ?', id).toArray()[0] || null;
  }

  list(lang, asked) {
    const boards = this.sql
      .exec('SELECT board, COUNT(*) AS n FROM entries WHERE board LIKE ? GROUP BY board ORDER BY n DESC, board', `${lang}:%`)
      .toArray()
      .map((row) => row.board);
    const board = asked || boards[0] || '';
    let place = 0;
    let prev = null;
    const best = this._best(board);
    const entries = best
      .slice(0, 100)
      .map(({ owner, ...row }, i) => {
        const { board: _board, ...entry } = { ...row, className: shownClassName(row) };
        if (entry.score !== prev) place = i + 1; // equal scores share a place
        prev = entry.score;
        return { place, ...entry };
      });
    return { boards, board, total: best.length, entries };
  }

  // Returns the class's best entry and place, or null if someone else registered this match.
  // The same teacher registering again only fixes the names.
  register(e) {
    const old = this.find(e.id);
    if (old && old.owner !== e.owner) return null;
    this.sql.exec(
      `INSERT INTO entries (id, owner, board, school, class_name, score, points, solved, accuracy, players, seconds, created_at, topics)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET board = excluded.board, school = excluded.school, class_name = excluded.class_name`,
      e.id, e.owner, e.board, e.school, e.className, e.score, e.points, e.solved, e.accuracy, e.players, e.seconds, Date.now(), e.topics
    );
    const classes = this._best(e.board);
    const best = classes.find((c) => c.owner === e.owner && sameClass(c, e));
    const above = classes.filter((c) => c.score > best.score).length;
    return { id: best.id, best: best.score, place: above + 1, total: classes.length };
  }

  // Admin removal. Every record this teacher put up for the same class goes, on all boards,
  // or the class's next best match would bring the name straight back.
  removeClass(id) {
    const e = this.sql.exec(`SELECT ${COLUMNS} FROM entries WHERE id = ?`, id).toArray()[0];
    if (!e) return 0;
    const same = this.sql.exec(`SELECT ${COLUMNS} FROM entries WHERE owner = ?`, e.owner).toArray().filter((o) => sameClass(o, e));
    for (const o of same) this.sql.exec('DELETE FROM entries WHERE id = ?', o.id);
    return same.length;
  }

  // Everything one teacher registered, when their ChubbyEdu account is deleted.
  removeOwner(owner) {
    return this.sql.exec('DELETE FROM entries WHERE owner = ? RETURNING id', owner).toArray().length;
  }

  // Each class appears once per board, with its best match.
  _best(board) {
    return bestPerClass(this.sql.exec(`SELECT ${COLUMNS} FROM entries WHERE board = ? ORDER BY score DESC, created_at`, board).toArray());
  }
}

// Called by the ChubbyEdu account server when an account is deleted. Reachable only through a service binding.
export class ChubbyHooks extends WorkerEntrypoint {
  async deleteUser(userId) {
    if (!userId) throw new Error('user id required');
    return { entries: await this.env.RANKING.get(this.env.RANKING.idFromName('main')).removeOwner(String(userId)) };
  }
}
