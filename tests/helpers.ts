import { openSqlite } from '../src/db/sqlite.ts'; import { migrate } from '../src/db/migrate.ts'; import { seedCatalog } from '../src/engine/seed.ts';
import { loadConfig } from '../src/core/config.ts'; import { seeded } from '../src/core/util.ts'; import { runLine } from '../src/commands/run.ts'; import { makeEnv } from '../src/engine/core.ts';
export const OWNER = '2349000000001'; export const J = (n: number) => `23481000000${String(n).padStart(2, '0')}@s.whatsapp.net`;
export async function boot(env: Record<string, string> = {}, path = ':memory:', seed = 11) {
  Object.assign(process.env, { PRICE_COINS_STARTER: '1000', PRICE_PASS_GOLD: '2500', MONIEPOINT_ACCOUNT_NAME: 'Test Acct', MONIEPOINT_ACCOUNT_NUMBER: '0123456789', ...env });
  const db = openSqlite(path); await migrate(db); await seedCatalog(db);
  const app: any = { db, cfg: loadConfig({ OWNER_NUMBER: OWNER, PRICE_COINS_STARTER: '1000', PRICE_PASS_GOLD: '2500', MONIEPOINT_ACCOUNT_NAME: 'Test Acct', MONIEPOINT_ACCOUNT_NUMBER: '0123456789', ...env }), rng: seeded(seed), clock: () => Date.now() };
  let n = 0; const say = async (text: string, jid = J(1), extra: any = {}) => (await runLine(app, { text, platform: 'whatsapp', senderJid: jid, senderName: 'T' + jid.slice(10, 12), msgId: 'm' + (++n) + Math.random(), ...extra }))?.text ?? '';
  const web = async (userId: string, text: string) => (await runLine(app, { text, platform: 'web', userId, msgId: 'w' + (++n) + Math.random() }))?.text ?? '';
  return { app, db, env: () => makeEnv(app), say, web };
}
export const uidOf = async (b: Awaited<ReturnType<typeof boot>>, name: string) => (await b.db.get('SELECT user_id FROM players WHERE name=?', [name]))!.user_id as string;
