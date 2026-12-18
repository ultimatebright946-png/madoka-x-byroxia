// SQLite adapter: used ONLY by the automated tests. Production always uses PostgreSQL (see pg.ts).
import { DatabaseSync } from 'node:sqlite';
import type { Db, Queryable, Row } from './types.ts';
const norm = (p: any[] = []) => p.map(v => v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);
export function openSqlite(path = ':memory:'): Db {
  const d = new DatabaseSync(path);
  d.exec('PRAGMA foreign_keys=ON');
  let tail: Promise<void> = Promise.resolve();
  const lock = () => { let rel!: () => void; const p = new Promise<void>(r => rel = r); const prev = tail; tail = prev.then(() => p); return prev.then(() => rel); };
  const raw: Queryable = {
    all: async (s, p) => d.prepare(s).all(...norm(p)) as Row[],
    get: async (s, p) => d.prepare(s).get(...norm(p)) as Row | undefined,
    run: async (s, p) => Number(d.prepare(s).run(...norm(p)).changes),
    exec: async s => { d.exec(s); },
  };
  const locked = <T>(f: () => Promise<T>) => async () => { const rel = await lock(); try { return await f(); } finally { rel(); } };
  return {
    dialect: 'sqlite',
    all: (s, p) => locked(() => raw.all(s, p))(), get: (s, p) => locked(() => raw.get(s, p))(),
    run: (s, p) => locked(() => raw.run(s, p))(), exec: s => locked(() => raw.exec(s))(),
    tx: async fn => {
      const rel = await lock();
      try { d.exec('BEGIN IMMEDIATE'); try { const r = await fn(raw); d.exec('COMMIT'); return r; } catch (e) { d.exec('ROLLBACK'); throw e; } }
      finally { rel(); }
    },
    close: async () => { d.close(); },
  };
}
