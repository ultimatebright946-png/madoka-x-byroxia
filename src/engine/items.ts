import { fail } from '../core/errors.ts';
import { type Env, tx, debit, credit } from './core.ts';
import { ITEMS, itemByName, slotOf, type Item } from '../data/items.ts';
import { fmt } from '../core/util.ts';
export const addItem = (env: Env, u: string, id: string, qty = 1) => env.q.run('INSERT INTO inventory(user_id,item_id,qty) VALUES(?,?,?) ON CONFLICT(user_id,item_id) DO UPDATE SET qty=inventory.qty+excluded.qty', [u, id, qty]);
export async function takeItem(env: Env, u: string, id: string, qty = 1) {
  const n = await env.q.run('UPDATE inventory SET qty=qty-? WHERE user_id=? AND item_id=? AND qty>=?', [qty, u, id, qty]); if (!n) fail(`You do not have ${qty}x ${ITEMS[id]?.name ?? id}.`);
  await env.q.run('DELETE FROM inventory WHERE user_id=? AND item_id=? AND qty=0', [u, id]);
}
export const bag = (env: Env, u: string) => env.q.all('SELECT item_id,qty,level FROM inventory WHERE user_id=? AND qty>0 ORDER BY item_id', [u]);
export const findItem = (q: string, need?: Item['type'][]) => { const it = itemByName(q); if (!it) fail(`Unknown item "${q}". See .shop`); if (need && !need.includes(it.type)) fail(`${it.name} is a ${it.type}, not ${need.join('/')}.`); return it; };
export async function buyItem(env: Env, u: string, it: Item, qty: number, kind = 'shop') {
  if (!it.shop && it.id !== 'stand_serum') fail(`${it.name} is not sold in the shop.`); if (!Number.isInteger(qty) || qty < 1 || qty > 1000) fail('Quantity must be 1-1000.');
  return tx(env, async e => { await debit(e, u, it.price * qty, `${kind}:${it.id}`, { meta: { qty } }); await addItem(e, u, it.id, qty); return it.price * qty; });
}
export async function sellItem(env: Env, u: string, it: Item, qty: number) {
  if (!it.sell) fail(`${it.name} cannot be sold.`); return tx(env, async e => { await takeItem(e, u, it.id, qty); await credit(e, u, it.sell * qty, 'sell:' + it.id, { meta: { qty } }); return it.sell * qty; });
}
export async function equip(env: Env, u: string, it: Item) {
  const slot = slotOf(it); if (!slot) fail(`${it.name} cannot be equipped.`);
  return tx(env, async e => {
    const cur = await e.q.get('SELECT item_id,level FROM equipment WHERE user_id=? AND slot=?', [u, slot]);
    const inv = await e.q.get('SELECT level FROM inventory WHERE user_id=? AND item_id=? AND qty>0', [u, it.id]); if (!inv) fail(`You do not own ${it.name}.`);
    await takeItem(e, u, it.id, 1);
    if (cur) { await addItem(e, u, cur.item_id, 1); await e.q.run('UPDATE inventory SET level=? WHERE user_id=? AND item_id=?', [cur.level, u, cur.item_id]); }
    await e.q.run('INSERT INTO equipment(user_id,slot,item_id,level) VALUES(?,?,?,?) ON CONFLICT(user_id,slot) DO UPDATE SET item_id=excluded.item_id, level=excluded.level', [u, slot, it.id, inv.level]);
    return slot;
  });
}
export const gatherLoot = (rng: () => number, table: [string, number][]) => { const tot = table.reduce((s, x) => s + x[1], 0); let r = rng() * tot; for (const [id, w] of table) { r -= w; if (r < 0) return id; } return table[0][0]; };
