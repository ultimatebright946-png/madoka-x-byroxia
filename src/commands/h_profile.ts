import { jidOf, def, box, me, T, target, targetPlayerId, fail, ms, type Command, type Ctx } from './kit.ts';
import { getProfile, ACHIEVEMENTS, displayRank, GENDERS } from '../engine/players.ts';
import { wallet, counter } from '../engine/core.ts';
import { profileCard, hunterCard, type ProfileExtra } from './render.ts';
import { getAuth } from '../engine/authority.ts';
import { KINDS, sectionOf } from '../data/authorities.ts';
import { LOCATIONS } from '../data/world.ts';
import { RACES, xpNeeded, rankFor, RANKS, HIERARCHY } from '../data/world.ts';
import { fmt, bar, dur, dateFmt, pretty } from '../core/util.ts';
import { board, medal } from '../engine/leaderboards.ts';
import { userByJid } from '../bot/identity.ts';
import { SKILLS } from '../data/authorities.ts';
import { pathwayById } from '../data/pathways.ts';
const C = 'player profile';
const cardCount = async (c: Ctx, id: string) => Number((await c.env.q.get('SELECT COALESCE(SUM(qty),0) AS c FROM player_cards WHERE user_id=?', [id]))?.c ?? 0);
export async function profileExtra(c: Ctx, id: string, pr: any): Promise<ProfileExtra> {
  const auths: Record<string, string | null> = {}; for (const k of ['monarch', 'ruler', 'harbinger', 'messenger', 'honoured'] as const) { const a = await getAuth(c.env, id, k); const sec = a ? sectionOf(k, a.section) : undefined; auths[k] = a ? (sec?.title || sec?.name || KINDS[k].name) : null; }
  const mr = await c.env.q.get('SELECT rank FROM hierarchy_ranks WHERE user_id=?', [id]); const pw = pathwayById(pr.p.pathway);
  const b = await c.env.q.get('SELECT border FROM card_meta WHERE user_id=?', [id]);
  return { auths, marshal: mr ? String(mr.rank) : null, pathway: pw ? `${pw.name} (${pw.stages[Math.min(pw.stages.length - 1, Number(pr.p.pathway_stage))]?.name})` : null, zone: LOCATIONS[pr.p.location]?.name ?? String(pr.p.location), border: b?.border ?? null };
}
export async function showProfile(c: Ctx, id: string) { const pr = await getProfile(c.env, id); if (!pr) fail('Player not found.'); return profileCard(pr, await cardCount(c, id), await profileExtra(c, id, pr)); }
export const profile: Command[] = [
  def('profile', C, 'Hunter profile card', async c => {
    const t = await target(c, { self: true }); let id = t?.userId; if (!id && t?.jid) id = (await userByJid(c.env, t.jid))?.id;
    if (!id) { if (t && t.name && t.name !== c.senderName) fail(`${t.name} is not a registered player.`); await me(c); id = c.user.id; }
    return { text: await showProfile(c, id!), image: { jid: await jidOf(c, t), asset: 'moon-hunter' } };
  }, { usage: '.profile [@user]' }),
  def('hunter', C, 'Your hunter battle stats', async c => { const pr = await me(c); return { text: hunterCard(pr, await cardCount(c, c.user.id)), image: { jid: c.senderJid, asset: 'moon-hunter' } }; }),
  def('stats', C, 'Detailed combat stats', async c => {
    const pr = await me(c); const s = pr.stats, p = pr.p;
    return { image: { jid: c.senderJid, asset: 'default-avatar' }, ...T(box('ꜱᴛᴀᴛꜱ', [`❤️ HP: ${fmt(p.hp)}/${fmt(s.maxHp)}`, `💠 Mana: ${fmt(p.mana)}/${fmt(s.maxMana)}`, `⚔️ ATK: ${fmt(s.atk)}`, `🛡️ DEF: ${fmt(s.def)}`, `💨 SPD: ${fmt(s.spd)}`, `🎯 Crit: ${(s.crit * 100).toFixed(1)}%`, `📈 XP bonus: x${s.xpMult.toFixed(2)} · BTG bonus: x${s.btgMult.toFixed(2)}`, `⚡ Power: ${fmt(s.power)}`, `🏆 W/L: ${p.wins}/${p.losses} · PvP ${p.pvp_rating}`, `🧩 Unspent points: ${p.stat_points} stat · ${p.skill_points} skill`])) };
  }),
  def('exp', C, 'XP progress', async c => { const { p } = await me(c); const n = xpNeeded(Number(p.level)); return T(box('ᴇxᴘ', [`Level ${p.level}`, `${fmt(p.xp)} / ${fmt(n)} XP (${(Number(p.xp) / n * 100).toFixed(1)}%)`, bar(Number(p.xp) / n * 100)])); }),
  def('rank', C, 'Your hunter rank', async c => { const pr = await me(c); const L = Number(pr.p.level); const nx = RANKS.find(r => r[0] > L); return T(box('ʀᴀɴᴋ', [`🎖️ ${displayRank(pr)}`, nx ? `Next: ${nx[1]} at level ${nx[0]}` : 'Maximum rank reached', ...RANKS.map(r => `${L >= r[0] ? '✅' : '▫️'} Lv${r[0]} ${r[1]}`)])); }),
  def('skillcheck', C, 'Your skills and points', async c => {
    const pr = await me(c); const pw = pathwayById(pr.p.pathway); const L = await c.env.q.all('SELECT skill_id,rank FROM learned_skills WHERE user_id=?', [c.user.id]);
    return T(box('sᴋɪʟʟᴄʜᴇᴄᴋ', [`Skill points: ${pr.p.skill_points}`, pw ? `Pathway skills (${pw.name}): ${pw.stages.slice(0, pr.p.pathway_stage + 1).map(s => s.skill.name).join(', ')}` : 'No pathway (.pathways)', `Authority skills: ${L.length ? L.map(l => `${SKILLS[l.skill_id]?.name ?? l.skill_id} r${l.rank}`).join(', ') : 'none learned'}`]));
  }),
  def('achievements', C, 'Achievement list', async c => { await me(c); const got = new Set((await c.env.q.all('SELECT key FROM achievements WHERE user_id=?', [c.user.id])).map(r => r.key)); return T(box('ᴀᴄʜɪᴇᴠᴇᴍᴇɴᴛꜱ', ACHIEVEMENTS.map(a => `${got.has(a.key) ? '✅' : '⬜'} ${a.name} (+${fmt(a.reward)} BTG)`))); }),
  def('balance', C, 'Wallet, bank and debt', async c => { await me(c); const w = await wallet(c.env, c.user.id); const rate = c.env.cfg.btgNgnRate; return T(box('ʙᴀʟᴀɴᴄᴇ', [`💰 Wallet: ${fmt(w.balance)} BTG`, `🏦 Bank: ${fmt(w.bank)} BTG`, `💳 Debt: ${fmt(w.debt)} BTG`, `≈ ₦${fmt(w.balance * rate)} (display only — BTG has no cash value)`])); }, { aliases: ['bal'] }),
  def('tx', C, 'Recent transactions', async c => { await me(c); const r = await c.env.q.all('SELECT delta,kind,balance_after,created_at,account FROM ledger WHERE user_id=? ORDER BY created_at DESC LIMIT 10', [c.user.id]); return T(box('ᴛʀᴀɴsᴀᴄᴛɪᴏɴs', r.length ? r.map(x => `${x.delta > 0 ? '🟢 +' : '🔴 '}${fmt(x.delta)} ${x.account} · ${x.kind}`) : ['No transactions yet.'])); }),
  def('titles', C, 'Titles you own', async c => { await me(c); const t = await c.env.q.all('SELECT title FROM player_titles WHERE user_id=?', [c.user.id]); return T(box('ᴛɪᴛʟᴇs', t.map(x => '🏷️ ' + x.title).concat(['Equip with .settitle <title>']))); }),
  def('hierarchy', C, 'Server hierarchy', async c => {
    const rows = await c.env.q.all('SELECT h.rank,p.name FROM hierarchy_ranks h JOIN players p ON p.user_id=h.user_id'); const owners = await c.env.q.all("SELECT p.name FROM users u JOIN players p ON p.user_id=u.id WHERE u.role='owner'");
    return T(box('ʜɪᴇʀᴀʀᴄʜʏ', [`👑 Creator: ${owners.map(o => o.name).join(', ') || '—'}`, ...HIERARCHY.slice(1).map(r => `🎖️ ${pretty(r)}: ${rows.filter(x => x.rank === r).map(x => x.name).join(', ') || '—'}`)]));
  }),
  def('title', C, 'Your active title', async c => { const { p } = await me(c); return T(`🏷️ Active title: ${p.title || 'Hunter'}`); }),
  def('settitle', C, 'Equip a title you own', async c => {
    await me(c); const want = c.text.toLowerCase(); const t = await c.env.q.all('SELECT title FROM player_titles WHERE user_id=?', [c.user.id]); const hit = t.find(x => x.title.toLowerCase() === want); if (!hit) fail('You do not own that title. See .titles');
    await c.env.q.run('UPDATE players SET title=? WHERE user_id=?', [hit.title, c.user.id]); await c.env.q.run("INSERT INTO audit_logs(id,actor_id,action,target,created_at) VALUES(?,?,?,?,?)", [crypto.randomUUID(), c.user.id, 'title:set', hit.title, c.env.now]); return T(`🏷️ Title set: ${hit.title}`);
  }),
  def('country', C, 'Your country', async c => { const { p } = await me(c); return T(`🌍 Country: ${p.country || 'not set (.setcountry <name>)'}`); }),
  def('setcountry', C, 'Set your country', async c => { await me(c); const v = c.text.trim().slice(0, 24); if (v.length < 2) fail('Usage: .setcountry <name>'); await c.env.q.run('UPDATE players SET country=? WHERE user_id=?', [v, c.user.id]); return T(`🌍 Country set to ${v}`); }),
  def('nationalboard', C, 'Countries ranked by total player level', async c => { const r = await c.env.q.all('SELECT country, SUM(level) AS v, COUNT(*) AS n FROM players WHERE country IS NOT NULL GROUP BY country ORDER BY v DESC LIMIT 10'); return T(box('ɴᴀᴛɪᴏɴᴀʟ ʙᴏᴀʀᴅ', r.length ? r.map((x, i) => `${medal(i)} ${x.country} — ${fmt(x.v)} levels (${x.n} players)`) : ['No countries set yet. Use .setcountry'])); }),
  def('gender', C, 'Show or change your gender', async c => {
    const { p } = await me(c); if (!c.args[0]) return T(`⚧ Registered gender: ${p.gender}`); const g = GENDERS[c.args[0].toLowerCase()]; if (!g) fail('Use male, female or other.');
    if (p.soulmate) fail('Break your soulmate bond first (.smbreak) before changing gender.'); await c.env.q.run('UPDATE players SET gender=? WHERE user_id=?', [g, c.user.id]); return T(`⚧ Gender set to ${g}.`);
  }),
  def('wrapped', C, 'Your activity summary', async c => {
    const pr = await me(c); const k = async (key: string) => fmt(await counter(c.env, c.user.id, 'all', key));
    const e = await c.env.q.get("SELECT COALESCE(SUM(delta),0) AS s FROM ledger WHERE user_id=? AND account='balance' AND delta>0", [c.user.id]);
    return T(box('ᴡʀᴀᴘᴘᴇᴅ', [`🏆 Wins: ${fmt(pr.p.wins)} · Losses: ${fmt(pr.p.losses)}`, `💰 Total BTG earned: ${fmt(e?.s)}`, `🛠️ Jobs/gathers: ${await k('work')}`, `✨ Skills cast: ${await k('cast')}`, `🎮 Mini-games: ${await k('game')}`, `🏰 Dungeon clears: ${pr.p.dungeon_clears}`, `🗼 Tower floor: ${pr.p.tower_floor}`, `📅 Playing since ${dateFmt(Number(pr.p.joined_at))}`]));
  }),
];
