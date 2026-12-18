import { openSqlite } from '../src/db/sqlite.ts';
import { migrate } from '../src/db/migrate.ts';
import { makeEnv } from '../src/engine/core.ts';
import { loadConfig } from '../src/core/config.ts';
import { seeded } from '../src/core/util.ts';
import { createAccount, getProfile } from '../src/engine/players.ts';
import * as B from '../src/engine/battles.ts';
const db = openSqlite(); await migrate(db);
const app: any = { db, cfg: loadConfig({}), rng: seeded(7), clock: () => Date.now() };
const env = makeEnv(app);
const u1 = await createAccount(env, { username: 'Alice', gender: 'female' });
const pr = await getProfile(env, u1); console.log(pr!.stats, pr!.p.race);
const r = await B.startPve(env, u1, { mode: 'fight', name: 'Sparring', waves: 1, mult: 1, rewardMult: 1 });
let res: any, n = 0;
while (n++ < 60) { res = await B.battleAct(env, u1, { type: n % 3 ? 'slash' : 'punch' }).catch(e => ({ err: e.message })); if (res.err) { console.log(res.err); break; } if (res.over) break; }
console.log(n, res.summary, res.state?.fighters.map((f: any) => f.hp));
console.log(env.ev);
