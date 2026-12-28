// Class ranking storage: one SQLite-backed Durable Object for the whole site.
// Holds school and class names only, never student names.
import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';

// Each class appears once per board, with its best match.
const BEST = `SELECT id, school, class_name AS className, MAX(score) AS score, solved, accuracy, players, seconds, topics, created_at
  FROM entries WHERE board = ? GROUP BY owner, school, class_name`;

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
    const entries = this.sql
      .exec(`${BEST} ORDER BY score DESC, created_at LIMIT 100`, board)
      .toArray()
      .map(({ created_at, ...entry }, i) => {
        if (entry.score !== prev) place = i + 1; // equal scores share a place
        prev = entry.score;
        return { place, ...entry };
      });
    return { boards, board, total: this._total(board), entries };
  }

  // Returns the class's best entry and place, or null if someone else registered this match.
  // The same teacher registering again only fixes the names.
  register(e) {
    const old = this.find(e.id);
    if (old && old.owner !== e.owner) return null;
    this.sql.exec(
      `INSERT INTO entries (id, owner, board, school, class_name, score, points, solved, accuracy, players, seconds, created_at, topics)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET school = excluded.school, class_name = excluded.class_name`,
      e.id, e.owner, e.board, e.school, e.className, e.score, e.points, e.solved, e.accuracy, e.players, e.seconds, Date.now(), e.topics
    );
    const best = this.sql
      .exec(
        'SELECT id, score FROM entries WHERE board = ? AND owner = ? AND school = ? AND class_name = ? ORDER BY score DESC LIMIT 1',
        e.board, e.owner, e.school, e.className
      )
      .one();
    const { above } = this.sql.exec(`SELECT COUNT(*) AS above FROM (${BEST}) WHERE score > ?`, e.board, best.score).one();
    return { id: best.id, best: best.score, place: above + 1, total: this._total(e.board) };
  }

  // Admin removal. Every record this teacher put under the same name goes, on all boards,
  // or the class's next best match would bring the name straight back.
  removeClass(id) {
    const e = this.find(id);
    if (!e) return 0;
    return this.sql
      .exec('DELETE FROM entries WHERE owner = ? AND school = ? AND class_name = ? RETURNING id', e.owner, e.school, e.class_name)
      .toArray().length;
  }

  // Everything one teacher registered, when their ChubbyEdu account is deleted.
  removeOwner(owner) {
    return this.sql.exec('DELETE FROM entries WHERE owner = ? RETURNING id', owner).toArray().length;
  }

  _total(board) {
    return this.sql.exec(`SELECT COUNT(*) AS n FROM (${BEST})`, board).one().n;
  }
}

// Called by the ChubbyEdu account server when an account is deleted. Reachable only through a service binding.
export class ChubbyHooks extends WorkerEntrypoint {
  async deleteUser(userId) {
    if (!userId) throw new Error('user id required');
    return { entries: await this.env.RANKING.get(this.env.RANKING.idFromName('main')).removeOwner(String(userId)) };
  }
}
