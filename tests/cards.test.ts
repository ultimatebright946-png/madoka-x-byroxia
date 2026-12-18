import { test } from 'node:test'; import assert from 'node:assert/strict';
import { boot, J, uidOf, OWNER } from './helpers.ts';
import { adjust, wallet } from '../src/engine/core.ts';
import { PATHWAYS } from '../src/data/pathways.ts';
import { CARDS, CARD_COUNTS, CARD_WEIGHT } from '../src/data/collectibles.ts';
import { openPack, giveCard, checkMilestones, buyShopPack } from '../src/engine/cards.ts';
const O = OWNER + '@s.whatsapp.net';
const mk = async () => { const b = await boot(); await b.say('.register Alice female', J(1)); await b.say('.register Bob male', J(2)); await b.say('.register Boss male', O); return b; };
test('71 pathways with the Set B renames and no old authority names', () => {
  assert.equal(PATHWAYS.length, 71); assert.equal(new Set(PATHWAYS.map(p => p.id)).size, 71);
  const n = PATHWAYS.map(p => p.name); for (const x of ['Abyss', 'Throne', 'Doom', 'Whisper', 'Honoured One', 'Emperor']) assert.ok(n.includes(x), x);
  for (const old of ['Monarch', 'Ruler', 'Harbinger', 'Messenger']) assert.ok(!n.includes(old), old);
});
test('.pathways lists pathways and .choosepath accepts the renamed ones', async () => {
  const b = await mk(); assert.match(await b.say('.pathways', J(1)), /Abyss/); assert.match(await b.say('.pathway Abyss', J(1)), /Abyss/);
});
test('200 cards, unique names, rarity counts and odds per spec', () => {
  assert.equal(CARDS.length, 200); assert.equal(new Set(CARDS.map(c => c.name)).size, 200);
  for (const [r, n] of Object.entries(CARD_COUNTS)) assert.equal(CARDS.filter(c => c.rarity === r).length, n);
  assert.deepEqual(CARD_WEIGHT, { common: 55, rare: 25, epic: 12, legendary: 6, monarch: 1.5, abyssal: 0.5 });
  assert.ok(CARDS.every(c => c.power >= 10 && c.power <= 100 && c.pathway));
});
test('.daily gives a 3-card pack; .cards/.collection/.cardinfo/.favcard work', async () => {
  const b = await mk(); assert.match(await b.say('.daily', J(1)), /Daily pack/); const col = await b.say('.collection', J(1)); assert.match(col, /Owned [1-3]\/200/);
  const first = (await b.db.get('SELECT card_id FROM player_cards ORDER BY card_id'))!.card_id; const name = CARDS.find(c => c.id === first)!.name;
  assert.match(await b.say(`.cardinfo ${name}`, J(1)), new RegExp(name)); assert.match(await b.say(`.favcard ${name}`, J(1)), /Favourite/); assert.match(await b.say('.collection', J(1)), /⭐/);
  assert.equal(Number((await b.db.get('SELECT packs_opened AS p FROM card_meta'))!.p), 1);
});
test('.cardshop spends Coins, Monarch pack guarantees Epic+', async () => {
  const b = await mk(); const a = await uidOf(b, 'Alice'); assert.match(await b.say('.cardshop buy basic', J(1)), /Insufficient Coins/i);
  await adjust(b.env(), a, 'coins', 200000, 'test'); for (let i = 0; i < 20; i++) { const r = await buyShopPack(b.env(), a, 'monarch'); assert.equal(r.cards.length, 7); assert.ok(r.cards.every(c => ['epic', 'legendary', 'monarch', 'abyssal'].includes(c.rarity))); }
  assert.match(await b.say('.cardshop', J(1)), /Royal Pack/);
});
test('milestones pay once: 25 cards = +500 Coins and Collector title', async () => {
  const b = await mk(); const a = await uidOf(b, 'Alice'); for (const c of CARDS.slice(0, 25)) await giveCard(b.env(), a, c.id);
  const r = await checkMilestones(b.env(), a); assert.equal(r.length, 1); assert.equal((await wallet(b.env(), a)).coins, 500); assert.deepEqual(await checkMilestones(b.env(), a), []); assert.equal((await wallet(b.env(), a)).coins, 500);
  for (const c of CARDS.slice(25, 200)) await giveCard(b.env(), a, c.id); await checkMilestones(b.env(), a);
  assert.equal(Number((await b.db.get("SELECT COUNT(*) AS c FROM player_titles WHERE user_id=? AND title IN ('Collector','Card Master','Royal Collector','Monarch Collector','Abyss Collector')", [a]))!.c), 5);
  assert.equal((await b.db.get('SELECT border FROM card_meta WHERE user_id=?', [a]))!.border, 'Abyssal border');
});
test('trade is atomic and giftcard only gives duplicates', async () => {
  const b = await mk(); const a = await uidOf(b, 'Alice'), bo = await uidOf(b, 'Bob'); const [c1, c2] = [CARDS[0], CARDS[1]];
  await giveCard(b.env(), a, c1.id); await giveCard(b.env(), bo, c2.id);
  assert.match(await b.say(`.giftcard @Bob ${c1.name}`, J(1), { mentions: [{ jid: J(2), name: 'Bob', userId: bo }] }), /only give duplicates/i);
  assert.match(await b.say(`.trade @Bob ${c1.name} for ${c2.name}`, J(1), { mentions: [{ jid: J(2), name: 'Bob', userId: bo }] }), /Offer sent/);
  assert.match(await b.say('.trade accept', J(2)), /Trade complete/); assert.equal(Number((await b.db.get('SELECT qty FROM player_cards WHERE user_id=? AND card_id=?', [bo, c1.id]))!.qty), 1); assert.equal(Number((await b.db.get('SELECT qty FROM player_cards WHERE user_id=? AND card_id=?', [a, c2.id]))!.qty), 1);
  assert.match(await b.say('.trade accept', J(2)), /No pending/);
});
test('.approvepay/.rejectpay/.payments/.premiumlist exist and are owner/staff gated', async () => {
  const b = await mk(); assert.match(await b.say('.premiumlist', J(1)), /owner\) only|Unknown/i); assert.match(await b.say('.premiumlist', O), /PREMIUM LIST/); assert.match(await b.say('.payments', O), /PAYMENTS/); assert.match(await b.say('.payments', J(1)), /Unknown command/);
  assert.match(await b.say('.approvepay ORD-ABCDEF12', O), /not found|No order|Unknown order/i); assert.match(await b.say('.rejectpay ORD-ABCDEF12', O), /not found|No order|Unknown order/i);
});
test('.claimowner works only with the right OWNER_KEY and is attempt-limited', async () => {
  const b = await mk(); b.env().cfg.ownerKey = 'secret-key-123';
  assert.match(await b.say('.claimowner wrong', J(1)), /Wrong key/); assert.match(await b.say('.shutdown', J(1)), /Unknown|owner|Creator/i);
  assert.match(await b.say('.claimowner secret-key-123', J(1)), /recognised/);
  assert.equal((await b.db.get("SELECT role FROM users WHERE id=?", [await uidOf(b, 'Alice')]))!.role, 'owner');
  for (let i = 0; i < 5; i++) await b.say('.claimowner nope', J(2)); assert.match(await b.say('.claimowner secret-key-123', J(2)), /Too many/);
});
test('both configured owner numbers are recognised, with or without + and device suffix', async () => {
  const b = await boot(); b.env().cfg.owners.push('2348055851373', '2349025648773');
  for (const j of ['2348055851373@s.whatsapp.net', '2349025648773:7@s.whatsapp.net']) { await b.say('.register Own' + j.slice(3, 6), j); assert.match(await b.say('.premiumlist', j), /PREMIUM LIST/); }
});
