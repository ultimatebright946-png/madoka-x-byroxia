import { def, box, me, T, fail, nameOf, targetPlayerId, type Command, type Ctx } from './kit.ts';
import { CARDS, CARD_EMOJI, CARD_WEIGHT, CARD_SELL, CARD_RARITIES } from '../data/collectibles.ts';
import { tx, debit, credit, needCd } from '../engine/core.ts';
import { gsGet, gsSet, gsDel } from '../engine/gs.ts';
import { entitlements } from '../engine/payments.ts';
import { SHOP_PACKS, BTG_PACK, MILESTONES, COLLECT_CD, COLLECT_CD_PREMIUM, openPack, buyShopPack, findCardDef, cardMeta, distinctOwned, drawnLine, drawCard, giveCard, checkMilestones } from '../engine/cards.ts';
import { fmt, dur } from '../core/util.ts';
import { track } from '../engine/core.ts';
const S = 'cards';
const find = (q: string) => { const d = findCardDef(q); if (!d) fail('Unknown card. See .collection or .cardinfo <name>'); return d!; };
const strip = (c: Ctx) => c.args.filter(a => !a.startsWith('@') && !/^\d{6,}$/.test(a));
const owned = async (c: Ctx, id: string) => Number((await c.env.q.get('SELECT qty FROM player_cards WHERE user_id=? AND card_id=?', [c.user.id, id]))?.qty ?? 0);
export const premiumUser = async (c: Ctx, uid: string) => (await entitlements(c.env, uid)).tiers.length > 0;
/** Used by .collect: 1 card every 2h (1h for premium). Returns a line, or null when on cooldown. */
export async function collectCard(c: Ctx): Promise<string | null> {
  const prem = await premiumUser(c, c.user.id); const cd = prem ? COLLECT_CD_PREMIUM : COLLECT_CD;
  const m = await cardMeta(c.env, c.user.id); if (c.env.now - Number(m.last_collect) < cd) return null;
  const n = await c.env.q.run('UPDATE card_meta SET last_collect=? WHERE user_id=? AND last_collect=?', [c.env.now, c.user.id, m.last_collect]); if (!n) return null;
  const d = drawCard(c.env.rng); const g = await giveCard(c.env, c.user.id, d.id); await track(c.env, c.user.id, 'card'); const r = await checkMilestones(c.env, c.user.id);
  return [`🃏 Card collected: ${drawnLine({ ...d, ...g })}`, ...r].join('\n');
}
export async function dailyPack(c: Ctx): Promise<string> {
  const prem = await premiumUser(c, c.user.id); const out: string[] = [];
  for (let k = 0; k < (prem ? 2 : 1); k++) { const r = await openPack(c.env, c.user.id, 3); out.push(`🎴 Daily pack${k ? ' (premium bonus)' : ''}: ${r.cards.map(drawnLine).join(' | ')}`, ...r.rewards); }
  return out.join('\n');
}
export const cardsCmds: Command[] = [
  def('card', S, `Open a card pack (${fmt(BTG_PACK.btg)} BTG, ${BTG_PACK.cards} cards)`, async c => { await me(c); return tx(c.env, async e => { await debit(e, c.user.id, BTG_PACK.btg, 'card:pack', { idem: c.msgId && 'pack:' + c.msgId }); const r = await openPack(e, c.user.id, BTG_PACK.cards); return { text: box('ᴄᴀʀᴅ ᴘᴀᴄᴋ', [...r.cards.map(drawnLine), ...r.rewards]), image: { asset: r.cards.sort((a, b) => CARD_RARITIES.indexOf(b.rarity as any) - CARD_RARITIES.indexOf(a.rarity as any))[0].art } }; }); }),
  def('cards', S, 'Card odds, shop and your progress', async c => { const tot = Object.values(CARD_WEIGHT).reduce((a, b) => a + b, 0); let extra: string[] = []; if (c.user) { const n = await distinctOwned(c.env, c.user.id), m = await cardMeta(c.env, c.user.id); const next = MILESTONES.find(x => x.n > n); extra = [`Collected: ${n}/${CARDS.length} · packs opened: ${m.packs_opened}`, next ? `Next reward at ${next.n} cards: ${next.title}` : 'All collection rewards unlocked!']; }
    return T(box('ᴄᴀʀᴅꜱ', [`${CARDS.length} cards · 1 of ${new Set(CARDS.map(x => x.pathway)).size} pathways each`, ...CARD_RARITIES.map(r => `${CARD_EMOJI[r]} ${r}: ${(CARD_WEIGHT[r] / tot * 100).toFixed(1)}% (${CARDS.filter(x => x.rarity === r).length} cards)`), ...extra, '.collection · .cardshop · .cardinfo <name> · .favcard <name> · .trade · .giftcard · .sellcard · .cardtop'])); }, { perm: 'public' }),
  def('collection', S, 'Your card collection', async c => { await me(c); const [r, m] = await Promise.all([c.env.q.all('SELECT card_id,qty,level FROM player_cards WHERE user_id=? AND qty>0', [c.user.id]), cardMeta(c.env, c.user.id)]);
    const lines = CARD_RARITIES.slice().reverse().flatMap(rar => r.map(x => ({ x, d: CARDS.find(k => k.id === x.card_id)! })).filter(o => o.d.rarity === rar).sort((a, b) => b.d.power - a.d.power).map(({ x, d }) => `${m.fav_card === d.id ? '⭐' : CARD_EMOJI[d.rarity]} ${d.name} x${x.qty} Lv${x.level}`));
    return T(box('ᴄᴏʟʟᴇᴄᴛɪᴏɴ', [`Owned ${r.length}/${CARDS.length}${m.border ? ' · ' + m.border : ''}`, ...(lines.length ? lines.slice(0, 40) : ['No cards yet. Try .daily, .collect or .card']), lines.length > 40 ? `…and ${lines.length - 40} more` : ''])); }),
  def('cardinfo', S, 'Card details', async c => { const d = find(c.args.join(' ')); return { text: box('ᴄᴀʀᴅ', [`${CARD_EMOJI[d.rarity]} ${d.name} (${d.rarity})`, `Pathway: ${d.pathway} · Character: ${d.character}`, `Power ${d.power} · Sells for ${fmt(CARD_SELL[d.rarity])} BTG`, d.description]), image: { asset: d.art } }; }, { perm: 'public' }),
  def('cardshop', S, 'Buy card packs with Coins: .cardshop buy <basic|royal|monarch>', async c => {
    if ((c.args[0] || '').toLowerCase() !== 'buy') return T(box('ᴄᴀʀᴅ ꜱʜᴏᴘ', [...Object.entries(SHOP_PACKS).map(([k, p]) => `${p.label} — ${fmt(p.coins)} Coins — ${p.cards} cards${p.min === 'epic' ? ' (Epic+ guaranteed)' : ''} · .cardshop buy ${k}`), `BTG pack: .card (${fmt(BTG_PACK.btg)} BTG)`, 'Coins: .coinshop']));
    await me(c); const k = (c.args[1] || '').toLowerCase() as keyof typeof SHOP_PACKS; if (!SHOP_PACKS[k]) fail('Choose basic, royal or monarch.');
    return tx(c.env, async e => { const r = await buyShopPack(e, c.user.id, k); return { text: box(r.pack.label.toUpperCase(), [...r.cards.map(drawnLine), ...r.rewards, `Spent ${fmt(r.pack.coins)} Coins`]) }; }); }),
  def('upgradecard', S, 'Upgrade a card using duplicates (qty-1 per level)', async c => { await me(c); const d = find(c.args.join(' ')); await tx(c.env, async e => { const r = await e.q.get('SELECT qty,level FROM player_cards WHERE user_id=? AND card_id=?', [c.user.id, d.id]); if (!r || !Number(r.qty)) fail('You do not own it.'); if (Number(r.level) >= 5) fail('Max level 5.'); const need = Number(r.level) + 1; const n = await e.q.run('UPDATE player_cards SET qty=qty-?, level=level+1 WHERE user_id=? AND card_id=? AND qty>=?', [need, c.user.id, d.id, need + 1]); if (!n) fail(`Need ${need} duplicates (keep 1 copy).`); }); return T(`⬆️ ${d.name} upgraded.`); }),
  def('sellcard', S, 'Sell a duplicate card', async c => { await me(c); const d = find(c.args.join(' ')); await tx(c.env, async e => { const n = await e.q.run('UPDATE player_cards SET qty=qty-1 WHERE user_id=? AND card_id=? AND qty>1', [c.user.id, d.id]); if (!n) fail('You can only sell duplicates (keep one copy).'); await credit(e, c.user.id, CARD_SELL[d.rarity], 'card:sell'); }); return T(`💰 Sold a duplicate ${d.name} for ${fmt(CARD_SELL[d.rarity])} BTG.`); }),
  def('givecard', S, 'Gift a duplicate card: .giftcard @user <card>', async c => { await me(c); const to = await targetPlayerId(c); const d = find(strip(c).join(' ')); await tx(c.env, async e => { const n = await e.q.run('UPDATE player_cards SET qty=qty-1 WHERE user_id=? AND card_id=? AND qty>1', [c.user.id, d.id]); if (!n) fail('You can only give duplicates (keep one copy).'); await giveCard(e, to, d.id); await checkMilestones(e, to); }); return T(`🎁 Gave ${d.name} to ${await nameOf(c, to)}.`); }, { aliases: ['giftcard'] }),
  def('favcard', S, 'Set or show your favourite card: .favcard <card>', async c => { await me(c); const m = await cardMeta(c.env, c.user.id);
    if (!c.args.length) { const d = CARDS.find(x => x.id === m.fav_card); return d ? { text: box('ꜰᴀᴠᴏᴜʀɪᴛᴇ ᴄᴀʀᴅ', [`⭐ ${d.name} (${d.rarity}, power ${d.power})`]), image: { asset: d.art } } : T('No favourite yet. .favcard <card>'); }
    const d = find(c.args.join(' ')); if (!(await owned(c, d.id))) fail('You do not own that card.'); await c.env.q.run('UPDATE card_meta SET fav_card=? WHERE user_id=?', [d.id, c.user.id]); return T(`⭐ Favourite card: ${d.name}`); }),
  def('trade', S, 'Trade cards: .trade @user <your card> for <their card> · .trade accept · .trade decline', async c => {
    await me(c); const sub = (c.args[0] || '').toLowerCase();
    if (sub === 'accept' || sub === 'decline') { const o = await gsGet<any>(c.env, c.user.id, 'cardtrade', 600e3); if (!o) fail('No pending trade offer (offers expire after 10 minutes).'); await gsDel(c.env, c.user.id, 'cardtrade'); if (sub === 'decline') return T('❌ Trade declined.');
      await tx(c.env, async e => { const a = await e.q.run('UPDATE player_cards SET qty=qty-1 WHERE user_id=? AND card_id=? AND qty>=1', [o.from, o.give]); const b = await e.q.run('UPDATE player_cards SET qty=qty-1 WHERE user_id=? AND card_id=? AND qty>=1', [c.user.id, o.want]); if (!a || !b) fail('Trade failed: one side no longer owns the card.'); await giveCard(e, c.user.id, o.give); await giveCard(e, o.from, o.want); await checkMilestones(e, c.user.id); await checkMilestones(e, o.from); });
      return T(`🤝 Trade complete: ${CARDS.find(x => x.id === o.give)!.name} ⇄ ${CARDS.find(x => x.id === o.want)!.name}`); }
    const to = await targetPlayerId(c); const txt = strip(c).join(' '); const i = txt.toLowerCase().lastIndexOf(' for '); if (i < 0) fail('Usage: .trade @user <your card> for <their card>');
    const mine = find(txt.slice(0, i)), theirs = find(txt.slice(i + 5)); if (!(await owned(c, mine.id))) fail(`You do not own ${mine.name}.`);
    const has = Number((await c.env.q.get('SELECT qty FROM player_cards WHERE user_id=? AND card_id=?', [to, theirs.id]))?.qty ?? 0); if (!has) fail(`${await nameOf(c, to)} does not own ${theirs.name}.`);
    await gsSet(c.env, to, 'cardtrade', { from: c.user.id, give: mine.id, want: theirs.id }); return T(`📨 Offer sent to ${await nameOf(c, to)}: your ${mine.name} for their ${theirs.name}. They must reply .trade accept (10 min).`); }),
  def('cardtop', S, 'Top card collectors', async c => { const r = await c.env.q.all('SELECT p.name, COUNT(*) AS n, SUM(pc.qty) AS q FROM player_cards pc JOIN players p ON p.user_id=pc.user_id WHERE pc.qty>0 GROUP BY p.user_id, p.name ORDER BY n DESC, q DESC LIMIT 10'); return T(box('ᴄᴀʀᴅ ᴛᴏᴘ', r.length ? r.map((x, i) => `${i + 1}. ${x.name} — ${x.n}/${CARDS.length} distinct`) : ['Nobody yet.'])); }, { perm: 'public' }),
];
