import { fail } from '../core/errors.ts';
import { type Env, tx, debit, alert, audit, postNews, track } from './core.ts';
import { getProfile, checkAchievements } from './players.ts';
import { KINDS, THEMES, sectionOf, sectionsOf, SKILLS, evoCost, evoLevelReq, EVO_MAX, type Kind, type AuthSkill, type Passive } from '../data/authorities.ts';
import { fmt } from '../core/util.ts';
export const getAuth = async (env: Env, u: string, kind: Kind) => (await env.q.get('SELECT * FROM player_authorities WHERE user_id=? AND kind=?', [u, kind])) as { kind: Kind; section: string; evo: number; uses: number } | undefined;
export async function awaken(env: Env, u: string, kind: Kind, sectionId: string | undefined, o: { free?: boolean } = {}) {
  const k = KINDS[kind]; const sec = sectionId ? sectionOf(kind, sectionId) : sectionsOf(kind).length === 1 ? sectionsOf(kind)[0] : undefined;
  if (!sec) fail(`Choose a section: ${sectionsOf(kind).map(s => s.id).join(', ')}`);
  return tx(env, async e => {
    const pr = (await getProfile(e, u))!;
    if (await getAuth(e, u, kind)) fail(`You are already a ${k.name}. Use .${kind === 'honoured' ? 'honoured' : kind}evolution to grow stronger.`);
    if (!o.free) { if (Number(pr.p.level) < k.reqLevel) fail(`${k.name} requires level ${k.reqLevel} (you are ${pr.p.level}).`); await debit(e, u, k.cost, 'awaken:' + kind, { idem: `awk:${u}:${kind}` }); }
    const n = await e.q.run('INSERT INTO player_authorities(user_id,kind,section,evo,awakened_at) VALUES(?,?,?,1,?) ON CONFLICT DO NOTHING', [u, kind, sec!.id, e.now]); if (!n) fail('Already awakened.');
    await e.q.run('INSERT INTO player_titles(user_id,title,granted_at) VALUES(?,?,?) ON CONFLICT DO NOTHING', [u, `${sec!.name} ${k.name}`.replace('Honoured One Honoured One', 'Honoured One'), e.now]);
    alert(e, 'awaken', `${k.name.toUpperCase()} AWAKENED`, [`${pr.p.name} awakens as ${sec!.title}`, 'The System acknowledges you.'], true);
    await postNews(e, 'world', `${k.name} awakened`, `${pr.p.name} awakened as ${sec!.title}!`); await checkAchievements(e, u); return sec!;
  });
}
export async function evolve(env: Env, u: string, kind: Kind) {
  return tx(env, async e => {
    const a = await getAuth(e, u, kind); if (!a) fail(`You are not a ${KINDS[kind].name}.`); if (a.evo >= EVO_MAX) fail('Already at maximum evolution.');
    const pr = (await getProfile(e, u))!; const need = evoLevelReq(kind, a.evo); if (Number(pr.p.level) < need) fail(`Evolution ${a.evo + 1} requires level ${need}.`);
    await debit(e, u, evoCost(kind, a.evo), 'evolve:' + kind, { idem: `evo:${u}:${kind}:${a.evo + 1}` });
    const n = await e.q.run('UPDATE player_authorities SET evo=evo+1 WHERE user_id=? AND kind=? AND evo=?', [u, kind, a.evo]); if (!n) fail('Already evolved.');
    alert(e, 'awaken', `${KINDS[kind].name.toUpperCase()} EVOLVED`, [`Evolution ${a.evo + 1}/${EVO_MAX}`, 'New skills unlocked.'], true); return a.evo + 1;
  });
}
export async function learn(env: Env, u: string, sk: AuthSkill) {
  const a = await getAuth(env, u, sk.kind); if (!a || a.section !== sk.section) fail(`You do not hold the ${sectionOf(sk.kind, sk.section)?.name} ${KINDS[sk.kind].name} authority.`);
  if (a.evo < sk.unlockEvo) fail(`${sk.name} unlocks at evolution ${sk.unlockEvo} (you are ${a.evo}).`);
  return tx(env, async e => {
    if (await e.q.get('SELECT 1 AS x FROM learned_skills WHERE user_id=? AND skill_id=?', [u, sk.id])) fail('You already know this skill.');
    const n = await e.q.run('UPDATE players SET skill_points=skill_points-? WHERE user_id=? AND skill_points>=?', [sk.learnCost, u, sk.learnCost]); if (!n) fail(`Needs ${sk.learnCost} skill point(s) (earn 1 per level).`);
    await e.q.run('INSERT INTO learned_skills(user_id,skill_id,rank) VALUES(?,?,1)', [u, sk.id]);
  });
}
export const learnedRank = async (env: Env, u: string, id: string) => (await env.q.get('SELECT rank FROM learned_skills WHERE user_id=? AND skill_id=?', [u, id]))?.rank as number | undefined;
export function passiveOf(kind: Kind, section: string, evo: number) {
  const f = 1 + 0.15 * (evo - 1), out: Passive = {}; const add = (p: Passive, m = 1) => { for (const [k, v] of Object.entries(p)) (out as any)[k] = ((out as any)[k] || 0) + (v as number) * f * m; };
  if (kind === 'monarch') add({ atk: .2, def: .2, spd: .2, hp: .2, mana: .2 }); else add(KINDS[kind].base); const s = sectionOf(kind, section); if (s) add(THEMES[s.theme].p); return out;
}
export const passiveText = (p: Passive) => Object.entries(p).map(([k, v]) => `${k.toUpperCase()} +${Math.round((v as number) * 100)}%`).join(' · ');
export async function holders(env: Env, kind: Kind) {
  return env.q.all('SELECT a.section,a.evo,a.uses,p.name,p.user_id,p.level FROM player_authorities a JOIN players p ON p.user_id=a.user_id WHERE a.kind=? ORDER BY a.evo DESC, a.uses DESC', [kind]);
}
export async function removeAuth(env: Env, u: string, kind: Kind) { await env.q.run('DELETE FROM player_authorities WHERE user_id=? AND kind=?', [u, kind]); await env.q.run('DELETE FROM learned_skills WHERE user_id=? AND skill_id LIKE ?', [u, kind + '.%']); }
