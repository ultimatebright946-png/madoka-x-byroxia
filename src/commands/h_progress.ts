import { dailyPack } from './h_cards.ts';
import { def, box, me, T, target, targetPlayerId, fail, ms, type Command, type Ctx } from './kit.ts';
import { getProfile, grantXp, grantPathXp, earn, saveVitals, displayRank } from '../engine/players.ts';
import { needCd, takeCd, credit, debit, wallet, track, alert, cdLeft, tx, postNews } from '../engine/core.ts';
import { xpNeeded, AFFINITIES, CLASSES, RACES } from '../data/world.ts';
import { PATHWAYS, pathwayById, PATH_SWITCH_COST, PATH_SWITCH_COOLDOWN } from '../data/pathways.ts';
import { SKILLS } from '../data/authorities.ts';
import { fmt, dur, pick, rint, cap, pretty, dateFmt } from '../core/util.ts';
import { board, BOARDS, medal } from '../engine/leaderboards.ts';
import { JOBS } from '../data/world.ts';
const C = 'player progression';
export async function pathInfo(c: Ctx, id?: string) {
  const pw = pathwayById(id); if (!pw) fail('Unknown pathway. See .pathways'); return pw;
}
const pathText = (pw: ReturnType<typeof pathwayById>) => box(pw!.name.toUpperCase(), [`Theme: ${pw!.theme}`, pw!.desc, `Choose cost: ${fmt(pw!.chooseCost)} BTG · requires level ${pw!.stages[0].reqLevel}`,
  'Stages (level / pathway XP / BTG to reach):', ...pw!.stages.map((s, i) => `${i + 1}. ${s.name} — "${s.title}" · Lv${s.reqLevel} · ${fmt(s.xp)} XP · ${fmt(s.cost)} BTG\n┃    ⚔️ ${s.skill.name}: ${s.skill.desc}`),
  `Scaling per stage: ${Object.entries(pw!.scale).map(([k, v]) => `${k} +${Math.round((v as number) * 100)}%`).join(', ')}`]);
async function daily(c: Ctx, weekly: boolean) {
  const pr = await me(c); const key = weekly ? 'weekly' : 'daily', cd = weekly ? 7 * 86400e3 : 86400e3; const L = Number(pr.p.level);
  const prev = (await c.env.q.get('SELECT until FROM cooldowns WHERE user_id=? AND key=?', [c.user.id, key]))?.until ?? 0;
  await needCd(c.env, c.user.id, key, cd, key);
  let streak = Number(pr.p.streak);
  if (!weekly) { streak = prev && c.env.now - prev < 86400e3 ? streak + 1 : 1; await c.env.q.run('UPDATE players SET streak=? WHERE user_id=?', [streak, c.user.id]); }
  const btg = weekly ? 7000 + 700 * L : 1000 + 100 * L + 200 * Math.min(streak, 30); const xpBase = Math.round(xpNeeded(L) * (weekly ? 0.8 : 0.25));
  const got = await earn(c.env, c.user.id, btg, key, { idem: `${key}:${c.user.id}:${c.env.now}` }); const xp = await grantXp(c.env, c.user.id, xpBase); await grantPathXp(c.env, c.user.id, weekly ? 200 : 50);
  return `🎁 ${cap(key)} reward: +${fmt(got)} BTG, +${fmt(xp)} XP${weekly ? '' : ` (🔥 streak ${streak})`}` + (weekly ? '' : '\n' + await dailyPack(c));
}
export const progress: Command[] = [
  def('daily', C, 'Claim your daily reward', async c => T(await daily(c, false)), { cd: 0 }),
  def('weekly', C, 'Claim your weekly reward', async c => T(await daily(c, true))),
  def('claim', C, 'Claim every reward that is ready', async c => {
    await me(c); const out: string[] = [];
    for (const w of [false, true]) { const k = w ? 'weekly' : 'daily'; if ((await cdLeft(c.env, c.user.id, k)) === 0) out.push(await daily(c, w)); }
    return T(out.length ? out.join('\n') : `⏳ Nothing to claim. Daily in ${dur(await cdLeft(c.env, c.user.id, 'daily'))}, weekly in ${dur(await cdLeft(c.env, c.user.id, 'weekly'))}.`);
  }),
  def('work', C, 'Do a job for BTG (1h cooldown)', async c => {
    const pr = await me(c); await needCd(c.env, c.user.id, 'work', 3600e3, 'Work'); const L = Number(pr.p.level);
    const base = Math.round((200 + 25 * L) * (0.8 + c.env.rng() * 0.4)); const btg = await earn(c.env, c.user.id, base, 'work'); const xp = await grantXp(c.env, c.user.id, Math.round(xpNeeded(L) * 0.02));
    await track(c.env, c.user.id, 'work'); await grantPathXp(c.env, c.user.id, 10);
    return T(`💼 You worked as a ${pick(c.env.rng, JOBS)}: +${fmt(btg)} BTG, +${fmt(xp)} XP`);
  }),
  def('lb', C, 'Leaderboard (level, btg, pvp, cards, army, tower, minigames...)', async c => {
    const k = (c.args[0] || 'global').toLowerCase(); const b = await board(c.env, k, 10); if (!b) fail('Boards: ' + Object.keys(BOARDS).join(', '));
    return T(box(b.title.toUpperCase(), b.rows.length ? b.rows.map((r, i) => `${medal(i)} ${r.name} — ${fmt(r.value)}`) : ['Nobody yet.']));
  }, { perm: 'public', usage: '.lb [board]' }),
  def('hunterboard', C, 'Top hunters by level', async c => { const b = (await board(c.env, 'level', 10))!; return T(box('ʜᴜɴᴛᴇʀ ʙᴏᴀʀᴅ', b.rows.map((r, i) => `${medal(i)} ${r.name} — Lv ${r.value}`))); }, { perm: 'public' }),
  def('pathways', C, 'List all pathways', async c => T(box('ᴘᴀᴛʜᴡᴀʏs', [...PATHWAYS.map(p => `🔮 ${p.name} (${p.id}) — ${p.theme}`), 'Inspect: .pathway <id>   Choose: .choosepath <id>'])), { perm: 'public' }),
  def('pathway', C, 'Inspect a pathway and its requirements', async c => { const id = c.args[0] || (c.user ? (await me(c)).p.pathway : undefined); if (!id) fail('Usage: .pathway <fool|tyrant|sun>'); return { text: pathText(await pathInfo(c, id)), image: { asset: 'collage' } }; }, { perm: 'public' }),
  def('choosepath', C, 'Choose (or switch) your pathway', async c => {
    const pr = await me(c); const pw = await pathInfo(c, c.args[0]); const p = pr.p;
    if (p.pathway === pw.id) fail('You already walk this pathway.');
    if (Number(p.level) < pw.stages[0].reqLevel) fail(`Requires level ${pw.stages[0].reqLevel} (you are ${p.level}). Inspect with .pathway ${pw.id}`);
    const switching = !!p.pathway; const cost = switching ? PATH_SWITCH_COST : pw.chooseCost;
    if (switching) { const wait = Number(p.pathway_switched_at) + PATH_SWITCH_COOLDOWN - c.env.now; if (wait > 0) fail(`You can only switch pathways once every 7 days (${dur(wait)} left).`);
      if (c.args[1] !== 'confirm') return T(box('ᴡᴀʀɴɪɴɢ', [`Switching from ${pathwayById(p.pathway)!.name} to ${pw.name} costs ${fmt(cost)} BTG,`, 'resets your pathway stage and pathway XP to zero,', 'and has a 7-day cooldown.', `Confirm: .choosepath ${pw.id} confirm`])); }
    await debit(c.env, c.user.id, cost, switching ? 'pathway:switch' : 'pathway:choose', { idem: `path:${c.user.id}:${pw.id}:${c.env.now}` });
    const n = await c.env.q.run('UPDATE players SET pathway=?, pathway_stage=0, pathway_xp=0, pathway_switched_at=? WHERE user_id=? AND (pathway IS NULL OR pathway<>?)', [pw.id, c.env.now, c.user.id, pw.id]); if (!n) fail('Pathway unchanged.');
    alert(c.env, 'pathway', 'PATHWAY CHOSEN', [`${pw.name}: ${pw.stages[0].name}`, `First skill: ${pw.stages[0].skill.name}`]);
    return T(`🔮 You now walk the ${pw.name} pathway as a *${pw.stages[0].name}*.\nUse .pathstatus, .pathskills, .pathlevel.`);
  }, { usage: '.choosepath <id> [confirm]' }),
  def('pathstatus', C, 'Your pathway progress', async c => {
    const { p } = await me(c); const pw = pathwayById(p.pathway); if (!pw) fail('No pathway yet. See .pathways');
    const st = pw.stages[p.pathway_stage], nx = pw.stages[p.pathway_stage + 1];
    return T(box('ᴘᴀᴛʜsᴛᴀᴛᴜs', [`🔮 ${pw.name}`, `Stage ${p.pathway_stage + 1}/6: ${st.name} ("${st.title}")`, `Pathway XP: ${fmt(p.pathway_xp)}`, nx ? `Next: ${nx.name} — needs Lv${nx.reqLevel}, ${fmt(nx.xp)} XP, ${fmt(nx.cost)} BTG (.pathlevel advance)` : '🏆 Final stage reached']));
  }),
  def('pathskills', C, 'Skills of your pathway', async c => {
    const { p } = await me(c); const pw = pathwayById(p.pathway); if (!pw) fail('No pathway yet.');
    return T(box('ᴘᴀᴛʜsᴋɪʟʟs', pw.stages.map((s, i) => `${i <= p.pathway_stage ? '✅' : '🔒'} ${i + 1}. ${s.skill.name} — ${s.skill.desc} (${Math.round(s.skill.cost * 100)}% mana, cd ${s.skill.cd})`).concat(['Cast in battle: .skill <n>'])));
  }),
  def('pathlevel', C, 'View or advance your pathway stage', async c => {
    const pr = await me(c); const p = pr.p; const pw = pathwayById(p.pathway); if (!pw) fail('No pathway yet.'); const nx = pw.stages[p.pathway_stage + 1];
    if (!nx) return T('🏆 You are at the final stage of this pathway.');
    const need = [`Level ${nx.reqLevel} (${p.level})`, `${fmt(nx.xp)} pathway XP (${fmt(p.pathway_xp)})`, `${fmt(nx.cost)} BTG`];
    if (!/^(advance|up)$/i.test(c.args[0] || '')) return T(box('ᴘᴀᴛʜʟᴇᴠᴇʟ', [`Next stage: ${nx.name} ("${nx.title}")`, ...need.map(x => '• ' + x), 'Advance with: .pathlevel advance']));
    if (Number(p.level) < nx.reqLevel) fail(`Requires level ${nx.reqLevel}.`); if (Number(p.pathway_xp) < nx.xp) fail(`Requires ${fmt(nx.xp)} pathway XP (you have ${fmt(p.pathway_xp)}).`);
    await debit(c.env, c.user.id, nx.cost, 'pathway:advance', { idem: `padv:${c.user.id}:${p.pathway_stage + 1}` });
    const n = await c.env.q.run('UPDATE players SET pathway_stage=pathway_stage+1 WHERE user_id=? AND pathway_stage=?', [c.user.id, p.pathway_stage]); if (!n) fail('Stage already advanced.');
    alert(c.env, 'pathway', 'PATHWAY EVOLUTION', [`${pw.name}: ${nx.name}`, `New skill: ${nx.skill.name}`]); return T(`🌟 Advanced to *${nx.name}* ("${nx.title}")! New skill: ${nx.skill.name}`);
  }, { usage: '.pathlevel [advance]' }),
  def('pathleaderboard', C, 'Pathway leaderboard', async c => { const b = (await board(c.env, 'pathway', 10))!; return T(box('ᴘᴀᴛʜ ʟʙ', b.rows.length ? b.rows.map((r, i) => `${medal(i)} ${r.name} — stage ${Math.floor(r.value / 1e6) + 1}, ${fmt(r.value % 1e6)} XP`) : ['Nobody yet.'])); }, { perm: 'public' }),
  def('affinity', C, 'Your elemental affinity', async c => { const { p } = await me(c); return T(`✨ Affinity: ${p.affinity || 'None'}\n(.affinities to list, .setaffinity <name> — first one free, then 5,000 BTG)`); }),
  def('affinities', C, 'All affinities', async () => T(box('ᴀꜰꜰɪɴɪᴛɪᴇꜱ', [AFFINITIES.join(', '), 'Fire>Wind>Earth>Lightning>Water>Fire · Shadow↔Light +15%'])), { perm: 'public' }),
  def('setaffinity', C, 'Choose an affinity', async c => {
    const pr = await me(c); const a = AFFINITIES.find(x => x.toLowerCase() === (c.args[0] || '').toLowerCase()); if (!a) fail('Choose one of: ' + AFFINITIES.join(', '));
    if (pr.p.affinity) await debit(c.env, c.user.id, 5000, 'affinity:change', { idem: `aff:${c.user.id}:${c.env.now}` }); await c.env.q.run('UPDATE players SET affinity=? WHERE user_id=?', [a, c.user.id]); return T(`✨ Affinity set: ${a}`);
  }),
  def('class', C, 'Your class (or choose one)', async c => {
    const pr = await me(c); const w = (c.args[0] || '').toLowerCase(); if (!w) return T(`🩸 Class: ${pr.p.class ? CLASSES[pr.p.class].name : '—'}\nChoose with .class <name> (first free, then 10,000 BTG). See .classes`);
    if (!CLASSES[w]) fail('Unknown class. See .classes'); if (pr.p.class) await debit(c.env, c.user.id, 10000, 'class:change', { idem: `cls:${c.user.id}:${c.env.now}` });
    await c.env.q.run('UPDATE players SET class=? WHERE user_id=?', [w, c.user.id]); return T(`🩸 You are now a ${CLASSES[w].name}.`);
  }),
  def('classes', C, 'All classes', async () => T(box('ᴄʟᴀꜱꜱᴇꜱ', Object.entries(CLASSES).map(([k, v]) => `${v.name} (${k}) — ${v.desc}`))), { perm: 'public' }),
  def('race', C, 'Your race', async c => { const { p } = await me(c); const r = RACES[p.race]; return T(box('ʀᴀᴄᴇ', [`🧬 ${r.name}`, r.desc, 'Mods: ' + Object.entries(r.mods).map(([k, v]) => `${k} x${v}`).join(', ')])); }),
  def('upgradeskill', C, 'Spend skill points to rank up a learned skill', async c => {
    const pr = await me(c); const q = c.text.toLowerCase().replace(/[^a-z]/g, ''); const rows = await c.env.q.all('SELECT * FROM learned_skills WHERE user_id=?', [c.user.id]); const row = rows.find(r => SKILLS[r.skill_id]?.cmd === q || SKILLS[r.skill_id]?.name.toLowerCase().replace(/[^a-z]/g, '') === q);
    if (!row) fail('Learn the skill first (.<authority>learn <skill>). Usage: .upgradeskill <skill>'); if (row.rank >= 5) fail('Skill is at max rank (5).');
    const cost = row.rank; const n = await c.env.q.run('UPDATE players SET skill_points=skill_points-? WHERE user_id=? AND skill_points>=?', [cost, c.user.id, cost]); if (!n) fail(`Needs ${cost} skill point(s).`);
    await c.env.q.run('UPDATE learned_skills SET rank=rank+1 WHERE user_id=? AND skill_id=?', [c.user.id, row.skill_id]); return T(`⬆️ ${SKILLS[row.skill_id].name} is now rank ${row.rank + 1} (+12% power per rank).`);
  }),
  def('allocate', C, 'Spend stat points: .allocate <atk|def|spd|hp|mana> <n>', async c => {
    await me(c); const st = (c.args[0] || '').toLowerCase(); const n = Math.floor(Number(c.args[1] || 1)); if (!['atk', 'def', 'spd', 'hp', 'mana'].includes(st) || !(n > 0)) fail('Usage: .allocate <atk|def|spd|hp|mana> <n>');
    const k = await c.env.q.run(`UPDATE players SET stat_points=stat_points-?, alloc_${st}=alloc_${st}+? WHERE user_id=? AND stat_points>=?`, [n, n, c.user.id, n]); if (!k) fail('Not enough stat points (3 per level).');
    return T(`🧩 +${n} ${st.toUpperCase()} allocated (atk/def +2, spd +1, hp +10, mana +5 per point).`);
  }),
  def('mana', C, 'Your HP and mana', async c => { const pr = await me(c); return T(box('ᴍᴀɴᴀ', [`❤️ HP ${fmt(pr.p.hp)}/${fmt(pr.stats.maxHp)}`, `💠 Mana ${fmt(pr.p.mana)}/${fmt(pr.stats.maxMana)}`, 'Regen: 2% HP and 3% mana per minute. .rest refills.'])); }),
  def('rest', C, 'Fully restore HP and mana (15 min cooldown)', async c => { const pr = await me(c); await needCd(c.env, c.user.id, 'rest', 15 * 60e3, 'Rest'); await saveVitals(c.env, c.user.id, pr.stats.maxHp, pr.stats.maxMana); return T('🛌 You rest and recover fully.'); }),
  def('power', C, 'Your power rating', async c => { const pr = await me(c); const s = pr.stats; return T(box('ᴘᴏᴡᴇʀ', [`⚡ ${fmt(s.power)}`, `ATK ${fmt(s.atk)} · DEF ${fmt(s.def)} · SPD ${fmt(s.spd)}`, `HP ${fmt(s.maxHp)} · Mana ${fmt(s.maxMana)} · Army ${fmt(pr.p.army)}`])); }),
  def('news', C, 'Latest announcements', async c => { const r = await c.env.q.all("SELECT title,body,created_at FROM news WHERE kind='news' ORDER BY created_at DESC LIMIT 5"); return T(box('ɴᴇᴡs', r.length ? r.flatMap(x => [`📰 ${x.title} (${dateFmt(Number(x.created_at))})`, `   ${x.body}`]) : ['No news yet.'])); }, { perm: 'public' }),
];
