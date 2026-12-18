import { collectCard } from './h_cards.ts';
import { def, box, me, T, target, targetPlayerId, nameOf, fail, type Command, type Ctx } from './kit.ts';
import { getProfile, earn, grantXp, grantPathXp, findPlayerByName, redeemReferral } from '../engine/players.ts';
import { tx, debit, credit, transfer, wallet, adjust, needCd, takeCd, track, setBuff, buffVal, cdLeft } from '../engine/core.ts';
import { addItem, takeItem, buyItem, findItem, gatherLoot } from '../engine/items.ts';
import { ITEMS, GATHER } from '../data/items.ts';
import { LOCATIONS, PETS, xpNeeded } from '../data/world.ts';
import { DUNGEONS } from '../data/content.ts';
import { fmt, parseAmount, dur, clamp, pick, dateFmt } from '../core/util.ts';
import { board, medal } from '../engine/leaderboards.ts';
const C = 'other — economy and army';
const amountArg = (c: Ctx, i: number, all: number, min = 1) => { const v = parseAmount(c.args[i], all); if (v === null || v < min) fail(`Enter an amount (e.g. 500, 2k, 1.5m, all). Minimum ${fmt(min)}.`); return v; };
const idem = (c: Ctx, k: string) => c.msgId ? `${k}:${c.msgId}` : undefined;
export async function gather(c: Ctx, kind: string, cdMin: number, label: string) {
  const pr = await me(c); await needCd(c.env, c.user.id, kind, cdMin * 60e3, label); const L = Number(pr.p.level); const loc = LOCATIONS[pr.p.location]; const bias = loc.bias[kind] ?? 1;
  const qty = 1 + Math.floor(c.env.rng() * 2 * bias); const got: Record<string, number> = {}; for (let i = 0; i < qty; i++) { const id = gatherLoot(c.env.rng, GATHER[kind]); got[id] = (got[id] || 0) + 1; await addItem(c.env, c.user.id, id, 1); }
  const btg = await earn(c.env, c.user.id, Math.round((40 + 8 * L) * bias * (0.7 + c.env.rng() * 0.6)), kind); const xp = await grantXp(c.env, c.user.id, Math.round(xpNeeded(L) * 0.012)); await track(c.env, c.user.id, 'work'); await grantPathXp(c.env, c.user.id, 5);
  return T(`${label}: ${Object.entries(got).map(([id, n]) => `${ITEMS[id].emoji} ${ITEMS[id].name} x${n}`).join(', ')}\n+${fmt(btg)} BTG · +${fmt(xp)} XP  📍${loc.name}`);
}
const bankCap = (L: number) => 50000 + 10000 * L;
export const econ: Command[] = [
  def('transfer', 'money & work', 'Send BTG to a player', async c => { await me(c); const to = await targetPlayerId(c); const amt = parseAmount(c.args.find(a => /^\d/.test(a) || /^(all|half)$/i.test(a)), (await wallet(c.env, c.user.id)).balance); if (!amt || amt < 10) fail('Usage: .transfer @user <amount>  (min 10)'); await transfer(c.env, c.user.id, to, amt, 'transfer', idem(c, 'tr')); return T(`💸 Sent ${fmt(amt)} BTG to ${await nameOf(c, to)}.`); }, { usage: '.transfer @user <amount>' }),
  def('mine', 'money & work', 'Mine ore (5 min)', c => gather(c, 'mine', 5, '⛏️ Mining')),
  def('farm', C, 'Farm crops (8 min)', c => gather(c, 'farm', 8, '🌾 Farming')), def('fish', C, 'Go fishing (6 min)', c => gather(c, 'fish', 6, '🎣 Fishing')), def('hunt', C, 'Hunt monsters for pelts (8 min)', c => gather(c, 'hunt', 8, '🏹 Hunting')),
  def('bank', C, 'Your bank', async c => { const pr = await me(c); const w = pr.w; return T(box('ʙᴀɴᴋ', [`💰 Wallet: ${fmt(w.balance)}`, `🏦 Bank: ${fmt(w.bank)} / ${fmt(bankCap(Number(pr.p.level)))}`, `💳 Debt: ${fmt(w.debt)}`, '.deposit <amt|all> · .withdraw <amt|all>'])); }),
  def('deposit', C, 'Deposit BTG into the bank', async c => { const pr = await me(c); const room = bankCap(Number(pr.p.level)) - pr.w.bank; const amt = Math.min(amountArg(c, 0, pr.w.balance), room); if (amt <= 0) fail('Your bank is full or you have nothing to deposit.'); await tx(c.env, async e => { await adjust(e, c.user.id, 'balance', -amt, 'bank:deposit', { idem: idem(c, 'dep') }); await adjust(e, c.user.id, 'bank', amt, 'bank:deposit'); }); return T(`🏦 Deposited ${fmt(amt)} BTG.`); }),
  def('bankwithdraw', C, 'Withdraw BTG from the bank', async c => { const pr = await me(c); const amt = amountArg(c, 0, pr.w.bank); await tx(c.env, async e => { await adjust(e, c.user.id, 'bank', -amt, 'bank:withdraw', { idem: idem(c, 'wd') }); await adjust(e, c.user.id, 'balance', amt, 'bank:withdraw'); }); return T(`🏦 Withdrew ${fmt(amt)} BTG.`); }, { hidden: true }),
  def('buy', C, 'Buy any shop item: .buy <item> [qty]', async c => { await me(c); const it = findItem(c.args[0] || ''); const q = Number(c.args[1] || 1); const cost = await buyItem(c.env, c.user.id, it, q); return T(`🛒 Bought ${q}x ${it.emoji} ${it.name} for ${fmt(cost)} BTG.`); }),
  def('loan', C, 'Borrow BTG (10% interest, limit grows with level)', async c => {
    const pr = await me(c); const L = Number(pr.p.level); const limit = 5000 + 1000 * L; const amt = amountArg(c, 0, limit - Math.ceil(pr.w.debt / 1.1), 100); const owe = Math.ceil(amt * 1.1);
    if (pr.w.debt + owe > Math.ceil(limit * 1.1)) fail(`Loan limit reached. Max debt ${fmt(Math.ceil(limit * 1.1))} (you owe ${fmt(pr.w.debt)}). Use .repay`);
    await tx(c.env, async e => { await credit(e, c.user.id, amt, 'loan', { idem: idem(c, 'loan') }); await adjust(e, c.user.id, 'debt', owe, 'loan:debt'); }); return T(`💳 Borrowed ${fmt(amt)} BTG. You now owe ${fmt(pr.w.debt + owe)} (incl. 10% interest). Use .repay`);
  }),
  def('repay', C, 'Repay your debt', async c => { const pr = await me(c); if (!pr.w.debt) fail('You have no debt.'); const amt = Math.min(amountArg(c, 0, Math.min(pr.w.debt, pr.w.balance)), pr.w.debt); await tx(c.env, async e => { await debit(e, c.user.id, amt, 'repay', { idem: idem(c, 'rp') }); await adjust(e, c.user.id, 'debt', -amt, 'repay:debt'); }); return T(`✅ Repaid ${fmt(amt)} BTG. Remaining debt: ${fmt(pr.w.debt - amt)}.`); }),
  def('debt', C, 'Your debt', async c => { const pr = await me(c); return T(`💳 Debt: ${fmt(pr.w.debt)} BTG (limit ${fmt(Math.ceil((5000 + 1000 * Number(pr.p.level)) * 1.1))})`); }),
  def('adoptpet', C, 'Adopt a pet', async c => {
    const pr = await me(c); const k = (c.args[0] || '').toLowerCase(); if (!PETS[k]) return T(box('ᴘᴇᴛꜱ', [...Object.entries(PETS).map(([id, p]) => `${p.emoji} ${p.name} (${id}) — ${fmt(p.price)} BTG`), 'Adopt: .adoptpet <id>']));
    if (pr.p.pet) fail('You already have a pet.'); await debit(c.env, c.user.id, PETS[k].price, 'pet:adopt', { idem: `pet:${c.user.id}` }); await c.env.q.run('UPDATE players SET pet=?, pet_name=?, pet_fed_at=? WHERE user_id=?', [k, c.args[1] || PETS[k].name, c.env.now, c.user.id]); return T(`${PETS[k].emoji} You adopted ${PETS[k].name}! Feed it with .feedpet`);
  }),
  def('pet', C, 'Your pet', async c => { const { p } = await me(c); if (!p.pet) fail('No pet. See .adoptpet'); const x = PETS[p.pet]; const fed = c.env.now - Number(p.pet_fed_at) < 86400e3; return T(box('ᴘᴇᴛ', [`${x.emoji} ${p.pet_name} (${x.name})`, `Bonus: ATK +${x.atk * 100}% DEF +${x.def * 100}% SPD +${x.spd * 100}% ${fed ? '' : '(halved — hungry!)'}`, fed ? '😋 Fed within 24h' : '😿 Hungry — .feedpet'])); }),
  def('feedpet', C, 'Feed your pet (uses Pet Food)', async c => { const { p } = await me(c); if (!p.pet) fail('No pet.'); await takeItem(c.env, c.user.id, 'pet_food', 1); await c.env.q.run('UPDATE players SET pet_fed_at=? WHERE user_id=?', [c.env.now, c.user.id]); return T('🍖 Your pet happily eats. Full bonus for 24h.'); }),
  def('army', C, 'Your army (.army recruit <n>)', async c => {
    const pr = await me(c); const cap = 1000 * (pr.stats.auth.some(a => a.kind === 'monarch') ? 2 : 1);
    if ((c.args[0] || '').toLowerCase() === 'recruit') { const n = Math.floor(Number(c.args[1] || 0)); if (!(n > 0)) fail('Usage: .army recruit <n>  (500 BTG each)'); if (Number(pr.p.army) + n > cap) fail(`Army cap is ${fmt(cap)}.`); await debit(c.env, c.user.id, n * 500, 'army:recruit', { idem: idem(c, 'army') }); await c.env.q.run('UPDATE players SET army=army+? WHERE user_id=?', [n, c.user.id]); return T(`🪖 Recruited ${fmt(n)} soldiers. Army: ${fmt(Number(pr.p.army) + n)}`); }
    return T(box('ᴀʀᴍʏ', [`🪖 Soldiers: ${fmt(pr.p.army)} / ${fmt(cap)}`, `Each adds 2 power. Recruit: .army recruit <n> (500 BTG each)`, 'Wars: .armywar @user · Board: .armyboard']));
  }),
  def('xm', C, 'Buy a 1-hour 2x XP boost (20,000 BTG)', async c => { await me(c); if (await buffVal(c.env, c.user.id, 'xp2')) fail('XP boost already active.'); await debit(c.env, c.user.id, 20000, 'xm:xpboost', { idem: idem(c, 'xm') }); await setBuff(c.env, c.user.id, 'xp2', 3600e3); return T('⚡ 2x XP active for 1 hour!'); }),
  def('armywar', C, 'Send your army against another player\'s (1h cooldown)', async c => {
    const pr = await me(c); const id = await targetPlayerId(c); const o = (await getProfile(c.env, id))!; if (Number(pr.p.army) < 1 || Number(o.p.army) < 1) fail('Both players need an army (.army recruit).');
    await needCd(c.env, c.user.id, 'armywar', 3600e3, 'Army war'); const a = Number(pr.p.army) * (1 + Number(pr.p.level) / 100), b = Number(o.p.army) * (1 + Number(o.p.level) / 100); const win = c.env.rng() < a / (a + b);
    const [W, Lz] = win ? [pr, o] : [o, pr]; const loss = Math.max(1, Math.floor(Number(Lz.p.army) * 0.1)), wloss = Math.max(0, Math.floor(Number(W.p.army) * 0.03));
    await c.env.q.run('UPDATE players SET army=CASE WHEN army-?<0 THEN 0 ELSE army-? END WHERE user_id=?', [loss, loss, Lz.p.user_id]); await c.env.q.run('UPDATE players SET army=CASE WHEN army-?<0 THEN 0 ELSE army-? END WHERE user_id=?', [wloss, wloss, W.p.user_id]);
    const loot = Math.min(Math.floor(Lz.w.balance * 0.05), 5000 + Number(W.p.army) * 10); if (loot >= 10) await transfer(c.env, Lz.p.user_id, W.p.user_id, loot, 'armywar'); await track(c.env, W.p.user_id, 'win');
    return T(box('ᴀʀᴍʏ ᴡᴀʀ', [`${win ? '🏆 Victory' : '💀 Defeat'} for ${pr.p.name}!`, `${W.p.name} defeats ${Lz.p.name}'s army`, `Losses: ${Lz.p.name} -${fmt(loss)} soldiers, ${W.p.name} -${fmt(wloss)}`, loot >= 10 ? `Spoils: ${fmt(loot)} BTG` : 'No spoils.']));
  }, { usage: '.armywar @user' }),
  def('armyboard', C, 'Largest armies', async c => { const b = (await board(c.env, 'army', 10))!; return T(box('ᴀʀᴍʏ ʙᴏᴀʀᴅ', b.rows.length ? b.rows.map((r, i) => `${medal(i)} ${r.name} — ${fmt(r.value)} soldiers`) : ['No armies yet.'])); }, { perm: 'public' }),
  def('miners', C, 'Hire miners for passive BTG (.miners buy <n>)', async c => {
    const pr = await me(c); const m = await c.env.q.get('SELECT * FROM miners WHERE user_id=?', [c.user.id]) ?? { count: 0, last_collect: 0 };
    if ((c.args[0] || '').toLowerCase() === 'buy') { const n = Math.floor(Number(c.args[1] || 1)); if (!(n > 0) || n > 50) fail('Usage: .miners buy <1-50>'); let cost = 0; for (let i = 0; i < n; i++) cost += 5000 + 2000 * (m.count + i); await debit(c.env, c.user.id, cost, 'miners:buy', { idem: idem(c, 'mn') });
      await c.env.q.run('INSERT INTO miners(user_id,count,last_collect) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET count=miners.count+excluded.count', [c.user.id, n, c.env.now]); return T(`⛏️ Hired ${n} miner(s) for ${fmt(cost)} BTG. Collect with .collect`); }
    const nextCost = 5000 + 2000 * m.count; return T(box('ᴍɪɴᴇʀꜱ', [`⛏️ Miners: ${m.count} (each earns 50 BTG/hour, max 12h stored)`, `Pending: ${fmt(pending(m, c.env.now))} BTG`, `Next miner: ${fmt(nextCost)} BTG — .miners buy <n>`]));
  }),
  def('collect', C, 'Collect miner earnings', async c => {
    await me(c); const cardTxt = await collectCard(c); const m = await c.env.q.get('SELECT * FROM miners WHERE user_id=?', [c.user.id]); const amt = m && m.count ? pending(m, c.env.now) : 0; if (amt < 1) { if (cardTxt) return T(cardTxt); fail(m && m.count ? 'Nothing to collect yet (a card is ready every 2h).' : 'Nothing to collect. Cards arrive every 2h; buy miners with .miners buy 1'); }
    const n = await c.env.q.run('UPDATE miners SET last_collect=? WHERE user_id=? AND last_collect=?', [c.env.now, c.user.id, m.last_collect]); if (!n) fail('Already collected.'); await credit(c.env, c.user.id, amt, 'miners:collect', { idem: `col:${c.user.id}:${m.last_collect}` }); return T(`⛏️ Collected ${fmt(amt)} BTG from your miners.` + (cardTxt ? '\n' + cardTxt : ''));
  }),
  def('rob', C, 'Try to rob a player (30 min cooldown, risky)', async c => {
    const pr = await me(c); const id = await targetPlayerId(c); const o = (await getProfile(c.env, id))!; await needCd(c.env, c.user.id, 'rob', 30 * 60e3, 'Rob');
    if (o.w.balance < 500) fail('They have nothing worth stealing.'); if (await buffVal(c.env, id, 'shield')) fail('🧿 They are protected by a Shield Charm.');
    const p = clamp(0.35 + (pr.stats.power - o.stats.power) / (2 * (pr.stats.power + o.stats.power)), 0.15, 0.65);
    if (c.env.rng() < p) { const amt = Math.min(Math.floor(o.w.balance * 0.1), 5000 + 100 * Number(pr.p.level)); await transfer(c.env, id, c.user.id, amt, 'rob'); return T(`🦹 You robbed ${fmt(amt)} BTG from ${o.p.name}!`); }
    const fine = Math.min(Math.floor(pr.w.balance * 0.05), 3000 + 50 * Number(pr.p.level)); if (fine >= 1) await transfer(c.env, c.user.id, id, fine, 'rob:fine'); return T(`🚨 Caught! You paid ${fmt(fine)} BTG to ${o.p.name}.`);
  }),
  def('buydungeon', C, 'Buy a permanent dungeon pass (no entry fee)', async c => { await me(c); const d = DUNGEONS.find(x => x.id === (c.args[0] || '').toLowerCase()); if (!d || !d.fee) fail('Usage: .buydungeon <id> (only dungeons with a fee). See .dungeons'); if (await c.env.q.get('SELECT 1 AS x FROM inventory WHERE user_id=? AND item_id=?', [c.user.id, 'pass:' + d.id])) fail('You already own this pass.'); await debit(c.env, c.user.id, d.fee * 10, 'dungeon:pass', { idem: `pass:${c.user.id}:${d.id}` }); await addItem(c.env, c.user.id, 'pass:' + d.id, 1); return T(`🎫 Pass bought for ${d.name} (${fmt(d.fee * 10)} BTG). Entry is now free.`); }),
  def('wat', C, 'World activity ticker', async c => { const r = await c.env.q.all("SELECT title,body,created_at FROM news WHERE kind='world' ORDER BY created_at DESC LIMIT 10"); return T(box('ᴡᴏʀʟᴅ ᴀᴄᴛɪᴠɪᴛʏ', r.length ? r.map(x => `🌍 ${x.body}`) : ['Quiet world… for now.'])); }, { perm: 'public' }),
  def('map', C, 'World map', async c => { const loc = c.user ? (await me(c)).p.location : 'capital'; return T(box('ᴍᴀᴘ', [...Object.entries(LOCATIONS).map(([k, v]) => `${k === loc ? '📍' : '▫️'} ${v.name} (${k}) — Lv${v.minLevel}+ · travel ${fmt(v.cost)} BTG · ${v.desc}`), 'Travel: .travel <place>'])); }),
  def('travel', C, 'Travel to a zone', async c => { const pr = await me(c); const k = (c.args[0] || '').toLowerCase(); const l = LOCATIONS[k]; if (!l) fail('Unknown place. See .map'); if (pr.p.location === k) fail('You are already here.'); if (Number(pr.p.level) < l.minLevel) fail(`Requires level ${l.minLevel}.`); if (await (await import('../engine/battles.ts')).busy(c.env, c.user.id)) fail('You cannot travel during a battle.'); if (l.cost) await debit(c.env, c.user.id, l.cost, 'travel', { idem: idem(c, 'tv') }); await c.env.q.run('UPDATE players SET location=? WHERE user_id=?', [k, c.user.id]); return T(`🧭 You travel to ${l.name}. ${l.desc}`); }),
  def('referral', C, 'Your referral code, or redeem one', async c => {
    const pr = await me(c); if (c.args[0]) { const r = await redeemReferral(c.env, c.user.id, c.args[0]); return T(`🎁 Referral accepted! +2,500 BTG. ${await nameOf(c, r)} earned 5,000 BTG.`); }
    const n = await c.env.q.get('SELECT COUNT(*) AS c FROM referrals WHERE referrer_id=?', [c.user.id]); return T(box('ʀᴇꜰᴇʀʀᴀʟ', [`🔗 Your code: ${pr.p.referral_code}`, `Referred: ${n!.c}`, 'New players: .register <name> <gender> ref=CODE or .referral CODE', 'You earn 5,000 BTG per referral; they get 2,500.']));
  }),
  def('refer', C, 'Alias of .referral', async c => c.reg.get('referral').run(c)),
  def('referrals', C, 'Players you referred', async c => { await me(c); const r = await c.env.q.all('SELECT p.name,r.created_at FROM referrals r JOIN players p ON p.user_id=r.referee_id WHERE r.referrer_id=? ORDER BY r.created_at DESC LIMIT 20', [c.user.id]); return T(box('ʀᴇꜰᴇʀʀᴀʟꜱ', r.length ? r.map(x => `👤 ${x.name} — ${dateFmt(Number(x.created_at))}`) : ['None yet.'])); }),
  def('referralleaderboard', C, 'Top referrers', async c => { const b = (await board(c.env, 'referrals', 10))!; return T(box('ʀᴇꜰ ʟʙ', b.rows.length ? b.rows.map((r, i) => `${medal(i)} ${r.name} — ${r.value}`) : ['Nobody yet.'])); }, { perm: 'public' }),
];
const pending = (m: any, now: number) => Math.floor(m.count * 50 * Math.min(12, Math.max(0, (now - Number(m.last_collect)) / 3600e3)));
