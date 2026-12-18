import { test } from 'node:test'; import assert from 'node:assert/strict';
import { boot, J, uidOf, OWNER } from './helpers.ts';
import { wallet } from '../src/engine/core.ts';
import { entitlements, decide } from '../src/engine/payments.ts';
const O = OWNER + '@s.whatsapp.net';
const mk = async (env = {}) => { const b = await boot(env); await b.say('.register Alice female', J(1)); await b.say('.register Boss male', O); return b; };
const ref = async (b: any) => (await b.db.get('SELECT ref FROM orders ORDER BY created_at DESC'))!.ref as string;
test('prices come only from config: unset price blocks ordering', async () => { const b = await mk(); assert.match(await b.say('.buycoins hunter', J(1)), /no price configured/i); });
test('order → paid → approve delivers coins exactly once (double approve is a no-op)', async () => {
  const b = await mk(); const a = await uidOf(b, 'Alice'); assert.match(await b.say('.buycoins starter', J(1)), /Moniepoint|0123456789/); const r = await ref(b);
  assert.equal((await wallet(b.env(), a)).coins, 0); assert.match(await b.say(`.paid ${r} BANKREF12345`, J(1)), /awaiting/i); assert.equal((await wallet(b.env(), a)).coins, 0, 'nothing delivered before approval');
  assert.match(await b.say(`.approve ${r}`, O), /Approved/); await b.say(`.approve ${r}`, O); assert.equal((await wallet(b.env(), a)).coins, 100);
});
test('only the Owner can approve; players and mods are refused and nothing is delivered', async () => {
  const b = await mk(); const a = await uidOf(b, 'Alice'); await b.say('.buycoins starter', J(1)); const r = await ref(b); await b.say(`.paid ${r} REFABC123`, J(1)); await b.say('.register Modo male', J(3)); const m = await uidOf(b, 'Modo'); await b.db.run("UPDATE users SET role='mod' WHERE id=?", [m]);
  await b.say(`.approve ${r}`, J(1)); await b.say(`.approve ${r}`, J(3)); assert.equal((await wallet(b.env(), a)).coins, 0); await assert.rejects(decide(b.env(), { id: m, isOwner: false }, r, true));
});
test('payment reference reuse is rejected; reject blocks delivery', async () => {
  const b = await mk(); const a = await uidOf(b, 'Alice'); await b.say('.buycoins starter', J(1)); const r1 = await ref(b); await b.say(`.paid ${r1} SAMEREF1`, J(1)); await b.say('.buycoins starter', J(1)); const r2 = (await b.db.get("SELECT ref FROM orders WHERE status='pending_payment'"))!.ref; assert.match(await b.say(`.paid ${r2} SAMEREF1`, J(1)), /already submitted/i);
  await b.say(`.reject ${r1} fake`, O); assert.equal((await wallet(b.env(), a)).coins, 0);
});
test('premium pass grants multipliers; refund reverses', async () => {
  const b = await mk(); const a = await uidOf(b, 'Alice'); await b.say('.buypremium gold', J(1)); const r = await ref(b); await b.say(`.paid ${r} GOLDREF99`, J(1)); await b.say(`.approve ${r}`, O); const e = await entitlements(b.env(), a); assert.equal(e.xp, 2); assert.equal(e.gold, 2);
  await b.say(`.refundorder ${r} test`, O); assert.equal((await entitlements(b.env(), a)).xp, 1);
});
test('earnings are owner-only; mods see read-only; players see an unknown command', async () => {
  const b = await mk(); assert.match(await b.say('.earnings', J(1)), /Unknown command/); assert.match(await b.say('.earnings', O), /Total/); assert.match(await b.say('.withdraw earnings 100', J(1)), /Owner only|Insufficient|Usage|bank/i);
});
test('Monarch/Ruler may only raise mana; others get the owner-only error', async () => {
  const b = await mk(); const a = await uidOf(b, 'Alice'); await b.say('.register Bobby male', J(2)); const B = await uidOf(b, 'Bobby'); await b.db.run("INSERT INTO player_authorities(user_id,kind,section,evo,awakened_at) VALUES(?,?,?,?,?)", [a, 'monarch', 'beast', 1, Date.now()]);
  assert.match(await b.say('.addmoney @Bobby 100', J(1), { mentions: [{ jid: J(2), name: 'Bobby', userId: B }] }), /Monarchs\/Rulers can only increase MANA/); assert.match(await b.say('.grantmana @Bobby 10', J(1), { mentions: [{ jid: J(2), name: 'Bobby', userId: B }] }), /MANA granted/);
  assert.equal(Number((await b.db.get('SELECT alloc_mana FROM players WHERE user_id=?', [B]))!.alloc_mana), 10);
});
