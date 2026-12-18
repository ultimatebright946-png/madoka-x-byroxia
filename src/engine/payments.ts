import { fail } from '../core/errors.ts';
import { type Env, tx, adjust, audit } from './core.ts';
import { uid, fmt } from '../core/util.ts';
import { randomBytes } from 'node:crypto';

export const POLICY_VERSION = '2026-12-16';
export const COIN_PACKS = [{ id: 'starter', label: 'Starter', coins: 100 }, { id: 'hunter', label: 'Hunter', coins: 500 }, { id: 'elite', label: 'Elite', coins: 1000 }, { id: 'monarch', label: 'Monarch', coins: 5000 }, { id: 'creator', label: 'Creator', coins: 10000 }];
export const PASSES = [
  { id: 'gold', label: 'Gold Pass', days: 7, xp: 2, gold: 2, desc: '7 days · 2x XP · 2x BTG from earn commands' },
  { id: 'diamond', label: 'Diamond Pass', days: 30, xp: 3, gold: 3, desc: '30 days · 3x XP · 3x BTG · exclusive title' },
  { id: 'creator', label: 'Creator Pass', days: 0, xp: 3, gold: 3, desc: 'Lifetime · Diamond benefits · support tier · custom title' }];
/** Prices live ONLY in server config (env). Never invented here. PRICE_COINS_<ID> / PRICE_PASS_<ID> in NGN. */
export function priceOf(kind: 'coins' | 'pass', id: string): number | null {
  const v = process.env[`PRICE_${kind === 'coins' ? 'COINS' : 'PASS'}_${id.toUpperCase()}`]; const n = Number(v); return v && Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}
export const payInfo = () => ({ accountName: process.env.MONIEPOINT_ACCOUNT_NAME || null, accountNumber: process.env.MONIEPOINT_ACCOUNT_NUMBER || null, bank: 'Moniepoint' });
export const catalog = () => ({
  coins: COIN_PACKS.map(p => ({ ...p, priceNgn: priceOf('coins', p.id) })), passes: PASSES.map(p => ({ ...p, priceNgn: priceOf('pass', p.id) })),
  expireHours: Number(process.env.ORDER_EXPIRE_HOURS || 24), configured: !!(payInfo().accountNumber && payInfo().accountName),
});
export const REFUND_POLICY = 'No refunds for change of mind, bans/rule violations, wrong package or unused premium. A refund may be considered if payment was approved but delivery failed and cannot be fixed, or a duplicate charge is proven — request within 48 hours with evidence. Consumer law overrides where required.';

export async function createOrder(env: Env, user: string, product: string) {
  const [kind, id] = product.toLowerCase().split(':') as ['coins' | 'pass', string];
  const item = kind === 'coins' ? COIN_PACKS.find(p => p.id === id) : kind === 'pass' ? PASSES.find(p => p.id === id) : undefined; if (!item) fail('Unknown product. See .coinshop or .premium');
  const price = priceOf(kind, id); if (price === null) fail('This product has no price configured yet — the Owner must set it. Nothing was created.');
  if (!catalog().configured) fail('Payments are not configured yet (Moniepoint account details missing).');
  await expireOrders(env);
  const open = await env.q.get("SELECT COUNT(*) AS c FROM orders WHERE user_id=? AND status IN ('pending_payment','awaiting_approval')", [user]); if (Number(open!.c) >= 3) fail('You already have 3 open orders. Finish or wait for them to expire.');
  const ref = 'ORD-' + randomBytes(4).toString('hex').toUpperCase(); const id_ = uid();
  await env.q.run('INSERT INTO orders(id,ref,user_id,product,kind,qty,amount_ngn,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)', [id_, ref, user, `${kind}:${id}`, kind, kind === 'coins' ? (item as any).coins : 0, price, 'pending_payment', env.now]);
  return { ref, amountNgn: price, label: (item as any).label, ...payInfo(), refund: REFUND_POLICY };
}
export async function submitPayment(env: Env, user: string, ref: string, payRef: string, proof?: string) {
  payRef = (payRef || '').trim(); if (payRef.length < 4 || payRef.length > 80 || !/^[\w\-./ ]+$/.test(payRef)) fail('Enter a valid payment reference (4-80 chars: letters, digits, - _ . /).');
  const o = await env.q.get('SELECT * FROM orders WHERE ref=? AND user_id=?', [ref.toUpperCase(), user]); if (!o) fail('Order not found.'); if (o.status !== 'pending_payment') fail(`Order is ${o.status}.`);
  const dup = await env.q.get('SELECT 1 AS x FROM orders WHERE pay_ref=?', [payRef]); if (dup) fail('That payment reference was already submitted.');
  const n = await env.q.run("UPDATE orders SET status='awaiting_approval', pay_ref=?, proof=?, submitted_at=? WHERE id=? AND status='pending_payment'", [payRef, (proof || '').slice(0, 500) || null, env.now, o.id]); if (!n) fail('Order changed. Refresh.');
  return { ref: o.ref, status: 'awaiting_approval' };
}
export async function expireOrders(env: Env) {
  const h = Number(process.env.ORDER_EXPIRE_HOURS || 24); return env.q.run("UPDATE orders SET status='expired' WHERE status='pending_payment' AND created_at<?", [env.now - h * 3600e3]);
}
export async function entitlements(env: Env, u: string) {
  const rows = await env.q.all('SELECT tier,expires_at FROM premium WHERE user_id=? AND (expires_at IS NULL OR expires_at>?)', [u, env.now]);
  const act = rows.map(r => PASSES.find(p => p.id === r.tier)!).filter(Boolean); return { tiers: rows.map(r => ({ tier: r.tier, expiresAt: r.expires_at as number | null })), xp: Math.max(1, ...act.map(a => a.xp)), gold: Math.max(1, ...act.map(a => a.gold)) };
}
export async function grantPass(env: Env, u: string, tier: string, orderId: string | null) {
  const p = PASSES.find(x => x.id === tier); if (!p) fail('Unknown pass.'); const cur = await env.q.get('SELECT expires_at FROM premium WHERE user_id=? AND tier=?', [u, tier]);
  const base = cur && cur.expires_at && Number(cur.expires_at) > env.now ? Number(cur.expires_at) : env.now; const exp = p.days ? base + p.days * 86400e3 : null;
  if (cur && cur.expires_at === null) return; await env.q.run('INSERT INTO premium(user_id,tier,expires_at,order_id) VALUES(?,?,?,?) ON CONFLICT(user_id,tier) DO UPDATE SET expires_at=excluded.expires_at, order_id=excluded.order_id', [u, tier, exp, orderId]);
}
/** OWNER-ONLY. Caller must have verified isOwner server-side; this re-checks the actor id. */
export async function decide(env: Env, actor: { id: string; isOwner: boolean }, ref: string, approve: boolean, reason?: string) {
  if (!actor.isOwner) fail('👑 Only the Owner can approve or reject payments.', 'FORBIDDEN');
  return tx(env, async e => {
    const o = await e.q.get('SELECT * FROM orders WHERE ref=?', [ref.toUpperCase()]); if (!o) fail('Order not found.');
    if (o.status === (approve ? 'paid' : 'rejected')) return { ref: o.ref, status: o.status, userId: o.user_id as string, already: true };
    if (o.status !== 'awaiting_approval') fail(`Order is ${o.status}; only awaiting_approval orders can be decided.`);
    const n = await e.q.run('UPDATE orders SET status=?, decided_by=?, decided_at=?, reason=? WHERE id=? AND status=?', [approve ? 'paid' : 'rejected', actor.id, e.now, reason?.slice(0, 200) ?? null, o.id, 'awaiting_approval']); if (!n) fail('Order was already decided.');
    if (approve) {
      const d = await e.q.run('UPDATE orders SET delivered=1 WHERE id=? AND delivered=0', [o.id]);
      if (d) { if (o.kind === 'coins') await adjust(e, o.user_id, 'coins', Number(o.qty), 'purchase:coins', { ref: o.ref, idem: 'order:' + o.id }); else await grantPass(e, o.user_id, String(o.product).split(':')[1], o.id); }
    }
    await audit(e, actor.id, approve ? 'order.approve' : 'order.reject', o.user_id, { ref: o.ref, product: o.product, amount: o.amount_ngn, reason });
    return { ref: o.ref, status: approve ? 'paid' : 'rejected', userId: o.user_id as string, already: false };
  });
}
export async function refund(env: Env, actor: { id: string; isOwner: boolean }, ref: string, reason: string) {
  if (!actor.isOwner) fail('👑 Owner only.', 'FORBIDDEN');
  return tx(env, async e => {
    const o = await e.q.get('SELECT * FROM orders WHERE ref=?', [ref.toUpperCase()]); if (!o) fail('Order not found.'); if (o.status !== 'paid' || o.refunded) fail('Only paid, not-yet-refunded orders can be refunded.');
    if (o.kind === 'coins') { const w = await e.q.get('SELECT coins FROM wallets WHERE user_id=?', [o.user_id]); const take = Math.min(Number(w!.coins), Number(o.qty)); if (take > 0) await adjust(e, o.user_id, 'coins', -take, 'refund:coins', { ref: o.ref, idem: 'refund:' + o.id }); }
    else await e.q.run('DELETE FROM premium WHERE user_id=? AND tier=?', [o.user_id, String(o.product).split(':')[1]]);
    await e.q.run("UPDATE orders SET refunded=1, status='refunded' WHERE id=?", [o.id]); await audit(e, actor.id, 'order.refund', o.user_id, { ref: o.ref, reason }); return o;
  });
}
export async function sales(env: Env) {
  const day = 86400e3, t = env.now, sum = async (since: number) => { const r = await env.q.get("SELECT COALESCE(SUM(amount_ngn),0) AS s, COUNT(*) AS c FROM orders WHERE status='paid' AND decided_at>=?", [since]); return { ngn: Number(r!.s), orders: Number(r!.c) }; };
  const startOfDay = t - (t % day); const tot = await sum(0); const paid = await env.q.get("SELECT COUNT(DISTINCT user_id) AS c, COALESCE(SUM(CASE WHEN kind='coins' THEN qty ELSE 0 END),0) AS coins FROM orders WHERE status='paid'");
  const byTier = await env.q.all("SELECT product,COUNT(*) AS c FROM orders WHERE status='paid' AND kind='pass' GROUP BY product");
  const paidOut = await env.q.get('SELECT COALESCE(SUM(amount_ngn),0) AS s FROM payouts');
  const daily = await env.q.all("SELECT (decided_at/86400000) AS d, SUM(amount_ngn) AS s FROM orders WHERE status='paid' AND decided_at>=? GROUP BY d ORDER BY d", [t - 30 * day]);
  return { total: tot, today: await sum(startOfDay), week: await sum(t - 7 * day), month: await sum(t - 30 * day), payingUsers: Number(paid!.c), coinsSold: Number(paid!.coins), passes: byTier.map(r => ({ product: r.product, count: Number(r.c) })), withdrawn: Number(paidOut!.s), pending: Number((await env.q.get("SELECT COUNT(*) AS c FROM orders WHERE status='awaiting_approval'"))!.c), daily: daily.map(r => ({ day: new Date(Number(r.d) * day).toISOString().slice(0, 10), ngn: Number(r.s) })) };
}
export const money = (n: number) => '₦' + fmt(n);
