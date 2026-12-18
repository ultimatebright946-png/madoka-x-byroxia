import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { Db } from './types.ts';
import { log } from '../core/log.ts';
const dir = join(dirname(fileURLToPath(import.meta.url)), 'migrations');
export async function migrate(db: Db): Promise<string[]> {
  await db.exec('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at BIGINT NOT NULL)');
  const done = new Set((await db.all('SELECT name FROM _migrations')).map(r => r.name));
  const applied: string[] = [];
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    const sql = readFileSync(join(dir, f), 'utf8');
    await db.tx(async t => { await t.exec(sql); await t.run('INSERT INTO _migrations(name,applied_at) VALUES(?,?)', [f, Date.now()]); });
    log.info('migration applied', f); applied.push(f);
  }
  return applied;
}
