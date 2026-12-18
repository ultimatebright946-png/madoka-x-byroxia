import { Registry } from './registry.ts';
import { CATALOG } from '../data/authorities.ts';
import { main } from './h_main.ts'; import { profile } from './h_profile.ts'; import { progress } from './h_progress.ts'; import { combat } from './h_combat.ts';
import { skillsCmds, authExtra } from './h_skills.ts'; import { econ } from './h_econ.ts'; import { pay } from './h_pay.ts'; import { stands } from './h_stands.ts'; import { poke } from './h_poke.ts';
import { items } from './h_items.ts'; import { cardsCmds } from './h_cards.ts'; import { social } from './h_social.ts'; import { games } from './h_games.ts'; import { fun } from './h_fun.ts'; import { admin } from './h_admin.ts'; import { admin2 } from './h_admin2.ts';
export const ALL = [...main, ...profile, ...progress, ...combat, ...skillsCmds, ...authExtra, ...econ, ...pay, ...stands, ...poke, ...items, ...cardsCmds, ...social, ...games, ...fun, ...admin, ...admin2];
export function buildRegistry(): Registry { const r = new Registry(); for (const c of ALL) r.add(c); return r; }
export function coverage(r: Registry) { const want = new Set<string>(); for (const s of CATALOG) for (const c of s.cmds) want.add(c); const missing = [...want].filter(n => !r.get(n)); const extra = r.all.filter(c => !want.has(c.name) && !c.hidden).map(c => c.name); return { catalog: want.size, registered: r.all.length, visible: r.all.filter(c => !c.hidden).length, missing, extra }; }
