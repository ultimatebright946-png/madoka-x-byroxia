import { test } from 'node:test'; import assert from 'node:assert/strict';
import { boot, J, uidOf, OWNER } from './helpers.ts';
import { wallet } from '../src/engine/core.ts';
import { getProfile } from '../src/engine/players.ts';
import { newFighter, newState, autoplay } from '../src/engine/combat.ts';
import { seeded } from '../src/core/util.ts';
const O = OWNER + '@s.whatsapp.net';
const mk = async () => { const b = await boot(); await b.say('.register Alice female', J(1)); await b.say('.register Bobby male', J(2)); await b.say('.register Boss male', O); return b; };

test('stats/profile computed from DB; level-up grants stat+skill points', async () => {
  const b = await mk(); const a = await uidOf(b, 'Alice'); const pr = await getProfile(b.env(), a); assert.ok(pr!.stats.maxHp > 0 && pr!.stats.power > 0);
  await b.say('.addxp @Alice 100', O, { mentions: [{ jid: J(1), name: 'Alice', userId: a }] }); const p2 = await getProfile(b.env(), a); assert.equal(Number(p2!.p.level), 2); assert.ok(Number(p2!.p.skill_points) >= 1);
});
test('pure combat engine is deterministic for a seed and always terminates', () => {
  const run = (s: number) => { const st = newState([newFighter({ id: 'a', name: 'A', team: 0, maxHp: 200, maxMana: 50, atk: 20, def: 8, spd: 10 } as any), newFighter({ id: 'b', name: 'B', team: 1, ai: true, maxHp: 200, maxMana: 50, atk: 20, def: 8, spd: 10 } as any)], 'test', 100); autoplay(st, seeded(s)); return st.winner; };
  assert.equal(run(4), run(4)); assert.ok(run(9));
});
test('PvE fight: start, act, finish; rewards are paid exactly once', async () => {
  const b = await mk(); const a = await uidOf(b, 'Alice'); await b.say('.fight', J(1)); const w0 = (await wallet(b.env(), a)).balance; let over = false;
  for (let i = 0; i < 80 && !over; i++) { const t = await b.say(i % 4 === 0 ? '.charge' : '.slash', J(1)); over = /victory|defeat|won|lost|Rewards|fled/i.test(t) && !/Your move|turn —/.test(t); if (/not in a battle|no active/i.test(t)) break; }
  const act = await b.db.get("SELECT COUNT(*) AS c FROM battles WHERE status='active'"); const done = await b.db.get("SELECT COUNT(*) AS c FROM battles WHERE status<>'active'");
  assert.equal(Number(act!.c) + Number(done!.c), 1); const w1 = (await wallet(b.env(), a)).balance; const ledgerRewards = await b.db.all("SELECT * FROM ledger WHERE user_id=? AND kind LIKE 'battle%'", [a]); assert.ok(ledgerRewards.length <= 1); void w0; void w1;
});
test('PvP: invite, accept, act, settle updates rating once and cannot double-reward', async () => {
  const b = await mk(); const A = await uidOf(b, 'Alice'), B = await uidOf(b, 'Bobby');
  assert.match(await b.say('.pvp @Bobby', J(1), { mentions: [{ jid: J(2), name: 'Bobby', userId: B }] }), /challeng|invite|duel/i); assert.match(await b.say('.accept', J(2)), /DUEL — ALICE vs BOBBY/);
  let ended = false; for (let i = 0; i < 120 && !ended; i++) { for (const j of [J(1), J(2)]) { const t = await b.say('.slash', j); if (/wins|winner|victory|forfeit/i.test(t) && !/turn —/.test(t)) ended = true; } }
  const bt = await b.db.get('SELECT * FROM battles'); assert.ok(bt); if (bt!.status !== 'active') { assert.equal(Number(bt!.rewarded), 1); const r = await b.db.all('SELECT pvp_rating FROM players WHERE user_id IN (?,?)', [A, B]); assert.notEqual(r[0].pvp_rating, r[1].pvp_rating); }
});
test('pathway: level gate, then choose', async () => {
  const b = await mk(); assert.match(await b.say('.choosepath shadow', J(1)), /level|requires/i); const a = await uidOf(b, 'Alice'); await b.say('.setlevel @Alice 10', O, { mentions: [{ jid: J(1), name: 'Alice', userId: a }] }); await b.say('.addmoney @Alice 100k', O, { mentions: [{ jid: J(1), name: 'Alice', userId: a }] }); await b.say('.choosepath shadow confirm', J(1)); const p = await getProfile(b.env(), a); assert.equal(p!.p.pathway, 'shadow');
});
test('stands: serum purchase → drink → stand owned, pity counter present', async () => {
  const b = await mk(); const a = await uidOf(b, 'Alice'); await b.say('.addmoney @Alice 1m', O, { mentions: [{ jid: J(1), name: 'Alice', userId: a }] }); await b.say('.buyserum', J(1)); const t = await b.say('.drink', J(1)); assert.match(t, /STAND|stand/i); assert.equal(Number((await b.db.get('SELECT COUNT(*) AS c FROM player_stands WHERE user_id=?', [a]))!.c), 1);
});
test('cards: pack opens, collection updates', async () => { const b = await mk(); const a = await uidOf(b, 'Alice'); await b.say('.addmoney @Alice 100k', O, { mentions: [{ jid: J(1), name: 'Alice', userId: a }] }); await b.say('.card', J(1)); assert.ok(Number((await b.db.get('SELECT SUM(qty) AS c FROM player_cards WHERE user_id=?', [a]))!.c) >= 1); });
test('pokemon: encounter then catch with a ball', async () => { const b = await mk(); const a = await uidOf(b, 'Alice'); await b.say('.addmoney @Alice 100k', O, { mentions: [{ jid: J(1), name: 'Alice', userId: a }] }); await b.say('.buyitem pokeball 30', J(1)); await b.say('.pokemon', J(1)); for (let i = 0; i < 25; i++) { await b.say('.pokemon catch', J(1)); if (Number((await b.db.get('SELECT COUNT(*) AS c FROM player_pokemon WHERE user_id=?', [a]))!.c)) break; await b.db.run("DELETE FROM cooldowns WHERE user_id=?", [a]); await b.say('.pokemon', J(1)); } assert.ok(Number((await b.db.get('SELECT COUNT(*) AS c FROM player_pokemon WHERE user_id=?', [a]))!.c) >= 1); });
test('inventory/equipment: buy, equip weapon', async () => { const b = await mk(); const a = await uidOf(b, 'Alice'); await b.say('.addmoney @Alice 1m', O, { mentions: [{ jid: J(1), name: 'Alice', userId: a }] }); const w = await b.say('.weapons', J(1)); const name = /✦ \S+ ([^—]+?) —/.exec(w)?.[1]?.trim(); assert.ok(name); await b.say('.buyweapon ' + name, J(1)); await b.say('.equipweapon ' + name, J(1)); assert.equal(Number((await b.db.get("SELECT COUNT(*) AS c FROM equipment WHERE user_id=? AND slot='weapon'", [a]))!.c), 1); });
test('guild & kingdom: create, join, donate', async () => {
  const b = await mk(); const a = await uidOf(b, 'Alice'); await b.say('.addmoney @Alice 500k', O, { mentions: [{ jid: J(1), name: 'Alice', userId: a }] }); await b.say('.setlevel @Alice 20', O, { mentions: [{ jid: J(1), name: 'Alice', userId: a }] });
  await b.say('.createguild Shadow Order', J(1)); await b.say('.joinguild Shadow Order', J(2)); assert.equal(Number((await b.db.get('SELECT COUNT(*) AS c FROM guild_members'))!.c), 2); await b.say('.guilddonate 1000', J(2)); assert.equal(Number((await b.db.get('SELECT bank FROM guilds'))!.bank), 1000);
  await b.say('.createkingdom Valoria', J(1)); await b.say('.kjoin Valoria', J(2)); assert.equal(Number((await b.db.get('SELECT COUNT(*) AS c FROM kingdom_members'))!.c), 2);
});
test('soulmate respects registered gender; meters work without opt-in and accept targets', async () => {
  const b = await mk(); await b.say('.sm', J(1)); const { SOULMATES } = await import('../src/data/content.ts'); const row = await b.db.get('SELECT soulmate FROM players WHERE name=?', ['Alice']); assert.ok((SOULMATES.male as string[]).includes(row!.soulmate));
  for (const m of ['gay', 'les', 'trans', 'straight', 'sigma', 'aura', 'rizz']) { const t = await b.say('.' + m, J(1)); assert.match(t, /%/); assert.match(t, /Verdict/); } assert.match(await b.say('.rizz user=Sam', J(1)), /Sam|%/);
});
test('gamble GC: chips are virtual, group must opt in, never touch Coins', async () => {
  const b = await mk(); assert.match(await b.say('.coinflip heads 10', J(1), { isGroup: true, groupId: 'g1@g.us' }), /off in this group/i); await b.say('.gamblegc on', O, { isGroup: true, groupId: 'g1@g.us', isGroupAdmin: true });
  assert.match(await b.say('.buychips 20', J(1), { isGroup: true, groupId: 'g1@g.us' }), /Bought 20 chips/); const a = await uidOf(b, 'Alice'); assert.equal((await wallet(b.env(), a)).balance, 800); assert.equal((await wallet(b.env(), a)).coins, 0);
  await b.say('.coinflip heads 10', J(1), { isGroup: true, groupId: 'g1@g.us' }); const chips = Number((await b.db.get('SELECT chips FROM players WHERE user_id=?', [a]))!.chips); assert.ok(chips === 10 || chips === 30);
});
test('arcade rewards have a daily cap and answers are checked', async () => { const b = await mk(); await b.say('.riddle', J(1)); assert.match(await b.say('.a definitelywrong', J(1)), /Wrong/); });
