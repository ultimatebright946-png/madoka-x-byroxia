// PostgreSQL (Neon) adapter. Uses the pooled DATABASE_URL at runtime.
import type { Db, Queryable } from './types.ts';
import { log } from '../core/log.ts';
const conv = (sql: string) => { let i = 0; return sql.replace(/\?/g, () => '$' + (++i)); };
const transient = (e: any) => /ECONNRESET|ECONNREFUSED|ETIMEDOUT|terminating connection|Connection terminated|57P01|08006|08003/i.test(String(e?.message || '') + String(e?.code || ''));
export async function openPg(url: string): Promise<Db> {
  const mod: any = await import('pg'); const pg = mod.default ?? mod;
  pg.types.setTypeParser(20, (v: string) => Number(v));    // BIGINT / COUNT
  pg.types.setTypeParser(1700, (v: string) => Number(v));  // NUMERIC / SUM
  const pool = new pg.Pool({ connectionString: url.replace(/sslmode=(require|prefer|verify-ca)/, 'sslmode=verify-full').replace(/&?channel_binding=require/, ''), max: Number(process.env.PG_POOL_MAX || 10), idleTimeoutMillis: 20000, connectionTimeoutMillis: 15000, keepAlive: true });
  pool.on('error', (e: any) => log.warn('pg pool error (will reconnect on next query):', e.message));
  const mk = (c: any): Queryable => ({
    all: async (s, p = []) => (await c.query(conv(s), p)).rows,
    get: async (s, p = []) => (await c.query(conv(s), p)).rows[0],
    run: async (s, p = []) => (await c.query(conv(s), p)).rowCount ?? 0,
    exec: async s => { await c.query(s); },
  });
  const retry = async <T>(f: () => Promise<T>): Promise<T> => { try { return await f(); } catch (e) { if (!transient(e)) throw e; log.warn('transient DB error, retrying once:', (e as any).message); await new Promise(r => setTimeout(r, 400)); return f(); } };
  const base = mk(pool);
  return {
    dialect: 'postgres',
    all: (s, p) => retry(() => base.all(s, p)), get: (s, p) => retry(() => base.get(s, p)),
    run: (s, p) => retry(() => base.run(s, p)), exec: s => retry(() => base.exec(s)),
    tx: async fn => {
      const client = await retry(() => pool.connect());
      try { await client.query('BEGIN'); const r = await fn(mk(client)); await client.query('COMMIT'); return r; }
      catch (e) { try { await client.query('ROLLBACK'); } catch {} throw e; }
      finally { client.release(); }
    },
    close: async () => { await pool.end(); },
  };
}
