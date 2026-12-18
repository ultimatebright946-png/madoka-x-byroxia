import { openSqlite } from '../src/db/sqlite.ts'; import { migrate } from '../src/db/migrate.ts'; import { seedCatalog } from '../src/engine/seed.ts';
import { loadConfig } from '../src/core/config.ts'; import { seeded } from '../src/core/util.ts'; import { runLine } from '../src/commands/run.ts';
const db = openSqlite(); await migrate(db); await seedCatalog(db);
const app: any = { db, cfg: loadConfig({ OWNER_NUMBER: '2349000000001' }), rng: seeded(3), clock: () => Date.now() };
const say = async (t: string, jid = '2348100000001@s.whatsapp.net') => { const r = await runLine(app, { text: t, platform: 'whatsapp', senderJid: jid, senderName: 'Benjamin', msgId: Math.random() + '' }); console.log('>>', t, r?.image ? '[img]' : ''); console.log(r?.text); };
for (const t of process.argv.slice(2)) await say(t);
