import { def, box, me, T, fail, nameOf, targetPlayerId, type Command, type Ctx } from './kit.ts';
import { ITEMS, GATHER, itemByName, slotOf } from '../data/items.ts';
import { CARDS, RARITY_EMOJI, RARITY_WEIGHT, CARD_SELL } from '../data/collectibles.ts';
import { bag, buyItem, sellItem, equip, findItem, takeItem, addItem, gatherLoot } from '../engine/items.ts';
import { tx, debit, credit, needCd, setBuff, track } from '../engine/core.ts';
import { grantXp, getProfile, saveVitals } from '../engine/players.ts';
import { xpNeeded } from '../data/world.ts';
import { fmt, weighted, parseAmount } from '../core/util.ts';
const S = 'items & gear';
const CARD_PACK = 3000;
const it = (id: string) => ITEMS[id] ?? { name: id.replace(/^pass:/, '🎫 pass: '), emoji: '🎫', type: 'pass', rarity: '-' } as any;
const list = async (c: Ctx, types?: string[]) => { const rows = (await bag(c.env, c.user.id)).filter(r => !types || types.includes(it(r.item_id).type)); return rows.map(r => `${it(r.item_id).emoji} ${it(r.item_id).name} x${fmt(r.qty)}`); };
const shopList = (types: string[]) => Object.values(ITEMS).filter(i => i.shop && types.includes(i.type)).map(i => `${i.emoji} ${i.name} — ${fmt(i.price)} BTG${i.stats ? ' ' + Object.entries(i.stats).map(([k, v]) => `${k}+${v}`).join(' ') : ''} (${i.rarity})`);
export const items: Command[] = [
  def('inventory', S, 'Your inventory', async c => { await me(c); const l = await list(c); return T(box('ɪɴᴠᴇɴᴛᴏʀʏ', l.length ? l : ['Empty. See .shop'])); }),
  def('equipment', S, 'What you wear', async c => { await me(c); const r = await c.env.q.all('SELECT slot,item_id,level FROM equipment WHERE user_id=?', [c.user.id]); return T(box('ᴇǫᴜɪᴘᴍᴇɴᴛ', ['weapon', 'armor', 'accessory'].map(s => { const e = r.find(x => x.slot === s); return `${s}: ${e ? `${it(e.item_id).emoji} ${it(e.item_id).name}${e.level ? ' +' + e.level : ''}` : '—'}`; }))); }),
  def('weapons', S, 'Weapons for sale / owned', async c => { const own = c.user ? await list(c, ['weapon']) : []; return T(box('ᴡᴇᴀᴘᴏɴꜱ', [...shopList(['weapon']), own.length ? '— Owned —' : '', ...own, 'Buy: .buyweapon <name> · Equip: .equipweapon <name>'])); }, { perm: 'public' }),
  def('buyweapon', S, 'Buy a weapon', async c => { await me(c); const w = findItem(c.args.join(' '), ['weapon']); const cost = await buyItem(c.env, c.user.id, w, 1, 'weapon'); return T(`⚔️ Bought ${w.emoji} ${w.name} for ${fmt(cost)} BTG.`); }),
  def('equipweapon', S, 'Equip a weapon', async c => { await me(c); const w = findItem(c.args.join(' '), ['weapon']); await equip(c.env, c.user.id, w); return T(`✅ Equipped ${w.emoji} ${w.name}.`); }),
  def('sellweapon', S, 'Sell a weapon', async c => { await me(c); const w = findItem(c.args.join(' '), ['weapon']); const g = await sellItem(c.env, c.user.id, w, 1); return T(`💰 Sold ${w.name} for ${fmt(g)} BTG.`); }),
  def('shop', S, 'The shop', async c => T(box('ꜱʜᴏᴘ', [...shopList(['consumable']), '— Gear —', ...shopList(['armor', 'accessory']), 'Weapons: .weapons · Buy: .buyitem <name> [qty]'])), { perm: 'public' }),
  def('buyitem', S, 'Buy an item', async c => { await me(c); const qty = /^\d+$/.test(c.args[c.args.length - 1] || '') && c.args.length > 1 ? Number(c.args.pop()) : 1; const w = findItem(c.args.join(' ')); const cost = await buyItem(c.env, c.user.id, w, qty); return T(`🛒 Bought ${qty}x ${w.emoji} ${w.name} for ${fmt(cost)} BTG.`); }),
  def('use', S, 'Use a consumable', async c => {
    const pr = await me(c); const w = findItem(c.args.join(' '), ['consumable']); if (!w.use) fail(`${w.name} cannot be used directly.`); if (w.use.serum) return c.reg.get('drink').run(c);
    await tx(c.env, async e => { await takeItem(e, c.user.id, w.id, 1); const st = pr.stats; if (w.use!.hp) await saveVitals(e, c.user.id, Math.min(st.maxHp, pr.p.hp + st.maxHp * w.use!.hp), pr.p.mana); if (w.use!.mana) await saveVitals(e, c.user.id, pr.p.hp, Math.min(st.maxMana, pr.p.mana + st.maxMana * w.use!.mana)); if (w.use!.xp) await grantXp(e, c.user.id, Math.round(xpNeeded(Number(pr.p.level)) * w.use!.xp), { raw: true }); if (w.use!.buff) await setBuff(e, c.user.id, w.use!.buff[0], w.use!.buff[1], w.use!.buff[2]); if (w.use!.pet) { if (!pr.p.pet) fail('You have no pet.'); await e.q.run('UPDATE players SET pet_fed_at=? WHERE user_id=?', [e.now, c.user.id]); } });
    return T(`✨ Used ${w.emoji} ${w.name}.`);
  }),
  def('minerals', S, 'Your minerals', async c => { await me(c); const l = await list(c, ['mineral']); return T(box('ᴍɪɴᴇʀᴀʟꜱ', l.length ? l : ['None. Try .mine or .dig'])); }),
  def('dig', S, 'Dig for relics (6 min)', async c => { const pr = await me(c); await needCd(c.env, c.user.id, 'dig', 360e3, 'Digging'); const id = gatherLoot(c.env.rng, GATHER.dig as any); await addItem(c.env, c.user.id, id, 1); await grantXp(c.env, c.user.id, Math.round(xpNeeded(Number(pr.p.level)) * 0.01)); return T(`⛏️ You dug up ${it(id).emoji} ${it(id).name}!`); }),
  def('sell', S, 'Sell items: .sell <item> [qty|all]', async c => { await me(c); const last = c.args[c.args.length - 1] || ''; const hasQty = c.args.length > 1 && (/^\d+$/.test(last) || last === 'all'); const w = findItem((hasQty ? c.args.slice(0, -1) : c.args).join(' ')); const have = Number((await c.env.q.get('SELECT qty FROM inventory WHERE user_id=? AND item_id=?', [c.user.id, w.id]))?.qty ?? 0); const qty = hasQty ? (last === 'all' ? have : Number(last)) : 1; if (qty < 1) fail('You have none.'); const g = await sellItem(c.env, c.user.id, w, qty); return T(`💰 Sold ${qty}x ${w.name} for ${fmt(g)} BTG.`); }),
  def('forge', S, 'Forge: upgrade an owned/equipped gear piece (+1 to +10)', async c => {
    await me(c); const w = findItem(c.args.join(' '), ['weapon', 'armor', 'accessory']); const slot = slotOf(w)!; const eq = await c.env.q.get('SELECT level FROM equipment WHERE user_id=? AND slot=? AND item_id=?', [c.user.id, slot, w.id]); if (!eq) fail('Equip it first, then forge it.');
    const lv = Number(eq.level); if (lv >= 10) fail('Already at +10.'); const cost = Math.round(w.price * 0.2 * (lv + 1)), ore = 2 + lv; await tx(c.env, async e => { await debit(e, c.user.id, cost, 'forge'); await takeItem(e, c.user.id, 'iron_ore', ore); await e.q.run('UPDATE equipment SET level=level+1 WHERE user_id=? AND slot=?', [c.user.id, slot]); });
    return T(`🔨 ${w.name} is now +${lv + 1}! (cost ${fmt(cost)} BTG + ${ore} Iron Ore)`);
  }),
  def('gear', S, 'Equip armor/accessory: .gear <name>', async c => { await me(c); if (!c.args.length) return c.reg.get('equipment').run(c); const w = findItem(c.args.join(' '), ['weapon', 'armor', 'accessory']); const slot = await equip(c.env, c.user.id, w); return T(`✅ Equipped ${w.name} (${slot}).`); }),
  def('artifacts', S, 'Your artifacts', async c => { await me(c); const l = await list(c, ['artifact']); return T(box('ᴀʀᴛɪꜰᴀᴄᴛꜱ', l.length ? l : ['None. Try .dig'])); }),
  def('unequip', S, 'Unequip a slot', async c => { await me(c); const slot = (c.args[0] || '').toLowerCase(); if (!['weapon', 'armor', 'accessory'].includes(slot)) fail('Usage: .unequip <weapon|armor|accessory>'); await tx(c.env, async e => { const cur = await e.q.get('SELECT item_id FROM equipment WHERE user_id=? AND slot=?', [c.user.id, slot]); if (!cur) fail('Nothing equipped there.'); await e.q.run('DELETE FROM equipment WHERE user_id=? AND slot=?', [c.user.id, slot]); await addItem(e, c.user.id, cur.item_id, 1); }); return T(`🎒 Unequipped ${slot}.`); }),
  def('viewonce', S, 'Reply to a view-once media to reveal it (WhatsApp only)', async c => { if (!c.quotedMedia) fail('Reply to a view-once image/video with .viewonce'); return { text: '👁️ Revealed.', action: 'viewonce' }; }, { perm: 'public' }),
  // cards
];
