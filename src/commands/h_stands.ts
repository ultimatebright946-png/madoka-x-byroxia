import { def, box, me, T, fail, type Command, type Ctx } from './kit.ts';
import { STANDS, RARITY_WEIGHT, RARITY_EMOJI, STAND_PRICE } from '../data/collectibles.ts';
import { debit, tx, counter, track } from '../engine/core.ts';
import { takeItem, addItem } from '../engine/items.ts';
import { credit } from '../engine/core.ts';
import { uid, weighted, fmt } from '../core/util.ts';
const S = 'stands';
const PITY = 15;
async function rollStand(c: Ctx) {
  const uidv = c.user.id; const owned = new Set((await c.env.q.all('SELECT stand_id FROM player_stands WHERE user_id=?', [uidv])).map(r => r.stand_id));
  const pity = Number((await c.env.q.get("SELECT value FROM counters WHERE user_id=? AND period='all' AND key='standpity'", [uidv]))?.value ?? 0);
  let pool = STANDS; const forced = pity + 1 >= PITY; const pick = () => weighted(c.env.rng, forced ? pool.filter(s => ['epic', 'legendary', 'mythic'].includes(s.rarity)) : pool, s => RARITY_WEIGHT[s.rarity]);
  const st = pick(); const isHigh = ['epic', 'legendary', 'mythic'].includes(st.rarity);
  await c.env.q.run("INSERT INTO counters(user_id,period,key,value) VALUES(?,?,?,?) ON CONFLICT(user_id,period,key) DO UPDATE SET value=?", [uidv, 'all', 'standpity', isHigh ? 0 : pity + 1, isHigh ? 0 : pity + 1]);
  const dupe = owned.has(st.id);
  if (dupe) { const row = await c.env.q.get('SELECT id,level FROM player_stands WHERE user_id=? AND stand_id=?', [uidv, st.id]); if (Number(row!.level) < 10) { await c.env.q.run('UPDATE player_stands SET level=level+1 WHERE id=?', [row!.id]); return { st, text: `Duplicate! ${st.name} rose to level ${Number(row!.level) + 1}.` }; } const back = 5000; await credit(c.env, uidv, back, 'stand:dupe'); return { st, text: `Duplicate at max level — converted to ${fmt(back)} BTG.` }; }
  await c.env.q.run('INSERT INTO player_stands(id,user_id,stand_id,level,equipped,acquired_at) VALUES(?,?,?,?,?,?)', [uid(), uidv, st.id, 1, owned.size === 0 ? 1 : 0, c.env.now]);
  return { st, text: owned.size === 0 ? 'Awakened and equipped!' : 'Added to your collection. Equip with .mystand <name>' };
}
const show = (st: any, text: string) => box('sᴛᴀɴᴅ', [`${RARITY_EMOJI[st.rarity]} ${st.name} (${st.rarity})`, `✦ ${st.ability_name}: ${st.ability_desc}`, `PWR ${st.power} SPD ${st.speed} RNG ${st.range_} DUR ${st.durability} PRC ${st.precision_} POT ${st.potential}`, text]);
export const stands: Command[] = [
  def('stands', S, 'All stands & odds', async c => { const tot = Object.values(RARITY_WEIGHT).reduce((a, b) => a + b, 0); return T(box('sᴛᴀɴᴅꜱ', [...Object.entries(RARITY_WEIGHT).map(([r, w]) => `${RARITY_EMOJI[r]} ${r}: ${(w / tot * 100).toFixed(1)}%`), `Pity: an epic+ is guaranteed within ${PITY} rolls.`, '', ...STANDS.map(s => `${RARITY_EMOJI[s.rarity]} ${s.name} — ${s.ability_name}`), '', `Serum ${fmt(STAND_PRICE.serum)} BTG: .buyserum · .drink`])); }, { perm: 'public' }),
  def('buyserum', S, 'Buy a Stand Serum', async c => { await me(c); await tx(c.env, async e => { await debit(e, c.user.id, STAND_PRICE.serum, 'stand:serum', { idem: c.msgId && 'serum:' + c.msgId }); await addItem(e, c.user.id, 'stand_serum', 1); }); return T(`💉 Serum bought for ${fmt(STAND_PRICE.serum)} BTG. Use .drink`); }),
  def('drink', S, 'Drink a Stand Serum', async c => { await me(c); return tx(c.env, async e => { await takeItem(e, c.user.id, 'stand_serum', 1); const r = await rollStand({ ...c, env: e }); await track(e, c.user.id, 'stand'); return { text: show(r.st, r.text), image: { asset: r.st.art } }; }); }),
  def('mysterybox', S, 'Mystery Box (stand roll, 10,000 BTG)', async c => { await me(c); return tx(c.env, async e => { await debit(e, c.user.id, STAND_PRICE.box, 'stand:box', { idem: c.msgId && 'box:' + c.msgId }); const r = await rollStand({ ...c, env: e }); return { text: show(r.st, r.text) + `\nOdds & pity listed in .stands`, image: { asset: r.st.art } }; }); }),
  def('mystand', S, 'Your stands / equip one: .mystand <name>', async c => {
    await me(c); const rows = await c.env.q.all('SELECT stand_id,level,equipped FROM player_stands WHERE user_id=? ORDER BY acquired_at', [c.user.id]); const q = c.args.join(' ').toLowerCase();
    if (q) { const d = STANDS.find(s => s.name.toLowerCase().includes(q) || s.id === q); const own = d && rows.find(r => r.stand_id === d.id); if (!own) fail('You do not own that stand.'); await c.env.q.run('UPDATE player_stands SET equipped=CASE WHEN stand_id=? THEN 1 ELSE 0 END WHERE user_id=?', [d!.id, c.user.id]); return { text: show(d, `Equipped (Lv ${own.level}).`), image: { asset: d!.art } }; }
    if (!rows.length) fail('You have no stand. .buyserum then .drink');
    return T(box('ᴍʏ ꜱᴛᴀɴᴅꜱ', rows.map(r => { const d = STANDS.find(s => s.id === r.stand_id)!; return `${r.equipped ? '✅' : '▫️'} ${RARITY_EMOJI[d.rarity]} ${d.name} Lv${r.level} — ${d.ability_name}`; })));
  }),
];
