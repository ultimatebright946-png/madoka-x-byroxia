import type { Db, Queryable } from '../db/types.ts';
import type { Config } from '../core/config.ts';
import { GameError, isUniqueViolation } from '../core/errors.ts';
import { type Rng, uid, dayKey, weekKey, dur } from '../core/util.ts';

export interface Alert { kind: string; title: string; lines: string[]; arise?: boolean }
export interface App { db: Db; cfg: Config; rng: Rng; clock: () => number; ai?: any; notify?: (userId: string, text: string) => Promise<void> }
export interface Env { app: App; q: Queryable; inTx: boolean; ev: Alert[]; now: number; rng: Rng; cfg: Config; god?: boolean }
export const makeEnv = (app: App, q?: Queryable): Env => ({ app, q: q || app.db, inTx: false, ev: [], now: app.clock(), rng: app.rng, cfg: app.cfg });
export async function tx<T>(env: Env, fn: (e: Env) => Promise<T>): Promise<T> {
  if (env.inTx) return fn(env);
  const mark = env.ev.length;
  try { return await env.app.db.tx(t => fn({ ...env, q: t, inTx: true })); }
  catch (e) { env.ev.length = mark; throw e; }
}
export const alert = (env: Env, kind: string, title: string, lines: string[], arise = false) => env.ev.push({ kind, title, lines, arise });

// ---------- wallet / ledger ----------
export type Acct = 'balance' | 'bank' | 'debt' | 'coins';
export async function adjust(env: Env, uid_: string, acct: Acct, delta: number, kind: string, o: { ref?: string; meta?: any; idem?: string } = {}) {
  if (!Number.isSafeInteger(delta) || delta === 0) throw new GameError('Invalid amount.');
  if (Math.abs(delta) > 1e13) throw new GameError('Amount too large.');
  return tx(env, async e => {
    const col = acct;
    const n = delta > 0 ? await e.q.run(`UPDATE wallets SET ${col}=${col}+? WHERE user_id=?`, [delta, uid_])
      : await e.q.run(`UPDATE wallets SET ${col}=${col}-? WHERE user_id=? AND ${col}>=?`, [-delta, uid_, -delta]);
    if (!n) throw new GameError(acct === 'balance' ? 'Insufficient BTG.' : acct === 'bank' ? 'Insufficient bank balance.' : acct === 'coins' ? 'Insufficient Coins.' : 'Nothing to repay.');
    const row = await e.q.get(`SELECT ${col} AS b FROM wallets WHERE user_id=?`, [uid_]);
    try {
      await e.q.run('INSERT INTO ledger(id,user_id,account,delta,balance_after,kind,ref,meta,idem_key,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
        [uid(), uid_, col, delta, row!.b, kind, o.ref ?? null, o.meta ? JSON.stringify(o.meta) : null, o.idem ?? null, e.now]);
    } catch (err) { if (isUniqueViolation(err)) throw new GameError('Duplicate request ignored.', 'DUP'); throw err; }
    return row!.b as number;
  });
}
const pos = (n: number) => { if (!Number.isSafeInteger(n) || n <= 0) throw new GameError('Amount must be a positive whole number.'); return n; };
export const credit = (env: Env, u: string, amt: number, kind: string, o?: any) => adjust(env, u, 'balance', pos(amt), kind, o);
export const debit = (env: Env, u: string, amt: number, kind: string, o?: any) => adjust(env, u, 'balance', -pos(amt), kind, o);
export async function transfer(env: Env, from: string, to: string, amt: number, kind = 'transfer', idem?: string) {
  if (from === to) throw new GameError('You cannot transfer to yourself.');
  return tx(env, async e => {
    await debit(e, from, amt, kind + ':out', { ref: to, idem: idem && idem + ':out' });
    await credit(e, to, amt, kind + ':in', { ref: from, idem: idem && idem + ':in' });
  });
}
export const wallet = async (env: Env, u: string) => (await env.q.get('SELECT balance,bank,debt,coins FROM wallets WHERE user_id=?', [u])) as { balance: number; bank: number; debt: number; coins: number };

// ---------- cooldowns ----------
export async function takeCd(env: Env, u: string, key: string, ms: number): Promise<boolean> {
  if (env.god) return true;
  const n = await env.q.run('INSERT INTO cooldowns(user_id,key,until) VALUES(?,?,?) ON CONFLICT(user_id,key) DO UPDATE SET until=excluded.until WHERE cooldowns.until<=?', [u, key, env.now + ms, env.now]);
  return n > 0;
}
export async function cdLeft(env: Env, u: string, key: string) { const r = await env.q.get('SELECT until FROM cooldowns WHERE user_id=? AND key=?', [u, key]); return Math.max(0, (r?.until ?? 0) - env.now); }
export async function needCd(env: Env, u: string, key: string, ms: number, label = key) {
  if (!(await takeCd(env, u, key, ms))) throw new GameError(`⏳ ${label} is on cooldown: ${dur(await cdLeft(env, u, key))} left.`, 'CD');
}
export const clearCds = (env: Env, u: string) => env.q.run('DELETE FROM cooldowns WHERE user_id=?', [u]);

// ---------- buffs ----------
export const setBuff = (env: Env, u: string, key: string, ms: number, value = 1) => env.q.run('INSERT INTO buffs(user_id,key,until,value) VALUES(?,?,?,?) ON CONFLICT(user_id,key) DO UPDATE SET until=excluded.until, value=excluded.value', [u, key, env.now + ms, value]);
export async function buffVal(env: Env, u: string, key: string) { const r = await env.q.get('SELECT until,value FROM buffs WHERE user_id=? AND key=?', [u, key]); return r && r.until > env.now ? (r.value as number) : 0; }
export const activeBuffs = (env: Env, u: string) => env.q.all('SELECT key,until,value FROM buffs WHERE user_id=? AND until>?', [u, env.now]);

// ---------- counters (quests, missions, wrapped) ----------
export async function track(env: Env, u: string, key: string, n = 1) {
  for (const p of ['d:' + dayKey(env.now), 'w:' + weekKey(env.now), 'all'])
    await env.q.run('INSERT INTO counters(user_id,period,key,value) VALUES(?,?,?,?) ON CONFLICT(user_id,period,key) DO UPDATE SET value=counters.value+excluded.value', [u, p, key, n]);
}
export async function counter(env: Env, u: string, period: string, key: string) { return (await env.q.get('SELECT value FROM counters WHERE user_id=? AND period=? AND key=?', [u, period, key]))?.value ?? 0; }

// ---------- audit / news ----------
export const audit = (env: Env, actor: string | null, action: string, target?: string | null, meta?: any) =>
  env.q.run('INSERT INTO audit_logs(id,actor_id,action,target,meta,created_at) VALUES(?,?,?,?,?,?)', [uid(), actor, action, target ?? null, meta ? JSON.stringify(meta) : null, env.now]);
export const postNews = (env: Env, kind: string, title: string, body: string, author?: string) =>
  env.q.run('INSERT INTO news(id,kind,title,body,author,created_at) VALUES(?,?,?,?,?,?)', [uid(), kind, title, body, author ?? null, env.now]);
/** bot_config is read on nearly every message; keep a short per-app cache (invalidated on every cfgSet). */
const CFG = new WeakMap<object, Map<string, { v: string | undefined; t: number }>>();
export const cfgGet = async (env: Env, key: string) => {
  let m = CFG.get(env.cfg as object); if (!m) CFG.set(env.cfg as object, m = new Map()); const hit = m.get(key); if (hit && Date.now() - hit.t < 15000) return hit.v;
  const v = (await env.q.get('SELECT value FROM bot_config WHERE key=?', [key]))?.value as string | undefined; m.set(key, { v, t: Date.now() }); return v;
};
export const cfgSet = async (env: Env, key: string, value: string) => { CFG.get(env.cfg as object)?.clear(); (globalThis as any).__ownerCache?.delete(env.cfg); return env.q.run('INSERT INTO bot_config(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [key, value]); };
