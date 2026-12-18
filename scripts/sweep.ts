import { openSqlite } from '../src/db/sqlite.ts'; import { migrate } from '../src/db/migrate.ts'; import { seedCatalog } from '../src/engine/seed.ts';
import { loadConfig } from '../src/core/config.ts'; import { seeded } from '../src/core/util.ts'; import { runLine, registry } from '../src/commands/run.ts';
import { log } from '../src/core/log.ts';
const db = openSqlite(); await migrate(db); await seedCatalog(db);
const app: any = { db, cfg: loadConfig({ OWNER_NUMBER: '2349000000001' }), rng: seeded(5), clock: () => Date.now() };
const say = (t: string, jid: string, extra: any = {}) => runLine(app, { text: t, platform: 'whatsapp', senderJid: jid, senderName: 'Tester', msgId: Math.random() + '', ...extra });
const P = '2348100000001@s.whatsapp.net', Q = '2348100000002@s.whatsapp.net', O = '2349000000001@s.whatsapp.net';
await say('.register Alice female', P); await say('.register Bob male', Q); await say('.register Boss male', O);
await say('.addmoney 5m', O).catch(() => {}); 
const bad: string[] = []; const origErr = console.error; let lastErr = ''; console.error = (...a: any[]) => { lastErr = a.join(' ').split('\n').slice(0, 3).join(' | '); };
for (const c of registry().all) {
  for (const who of [P, O]) {
    const r = await say('.' + c.name, who, { isGroup: false });
    if (!r) continue; if (/Something went wrong/.test(r.text)) bad.push(`${c.name} (${who === O ? 'owner' : 'player'}): ${lastErr.slice(0, 200)}`);
  }
}
console.error = origErr; console.log('commands:', registry().all.length, 'internal errors:', bad.length); console.log(bad.join('\n'));
