import type { Env } from './core.ts';
/** Per-user transient game state with TTL (stored in game_states). */
export async function gsGet<T = any>(env: Env, u: string, game: string, ttl = 600e3): Promise<T | null> {
  const r = await env.q.get('SELECT state,updated_at FROM game_states WHERE user_id=? AND game=?', [u, game]); if (!r || env.now - Number(r.updated_at) > ttl) return null; return JSON.parse(r.state);
}
export const gsSet = (env: Env, u: string, game: string, s: unknown) => env.q.run('INSERT INTO game_states(user_id,game,state,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id,game) DO UPDATE SET state=excluded.state, updated_at=excluded.updated_at', [u, game, JSON.stringify(s), env.now]);
export const gsDel = (env: Env, u: string, game: string) => env.q.run('DELETE FROM game_states WHERE user_id=? AND game=?', [u, game]);
