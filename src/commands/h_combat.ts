import { def, box, me, T, target, targetPlayerId, nameOf, fail, type Command, type Ctx, type Result } from './kit.ts';
import * as B from '../engine/battles.ts';
import { bars, battleCard } from '../engine/combat.ts';
import { getProfile, grantXp, earn } from '../engine/players.ts';
import { needCd, takeCd, debit, track, alert, cdLeft } from '../engine/core.ts';
import { DUNGEONS, GATE_RANKS } from '../data/content.ts';
import { ITEMS, GATHER } from '../data/items.ts';
import { LOCATIONS, xpNeeded } from '../data/world.ts';
import { fmt, hashNum, seeded, pick, weighted, dayKey, dur } from '../core/util.ts';
import { board, medal } from '../engine/leaderboards.ts';
const C = 'combat system';
const HELP = '.punch .kick .slash .charge .counter .parry .dodge .block .ultimate .finish .skill <n>';
export function renderBattle(res: { log: string[]; state: any; over: boolean; summary?: string[] }, viewer?: string): string {
  return battleCard({ ...res.state, over: res.over || res.state.over }, { summary: res.summary });
}
const art = (s: any, over?: boolean) => (over || s.turn <= 1) ? { image: { asset: 'combat-manga' } } : {};
export async function doAct(c: Ctx, type: string, extra: any = {}): Promise<Result> {
  await me(c); const tgt = c.args.find(a => !/^\d+$/.test(a)) ?? c.mentions[0]?.name;
  const res = await B.battleAct(c.env, c.user.id, { type, target: extra.target ?? (typeof tgt === 'string' ? tgt : undefined), ...extra });
  return { ...T(renderBattle(res)), ...art(res.state, res.over) };
}
const act = (name: string, desc: string): Command => def(name, C, desc, c => doAct(c, name));
async function startFight(c: Ctx, spec: B.PveSpec, cdKey: string, cdMs: number): Promise<Result> {
  const pr = await me(c); await needCd(c.env, c.user.id, cdKey, cdMs, spec.mode);
  if (spec.fee) await debit(c.env, c.user.id, spec.fee, 'dungeon:fee', { idem: `fee:${c.user.id}:${c.env.now}` });
  const r = await B.startPve(c.env, c.user.id, spec);
  return { ...T(battleCard(r.state, { title: String(spec.name).toUpperCase() })), ...art(r.state) };
}
const gatesFor = (c: Ctx, L: number, uid: string) => {
  const r = seeded(hashNum(dayKey(c.env.now) + uid)); const base = Math.min(GATE_RANKS.length - 1, Math.floor(L / 25));
  return [0, 1, 2].map(i => { const idx = Math.max(0, Math.min(GATE_RANKS.length - 1, base + Math.round(r() * 2 - 1) + (i === 2 ? 1 : 0))); const [rank, mult, rw] = GATE_RANKS[idx]; return { id: 'g' + (i + 1), rank, mult, rw }; });
};
export const combat: Command[] = [
  def('fight', C, 'Fight a monster (turn-based)', c => startFight(c, { mode: 'fight', name: 'Monster Hunt', waves: 2, mult: 1, rewardMult: 1 }, 'fight', 20e3), { aliases: [] }),
  def('pvp', C, 'Challenge a player to a ranked duel', async c => pvpInvite(c, 'pvp'), { usage: '.pvp @user' }),
  def('duel', C, 'Challenge a player to a duel', async c => pvpInvite(c, 'duel'), { usage: '.duel @user' }),
  def('pvp4', C, 'Four-player free-for-all lobby (join/start)', async c => ffa(c), { usage: '.pvp4 [start]' }),
  def('p', C, 'Short for .pvp', async c => pvpInvite(c, 'pvp'), { usage: '.p @user' }),
  def('p4', C, 'Short for .pvp4', async c => ffa(c), { usage: '.p4 [start]' }),
  def('ffa', C, 'Free-for-all (same as .pvp4)', async c => ffa(c), { usage: '.ffa [start]' }),
  def('pvpstats', C, 'PvP rating and record', async c => { const id = c.mentions.length || c.flags.user ? await targetPlayerId(c, true) : (await me(c), c.user.id); const pr = (await getProfile(c.env, id))!; return T(box('ᴘᴠᴘ ꜱᴛᴀᴛꜱ', [`👤 ${pr.p.name}`, `📊 Rating: ${pr.p.pvp_rating}`, `🏆 PvP wins: ${pr.p.pvp_wins} · 💀 losses: ${pr.p.pvp_losses}`, `⚔️ Total W/L: ${pr.p.wins}/${pr.p.losses}`])); }),
  def('pvprecord', C, 'Your last battles', async c => { await me(c); const h = await B.history(c.env, c.user.id, 10); return T(box('ʙᴀᴛᴛʟᴇ ʜɪꜱᴛᴏʀʏ', h.length ? h.map(x => `${x.result === 'win' ? '🏆' : x.result === 'loss' ? '💀' : '🤝'} ${x.kind} vs ${x.vs || '—'}${x.delta ? ` (${x.delta > 0 ? '+' : ''}${x.delta})` : ''}`) : ['No finished battles yet.'])); }),
  def('pvplb', C, 'PvP leaderboard', async c => { const b = (await board(c.env, 'pvp', 10))!; return T(box('ᴘᴠᴘ ʟʙ', b.rows.length ? b.rows.map((r, i) => `${medal(i)} ${r.name} — ${r.value}`) : ['No ranked fights yet.'])); }, { perm: 'public' }),
  def('pvptop', C, 'PvP top players', async c => { const b = (await board(c.env, 'pvp', 10))!; return T(box('ᴘᴠᴘ ᴛᴏᴘ', b.rows.length ? b.rows.map((r, i) => `${medal(i)} ${r.name} — ${r.value}`) : ['No ranked fights yet.'])); }, { perm: 'public' }),
  def('accept', C, 'Accept a duel invitation', async c => { await me(c); const r = await B.accept(c.env, c.user.id); return { ...T(battleCard(r.state, { events: 1 })), ...art(r.state) }; }),
  def('decline', C, 'Decline a duel invitation', async c => { await me(c); const f = await B.decline(c.env, c.user.id); return T(`🚫 You declined ${await nameOf(c, f)}'s duel.`); }),
  def('forfeit', C, 'Forfeit your current battle', async c => { await me(c); const r = await B.forfeitBattle(c.env, c.user.id); return T(`🏳️ You forfeited.\n${r.summary.join('\n')}`); }),
  def('retreat', C, 'Flee a monster battle (no rewards, no penalty)', async c => { await me(c); const r = await B.forfeitBattle(c.env, c.user.id, true); return T(r.summary.join('\n')); }),
  def('fightstatus', C, 'Show your current battle', async c => { await me(c); const b = await B.activeBattle(c.env, c.user.id); if (!b) { const p = await B.pendingFor(c.env, c.user.id); return T(p ? '📨 You have a pending invitation: .accept or .decline' : 'You are not in a battle.'); } return T(battleCard(b.state, { events: 3 })); }),
  act('punch', 'Basic attack (restores a little mana)'), act('kick', 'Stronger attack (5% mana) — in a group, admins can also .kick @user to remove a member'), act('slash', 'Heavy attack (10% mana)'), act('charge', 'Next attack deals double damage'),
  act('counter', 'Stance: take half damage and reflect 70%'), def('ultimate', C, 'Ultimate attack (Stand ability if equipped)', c => doAct(c, 'ultimate')), act('finish', 'Finishing blow when the foe is under 25% HP'),
  act('parry', 'Stance: chance to negate a hit and stun the attacker'), act('dodge', 'Stance: chance to avoid the next attack'), act('block', 'Stance: take 60% less damage, restore mana'),
  def('dungeons', C, 'List dungeons', async c => { const pr = await me(c); return T(box('ᴅᴜɴɢᴇᴏɴꜱ', DUNGEONS.map(d => `${Number(pr.p.level) >= d.minLevel ? '✅' : '🔒'} [${d.rank}] ${d.name} (${d.id}) — Lv${d.minLevel}+ · ${d.waves} waves + ${d.boss} · fee ${fmt(d.fee)}`).concat(['.dungeon <id> for info · .enter <id> to go in', '.buydungeon <id> buys a permanent pass (no fee).']))); }),
  def('dungeon', C, 'Dungeon info', async c => { const d = DUNGEONS.find(x => x.id === (c.args[0] || '').toLowerCase()); if (!d) fail('Usage: .dungeon <id>  (see .dungeons)'); return T(box(d.name.toUpperCase(), [`Rank ${d.rank} · min level ${d.minLevel}`, `Waves: ${d.waves} (boss: ${d.boss})`, `Entry fee: ${fmt(d.fee)} BTG (or a pass)`, `Difficulty x${d.mult} · rewards scale with waves`, 'Cooldown: 20 min'])); }),
  def('enter', C, 'Enter a dungeon or gate: .enter <dungeon-id|g1|g2|g3>', async c => {
    const pr = await me(c); const w = (c.args[0] || '').toLowerCase(); const L = Number(pr.p.level);
    const g = gatesFor(c, L, c.user.id).find(x => x.id === w);
    if (g) return startFight(c, { mode: 'gate', name: `Rank ${g.rank} Gate`, waves: 3, mult: g.mult, rewardMult: g.rw, boss: `Gate Boss [${g.rank}]` }, 'dungeon', 20 * 60e3);
    const d = DUNGEONS.find(x => x.id === w); if (!d) fail('Usage: .enter <dungeon-id|g1|g2|g3>  (see .dungeons / .gates)'); if (L < d.minLevel) fail(`Requires level ${d.minLevel}.`);
    const pass = await c.env.q.get('SELECT qty FROM inventory WHERE user_id=? AND item_id=? AND qty>0', [c.user.id, 'pass:' + d.id]);
    return startFight(c, { mode: 'dungeon', name: d.name, waves: d.waves, mult: d.mult, rewardMult: d.mult * 1.2, boss: d.boss, ref: d.id, fee: pass ? 0 : d.fee }, 'dungeon', 20 * 60e3);
  }),
  def('raid', C, 'Raid a world boss (1h cooldown, big rewards)', c => startFight(c, { mode: 'raid', name: 'Raid Boss', waves: 1, mult: 1.1, rewardMult: 3, boss: 'Calamity Beast' }, 'raid', 3600e3)),
  def('survival', C, 'Endless waves — survive as long as you can', c => startFight(c, { mode: 'survival', name: 'Survival', waves: null, mult: 0.9, rewardMult: 0.5 }, 'survival', 30 * 60e3)),
  def('tower', C, 'Climb the tower one floor at a time', async c => { const pr = await me(c); const fl = Number(pr.p.tower_floor) + 1; return startFight(c, { mode: 'tower', name: `Tower Floor ${fl}`, waves: 1, mult: 1 + 0.05 * fl, rewardMult: 1 + 0.1 * fl, floor: fl, boss: fl % 5 === 0 ? `Floor ${fl} Guardian` : undefined }, 'tower', 5 * 60e3); }),
  def('explore', C, 'Explore your zone for loot or trouble (10 min)', async c => {
    const pr = await me(c); await needCd(c.env, c.user.id, 'explore', 10 * 60e3, 'Explore'); const L = Number(pr.p.level); const loc = LOCATIONS[pr.p.location]; const bias = loc.bias.explore ?? 1; const r = c.env.rng();
    if (r < 0.2) { if (await B.busy(c.env, c.user.id)) return T('🌲 You find tracks, but you are already in a battle.'); const f = await B.startPve(c.env, c.user.id, { mode: 'fight', name: 'Ambush', waves: 1, mult: 1, rewardMult: 1.2 }); return T(`🐺 Ambush while exploring ${loc.name}!\n\n${bars(f.state)}\n\n➡️ ${HELP}`); }
    if (r < 0.6) { const b = await earn(c.env, c.user.id, Math.round((150 + 40 * L) * bias * (0.6 + c.env.rng())), 'explore'); await track(c.env, c.user.id, 'work'); return T(`🧭 You found a hidden cache in ${loc.name}: +${fmt(b)} BTG`); }
    const [id] = weighted(c.env.rng, GATHER.dig, x => x[1]); await c.env.q.run('INSERT INTO inventory(user_id,item_id,qty) VALUES(?,?,1) ON CONFLICT(user_id,item_id) DO UPDATE SET qty=inventory.qty+1', [c.user.id, id]);
    const xp = await grantXp(c.env, c.user.id, Math.round(xpNeeded(L) * 0.015)); return T(`🧭 You discovered ${ITEMS[id].emoji} ${ITEMS[id].name}! +${fmt(xp)} XP`);
  }),
  def('gates', C, "Today's gates", async c => { const pr = await me(c); return T(box('ɢᴀᴛᴇꜱ', gatesFor(c, Number(pr.p.level), c.user.id).map(g => `🌀 ${g.id}: Rank ${g.rank} Gate — x${g.mult} difficulty, x${g.rw} rewards`).concat(['Enter with .enter g1 / g2 / g3 (20 min cooldown). Gates rotate daily.']))); }),
];
async function pvpInvite(c: Ctx, kind: string): Promise<Result> {
  await me(c); const id = await targetPlayerId(c, false); const id2 = await B.invite(c.env, c.user.id, id, kind);
  return { text: `⚔️ ${c.senderName} challenges ${await nameOf(c, id)} to a ${kind === 'pvp' ? 'ranked ' : ''}duel!\nThey have 5 minutes: .accept or .decline`, mentions: c.mentions.map(m => m.jid!).filter(Boolean) };
}
async function ffa(c: Ctx): Promise<Result> {
  await me(c); const r = await B.ffaJoin(c.env, c.user.id, (c.args[0] || '').toLowerCase() === 'start');
  if (r.started) return { ...T(battleCard(r.state!, { events: 1 })), ...art(r.state!) };
  return T(`🏟️ FFA lobby: ${r.members.length}/4 joined. Others type .pvp4 to join. Host: .pvp4 start (min 3). Lobby expires in 5 minutes.`);
}
