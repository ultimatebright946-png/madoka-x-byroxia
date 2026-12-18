import { def, box, me, T, target, targetPlayerId, nameOf, fail, restFrom, type Command, type Ctx, type Result } from './kit.ts';
import * as B from '../engine/battles.ts';
import * as A from '../engine/authority.ts';
import { bars } from '../engine/combat.ts';
import { renderBattle } from './h_combat.ts';
import { getProfile, saveVitals, grantXp, earn } from '../engine/players.ts';
import { needCd, takeCd, setBuff, cdLeft, track, alert, credit, counter, cfgGet, postNews, audit, clearCds } from '../engine/core.ts';
import { KINDS, SECTIONS, SKILLS, sectionsOf, sectionOf, MISSIONS, DAILY_QUESTS, evoCost, evoLevelReq, EVO_MAX, type Kind, type AuthSkill } from '../data/authorities.ts';
import { pathwayById, type SkillDef } from '../data/pathways.ts';
import { fmt, dur, dayKey, weekKey, hashNum, seeded, pretty } from '../core/util.ts';
import { xpNeeded } from '../data/world.ts';
const C = 'skills and abilities';
interface Castable { def: SkillDef; rank: number; label: string; auth?: AuthSkill }
async function castables(c: Ctx): Promise<Castable[]> {
  const pr = await me(c); const out: Castable[] = []; const pw = pathwayById(pr.p.pathway);
  if (pw) pw.stages.slice(0, pr.p.pathway_stage + 1).forEach(s => out.push({ def: s.skill, rank: 1, label: `${pw.name}` }));
  const L = await c.env.q.all('SELECT skill_id,rank FROM learned_skills WHERE user_id=? ORDER BY skill_id', [c.user.id]);
  for (const l of L) { const s = SKILLS[l.skill_id]; if (s) out.push({ def: s, rank: l.rank, label: `${pretty(s.kind)} · ${sectionOf(s.kind, s.section)?.name}`, auth: s }); } return out;
}
export async function cast(c: Ctx, sk: SkillDef, rank: number, auth?: AuthSkill): Promise<Result> {
  const pr = await me(c); const act = await B.activeBattle(c.env, c.user.id);
  if (auth) { const a = await A.getAuth(c.env, c.user.id, auth.kind); if (!a || a.section !== auth.section) fail(`You do not hold the ${sectionOf(auth.kind, auth.section)?.name} ${KINDS[auth.kind].name} authority.`); if (a.evo < auth.unlockEvo) fail(`Unlocks at evolution ${auth.unlockEvo}.`); if (!rank) fail(`Learn it first: .${auth.kind === 'honoured' ? 'honoured' : auth.kind}learn ${auth.cmd}`); }
  if (act) {
    const res = await B.battleAct(c.env, c.user.id, { type: 'skill', skill: sk, rank, target: c.args.find(a => isNaN(Number(a)))?.replace(/^@/, '') });
    await track(c.env, c.user.id, 'cast'); if (auth) await c.env.q.run('UPDATE player_authorities SET uses=uses+1 WHERE user_id=? AND kind=?', [c.user.id, auth.kind]);
    return T(renderBattle(res));
  }
  const support = sk.mult === 0 && sk.fx.some(f => f.k === 'heal' || f.k === 'shield');
  if (auth?.cmd === 'arise') {
    const cost = Math.round(pr.stats.maxMana * 0.2); if (pr.p.mana < cost) fail(`Needs ${cost} mana.`); await needCd(c.env, c.user.id, 'arise', 3600e3, 'Arise');
    await saveVitals(c.env, c.user.id, pr.p.hp, pr.p.mana - cost); const a = await A.getAuth(c.env, c.user.id, 'monarch'); const n = 1 + Math.floor(c.env.rng() * 3) + (a?.evo ?? 1);
    const cap = 1000 * (a?.evo ?? 1) * 2; await c.env.q.run('UPDATE players SET army=CASE WHEN army+? > ? THEN ? ELSE army+? END WHERE user_id=?', [n, cap, cap, n, c.user.id]);
    alert(c.env, 'arise', 'ARISE', [`${pr.p.name} extracts ${n} shadow soldier(s)`, 'The army grows.'], true); return T(`🌑 *ARISE.* ${n} shadow soldier(s) join your army.`);
  }
  if (!support) fail('You need an active battle to cast this. Start one with .fight');
  const cost = Math.round(pr.stats.maxMana * sk.cost); if (pr.p.mana < cost) fail(`Needs ${cost} mana.`); await needCd(c.env, c.user.id, 'skill:' + sk.id, 60e3, sk.name);
  const heal = sk.fx.find(f => f.k === 'heal'); let hp = pr.p.hp; if (heal) hp = Math.min(pr.stats.maxHp, hp + pr.stats.maxHp * (heal.v || 0.2));
  await saveVitals(c.env, c.user.id, hp, pr.p.mana - cost); await track(c.env, c.user.id, 'cast'); return T(`✨ ${sk.name}: HP ${fmt(hp)}/${fmt(pr.stats.maxHp)}`);
}
async function weekly(c: Ctx, kind: Kind) {
  await me(c); const a = await A.getAuth(c.env, c.user.id, kind); const w = 'w:' + weekKey(c.env.now);
  return { a, w, rows: await Promise.all(MISSIONS[kind].map(async m => ({ ...m, val: await counter(c.env, c.user.id, w, m.key), done: !!(await c.env.q.get('SELECT 1 AS x FROM claims WHERE user_id=? AND quest=? AND period=?', [c.user.id, kind + ':' + m.id, w])) }))) };
}
function family(kind: Kind): Command[] {
  const K = KINDS[kind], P = kind === 'honoured' ? 'honoured' : kind, H = kind === 'honoured' ? 'honouredone' : kind, cat = `${K.name.toLowerCase()} system`, out: Command[] = [];
  const mine = async (c: Ctx) => { await me(c); const a = await A.getAuth(c.env, c.user.id, kind); if (!a) fail(`You are not a ${K.name} yet. See .${H}  /  .${P}awaken`); return { a, sec: sectionOf(kind, a.section)! }; };
  const secText = (s: typeof SECTIONS[number], a?: any) => box(s.title.toUpperCase(), [`Theme: ${s.theme}`, `Passives: ${A.passiveText(A.passiveOf(kind, s.id, a?.evo ?? 1))}`, ...s.skills.map((x, i) => `${a && x.unlockEvo <= a.evo ? '🔓' : '🔒'} ${x.name} (.${x.cmd}) — evo ${x.unlockEvo}, ${Math.round(x.cost * 100)}% mana, cd ${x.cd}`)]);
  out.push(def(H, cat, `${K.name} overview`, async c => {
    const mineA = c.user ? await A.getAuth(c.env, c.user.id, kind) : undefined; const q = c.args[0];
    if (q) { const s = sectionOf(kind, q); if (!s) fail('Unknown section: ' + sectionsOf(kind).map(x => x.id).join(', ')); return T(secText(s, mineA)); }
    if (mineA) return T(secText(sectionOf(kind, mineA.section)!, mineA).replace(/^(.*)$/m, `$1`));
    return T(box(K.name.toUpperCase(), [K.perk, `Requires level ${K.reqLevel} and ${fmt(K.cost)} BTG`, `Sections: ${sectionsOf(kind).map(s => s.id).join(', ')}`, `Awaken: .${P}awaken <section>`, `Details: .${P}info <section>`]));
  }, { perm: 'public' }));
  out.push(def(kind === 'honoured' ? 'honouredones' : P + 's', cat, `All ${K.name} sections and holders`, async c => { const h = await A.holders(c.env, kind); return T(box(K.name.toUpperCase() + 'S', sectionsOf(kind).map(s => `🔸 ${s.title} — ${h.filter(x => x.section === s.id).map(x => `${x.name} (evo ${x.evo})`).join(', ') || 'unclaimed'}`))); }, { perm: 'public' }));
  out.push(def(P + 'info', cat, `Info about a ${K.name} section`, async c => { const a = c.user ? await A.getAuth(c.env, c.user.id, kind) : undefined; const s = sectionOf(kind, c.args[0] || a?.section); if (!s) fail(`Usage: .${P}info <${sectionsOf(kind).map(x => x.id).join('|')}>`); return T(secText(s, a)); }, { perm: 'public' }));
  out.push(def(P + 'skills', cat, `Your ${K.name} skills`, async c => { const { a, sec } = await mine(c); const L = new Map((await c.env.q.all('SELECT skill_id,rank FROM learned_skills WHERE user_id=?', [c.user.id])).map(r => [r.skill_id, r.rank])); return T(box(sec.name.toUpperCase() + ' SKILLS', [...sec.skills.map(s => `${L.has(s.id) ? '✅' : a.evo >= s.unlockEvo ? '📘' : '🔒'} ${s.name}${kind === 'honoured' ? '' : ` (.${s.cmd})`} — x${s.mult}, ${Math.round(s.cost * 100)}% mana, cd ${s.cd}${L.has(s.id) ? ` · rank ${L.get(s.id)}` : ` · learn cost ${s.learnCost} pt`}`), `Skill points: ${(await getProfile(c.env, c.user.id))!.p.skill_points}`])); }));
  out.push(def(P + 'learn', cat, `Learn a ${K.name} skill`, async c => {
    const { sec } = await mine(c); const q = c.text.toLowerCase().replace(/[^a-z]/g, ''); const s = sec.skills.find(x => x.cmd === q || x.name.toLowerCase().replace(/[^a-z]/g, '') === q); if (!s) fail(`Usage: .${P}learn <skill>. See .${P}skills`);
    await A.learn(c.env, c.user.id, s); return T(`📘 Learned *${s.name}*!${kind === 'honoured' ? ` Cast with .honouredskill ${s.cmd}` : ` Cast it in battle with .${s.cmd}`}`);
  }));
  out.push(def(P + 'passives', cat, `Your ${K.name} passives`, async c => { const { a, sec } = await mine(c); return T(box('ᴘᴀꜱꜱɪᴠᴇꜱ', [`${sec.title} (evolution ${a.evo}/${EVO_MAX})`, A.passiveText(A.passiveOf(kind, a.section, a.evo)), K.perk, ...(kind === 'honoured' ? ['♾️ Infinity: first strike each battle is negated'] : [])])); }));
  if (kind !== 'honoured') out.push(def(P + 'ultimate', cat, `Cast your ${K.name} ultimate`, async c => { const { sec } = await mine(c); const s = sec.skills[sec.skills.length - 1]; return cast(c, s, (await A.learnedRank(c.env, c.user.id, s.id)) ?? 0, s); }));
  out.push(def(P + 'status', cat, `Your ${K.name} status`, async c => { const { a, sec } = await mine(c); const dcd = await cdLeft(c.env, c.user.id, 'domain:' + kind); return T(box('sᴛᴀᴛᴜs', [`${sec.title}`, `Evolution ${a.evo}/${EVO_MAX} · casts: ${fmt(a.uses)}`, `Domain (${K.domain.name}): ${dcd ? 'cooldown ' + dur(dcd) : 'ready (.' + (kind === 'messenger' ? 'messengerdomain' : kind === 'honoured' ? 'honoureddomain' : 'domain') + ')'}`, a.evo < EVO_MAX ? `Next evolution: ${fmt(evoCost(kind, a.evo))} BTG, level ${evoLevelReq(kind, a.evo)}` : 'Max evolution'])); }));
  out.push(def(P + 'power', cat, `Power granted by your ${K.name} authority`, async c => { const { a } = await mine(c); const pr = (await getProfile(c.env, c.user.id))!; const p = A.passiveOf(kind, a.section, a.evo); const extra = Math.round(pr.stats.power * Object.values(p).reduce((s: number, v: any) => s + v, 0) / (1 + Object.values(p).reduce((s: number, v: any) => s + v, 0))); return T(`⚡ ${K.name} authority adds roughly ${fmt(extra)} power (of ${fmt(pr.stats.power)} total).`); }));
  out.push(def(P + 'rank', cat, `${K.name} ranking`, async c => { const h = await A.holders(c.env, kind); return T(box(K.name.toUpperCase() + ' ʀᴀɴᴋ', h.length ? h.slice(0, 10).map((x, i) => `${i + 1}. ${x.name} — ${sectionOf(kind, x.section)?.name} · evo ${x.evo} · ${fmt(x.uses)} casts`) : ['No holders yet.'])); }, { perm: 'public' }));
  out.push(def(P + 'awaken', 'awakening and evolution', `Awaken as a ${K.name}`, async c => { await me(c); const s = await A.awaken(c.env, c.user.id, kind, c.args[0]); return T(`🌑 *ARISE.* You awaken as ${s.title}!\nSee .${P}skills`); }, { usage: `.${P}awaken <section>` }));
  out.push(def(P + 'evolution', 'awakening and evolution', `Evolve your ${K.name} authority`, async c => { await me(c); const e = await A.evolve(c.env, c.user.id, kind); return T(`🌟 ${K.name} evolved to stage ${e}/${EVO_MAX}!`); }));
  out.push(def(P + 'missions', 'missions and quests', `Weekly ${K.name} missions`, async c => { const { a, w, rows } = await weekly(c, kind); if (!a) fail(`Only ${K.name}s have these missions.`); return T(box(K.name.toUpperCase() + ' ᴍɪꜱꜱɪᴏɴꜱ', [...rows.map(r => `${r.done ? '✅' : r.val >= r.goal ? '🎁' : '▫️'} ${r.text} — ${Math.min(r.val, r.goal)}/${r.goal} (reward ${r.reward} skill pt)`), `Claim: .${P}claim`])); }));
  out.push(def(P + 'claim', 'missions and quests', `Claim completed ${K.name} missions`, async c => {
    const { a, w, rows } = await weekly(c, kind); if (!a) fail(`Only ${K.name}s have these missions.`); let pts = 0, n = 0;
    for (const r of rows) if (r.val >= r.goal && !r.done) { const k = await c.env.q.run('INSERT INTO claims(user_id,quest,period,claimed_at) VALUES(?,?,?,?) ON CONFLICT DO NOTHING', [c.user.id, kind + ':' + r.id, w, c.env.now]); if (k) { pts += r.reward; n++; } }
    if (!n) fail('No completed missions to claim.'); await c.env.q.run('UPDATE players SET skill_points=skill_points+? WHERE user_id=?', [pts, c.user.id]); await credit(c.env, c.user.id, 5000 * a.evo * n, `mission:${kind}`, { idem: `ms:${c.user.id}:${kind}:${w}:${n}` }); return T(`🎁 Claimed ${n} mission(s): +${pts} skill points, +${fmt(5000 * a.evo * n)} BTG`);
  }));
  if (kind === 'honoured') out.push(def('honouredskill', cat, 'Cast one of your Honoured One skills by name/number', async c => { const { a, sec } = await mine(c); const q = (c.args[0] || '').toLowerCase().replace(/[^a-z0-9]/g, ''); if (!q) fail('Usage: .honouredskill <name|number> (see .honouredskills)'); const n = Number(q); const sk = Number.isInteger(n) && n >= 1 ? sec.skills[n - 1] : sec.skills.find(x => x.cmd.toLowerCase() === q || x.name.toLowerCase().replace(/[^a-z0-9]/g, '').includes(q)); if (!sk) fail('No such skill in your section.'); c.args = c.args.slice(1); void a; return cast(c, sk, (await A.learnedRank(c.env, c.user.id, sk.id)) ?? 0, sk); }, { usage: '.honouredskill <name|number> [target]' }));
  // per-skill commands from your menu (every one is a real castable skill)
  if (kind !== 'honoured') for (const sec of sectionsOf(kind)) for (const s of sec.skills) out.push(def(s.cmd, `${sec.name.toLowerCase()}`, `${s.name}: ${s.desc}`, async c => { const rank = (await A.learnedRank(c.env, (await me(c), c.user.id), s.id)) ?? 0; return cast(c, s, rank, s); }, { usage: `.${s.cmd} [target]`, examples: [`.${s.cmd}`] }));
  if (kind === 'monarch') for (const sec of sectionsOf('monarch')) out.push(def(sec.head!, cat, `${sec.title} overview`, async c => { const a = c.user ? await A.getAuth(c.env, c.user.id, 'monarch') : undefined; return T(secText(sec, a?.section === sec.id ? a : undefined)); }, { perm: 'public' }));
  return out;
}
export const skillsCmds: Command[] = [
  def('skills', C, 'Everything you can cast', async c => { const L = await castables(c); return T(box('sᴋɪʟʟꜱ', L.length ? L.map((x, i) => `${i + 1}. ${x.def.name} [${x.label}] r${x.rank} — x${x.def.mult || '—'}, ${Math.round(x.def.cost * 100)}% mana, cd ${x.def.cd}`).concat(['Cast: .skill <n|name> (in battle)']) : ['No skills yet. Choose a pathway (.pathways) or awaken an authority (.awaken).'])); }),
  def('skill', C, 'Cast a skill by number or name', async c => {
    const L = await castables(c); const q = c.args[0]; if (!q) fail('Usage: .skill <n|name>  (see .skills)'); const n = Number(q);
    const hit = Number.isInteger(n) ? L[n - 1] : L.find(x => x.def.name.toLowerCase().replace(/[^a-z]/g, '').includes(q.toLowerCase().replace(/[^a-z]/g, ''))); if (!hit) fail('No such skill. See .skills');
    c.args = c.args.slice(1); return cast(c, hit.def, hit.rank, hit.auth);
  }, { usage: '.skill <n|name> [target]' }),
  def('domain', C, 'Expand your authority domain (+stats for 30 min, 6h cooldown)', async c => {
    const pr = await me(c); const held = (await c.env.q.all('SELECT kind,evo FROM player_authorities WHERE user_id=?', [c.user.id])) as { kind: Kind; evo: number }[]; if (!held.length) fail('You hold no authority. See .awaken');
    const kind = (c.args[0] as Kind) && held.find(h => h.kind === c.args[0].toLowerCase()) ? (c.args[0].toLowerCase() as Kind) : held.sort((a, b) => KINDS[b.kind].domain.atk - KINDS[a.kind].domain.atk)[0].kind; return domain(c, kind);
  }),
  def('honoureddomain', 'awakening and evolution', 'Honoured One domain', c => domain(c, 'honoured')), def('messengerdomain', 'awakening and evolution', 'Messenger domain', c => domain(c, 'messenger')),
  def('awaken', 'awakening and evolution', 'List authorities / awaken one: .awaken <kind> <section>', async c => {
    const k = (c.args[0] || '').toLowerCase() as Kind; if (!KINDS[k]) return T(box('ᴀᴡᴀᴋᴇɴ', [...(Object.keys(KINDS) as Kind[]).map(x => `${KINDS[x].name}: Lv${KINDS[x].reqLevel} · ${fmt(KINDS[x].cost)} BTG — sections: ${sectionsOf(x).map(s => s.id).join(', ')}`), 'Awaken: .awaken <kind> <section>  (or .monarchawaken <section> …)']));
    await me(c); const s = await A.awaken(c.env, c.user.id, k, c.args[1]); return T(`🌑 *ARISE.* You awaken as ${s.title}!`);
  }, { usage: '.awaken [kind] [section]' }),
  def('quests', 'missions and quests', "Today's daily quests", async c => { await me(c); return T(box('ǫᴜᴇꜱᴛꜱ', await questLines(c))); }),
  def('dailyquest', 'missions and quests', 'Claim completed daily quests', async c => {
    await me(c); const d = 'd:' + dayKey(c.env.now); const L = Number((await getProfile(c.env, c.user.id))!.p.level); let tot = 0, xpt = 0, n = 0;
    for (const q of dailyFor(c)) { if ((await counter(c.env, c.user.id, d, q.key)) < q.goal) continue; const k = await c.env.q.run('INSERT INTO claims(user_id,quest,period,claimed_at) VALUES(?,?,?,?) ON CONFLICT DO NOTHING', [c.user.id, 'daily:' + q.id, d, c.env.now]); if (k) { n++; tot += q.btg + 10 * L; xpt += Math.round(xpNeeded(L) * q.xp); } }
    if (!n) fail('No completed daily quests to claim. See .quests'); await credit(c.env, c.user.id, tot, 'quest:daily', { idem: `dq:${c.user.id}:${d}:${n}:${tot}` }); await grantXp(c.env, c.user.id, xpt); return T(`🎁 Claimed ${n} quest(s): +${fmt(tot)} BTG, +${fmt(xpt)} XP`);
  }),
  ...(Object.keys(KINDS) as Kind[]).flatMap(family),
];
const dailyFor = (c: Ctx) => { const r = seeded(hashNum(dayKey(c.env.now) + c.user.id)); return [...DAILY_QUESTS].sort(() => r() - 0.5).slice(0, 3); };
async function questLines(c: Ctx) { const d = 'd:' + dayKey(c.env.now); const out: string[] = []; for (const q of dailyFor(c)) { const v = await counter(c.env, c.user.id, d, q.key); const done = !!(await c.env.q.get('SELECT 1 AS x FROM claims WHERE user_id=? AND quest=? AND period=?', [c.user.id, 'daily:' + q.id, d])); out.push(`${done ? '✅' : v >= q.goal ? '🎁' : '▫️'} ${q.text} — ${Math.min(v, q.goal)}/${q.goal} (${fmt(q.btg)} BTG + XP)`); } return out.concat(['Claim with .dailyquest']); }
async function domain(c: Ctx, kind: Kind): Promise<Result> {
  const pr = await me(c); const a = await A.getAuth(c.env, c.user.id, kind); if (!a) fail(`You are not a ${KINDS[kind].name}.`); const d = KINDS[kind].domain;
  const cost = Math.round(pr.stats.maxMana * 0.2); if (pr.p.mana < cost) fail(`Needs ${cost} mana.`); await needCd(c.env, c.user.id, 'domain:' + kind, d.cdH * 3600e3, 'Domain');
  await saveVitals(c.env, c.user.id, pr.p.hp, pr.p.mana - cost); await setBuff(c.env, c.user.id, 'domain:' + kind, d.mins * 60e3); alert(c.env, 'domain', 'DOMAIN EXPANSION', [d.name, `+${Math.round(d.atk * 100)}% ATK / +${Math.round(d.def * 100)}% DEF / +${Math.round(d.spd * 100)}% SPD for ${d.mins} min`]);
  return T(`🌌 *${d.name}* — ATK +${Math.round(d.atk * 100)}%, DEF +${Math.round(d.def * 100)}%, SPD +${Math.round(d.spd * 100)}% for ${d.mins} minutes.`);
}
// messenger-specific & honoured-specific commands
const hasEnvoy = async (c: Ctx) => !!(await c.env.q.get("SELECT 1 AS x FROM player_titles WHERE user_id=? AND title='Messenger Envoy'", [c.user.id]));
export const authExtra: Command[] = [
  def('messengerpath', 'messenger supremacy system', 'Your messenger path', async c => { await me(c); const a = await A.getAuth(c.env, c.user.id, 'messenger'); if (!a) return T(box('ᴍᴇꜱꜱᴇɴɢᴇʀ ᴘᴀᴛʜ', ['Paths: ' + sectionsOf('messenger').map(s => s.title).join(' · '), 'Awaken one with .messengerawaken <divine|primordial|abyssal|celestial|eternal>'])); const s = sectionOf('messenger', a.section)!; return T(box('ᴍᴇꜱꜱᴇɴɢᴇʀ ᴘᴀᴛʜ', [s.title, `Evolution ${a.evo}/${EVO_MAX}`, `Skills: ${s.skills.map(x => x.name).join(' → ')}`])); }),
  def('messengerduel', 'messenger supremacy system', 'Messenger-sanctioned duel challenge', async c => { await me(c); if (!(await A.getAuth(c.env, c.user.id, 'messenger'))) fail('Only Messengers can issue sanctioned duels.'); const id = await targetPlayerId(c); await B.invite(c.env, c.user.id, id, 'duel'); return { text: `📨 Messenger ${c.senderName} issues a sanctioned duel to ${await nameOf(c, id)}! .accept or .decline`, mentions: c.mentions.map(m => m.jid!).filter(Boolean) }; }, { usage: '.messengerduel @user' }),
  def('messengerannounce', 'messenger supremacy system', 'Broadcast a Messenger announcement (1h cooldown)', async c => {
    await me(c); if (!(await A.getAuth(c.env, c.user.id, 'messenger')) && !(await hasEnvoy(c)) && !c.isOwner) fail('Only Messengers (or granted envoys) may announce.');
    if (c.text.length < 3) fail('Usage: .messengerannounce <message>'); await needCd(c.env, c.user.id, 'mannounce', 3600e3, 'Announce'); await postNews(c.env, 'news', `Messenger ${c.senderName}`, c.text.slice(0, 300), c.user.id);
    return { text: `📜 *MESSENGER ANNOUNCEMENT*\nFrom ${c.senderName}:\n${c.text.slice(0, 300)}`, action: 'broadcast' };
  }, { usage: '.messengerannounce <message>' }),
];
