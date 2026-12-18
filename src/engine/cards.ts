import type { Env } from './core.ts';
import { adjust, track } from './core.ts';
import { GameError } from '../core/errors.ts';
import { CARDS, CARD_RARITIES, CARD_WEIGHT, CARD_EMOJI } from '../data/collectibles.ts';
import { weighted } from '../core/util.ts';

export const SHOP_PACKS = {
  basic: { label: 'Basic Pack', coins: 500, cards: 3, min: 'common' },
  royal: { label: 'Royal Pack', coins: 1500, cards: 5, min: 'common' },
  monarch: { label: 'Monarch Pack', coins: 5000, cards: 7, min: 'epic' },
} as const;
export const BTG_PACK = { btg: 3000, cards: 3 };
export const COLLECT_CD = 2 * 3600e3, COLLECT_CD_PREMIUM = 3600e3;
export const MILESTONES = [
  { n: 25, coins: 500, title: 'Collector' }, { n: 50, coins: 1500, title: 'Card Master' }, { n: 100, coins: 5000, title: 'Royal Collector' },
  { n: 150, coins: 0, title: 'Monarch Collector', pack: 'monarch' as const }, { n: 200, coins: 0, title: 'Abyss Collector', abyssal: true, border: 'Abyssal border' },
];
const rank = (r: string) => CARD_RARITIES.indexOf(r as any);
export const findCardDef = (q: string) => { q = q.toLowerCase().trim(); return CARDS.find(x => x.id === q || x.name.toLowerCase() === q) ?? (q ? CARDS.find(x => x.name.toLowerCase().includes(q)) : undefined); };
export function drawCard(rng: () => number, min: string = 'common') { const pool = CARDS.filter(c => rank(c.rarity) >= rank(min)); return weighted(rng, pool, c => CARD_WEIGHT[c.rarity]); }
export async function giveCard(env: Env, u: string, cardId: string, n = 1) {
  const had = await env.q.get('SELECT qty FROM player_cards WHERE user_id=? AND card_id=?', [u, cardId]);
  await env.q.run('INSERT INTO player_cards(user_id,card_id,qty,level,acquired_at) VALUES(?,?,?,1,?) ON CONFLICT(user_id,card_id) DO UPDATE SET qty=player_cards.qty+?', [u, cardId, n, env.now, n]);
  return { fresh: !had || Number(had.qty) === 0, qty: Number(had?.qty ?? 0) + n };
}
const meta = async (env: Env, u: string) => { await env.q.run('INSERT INTO card_meta(user_id) VALUES(?) ON CONFLICT DO NOTHING', [u]); return (await env.q.get('SELECT * FROM card_meta WHERE user_id=?', [u]))!; };
export const cardMeta = meta;
export const distinctOwned = async (env: Env, u: string) => Number((await env.q.get('SELECT COUNT(*) AS c FROM player_cards WHERE user_id=? AND qty>0', [u]))!.c);
export interface Drawn { id: string; name: string; rarity: string; power: number; art: string; fresh: boolean; qty: number }
const fmtLine = (d: Drawn) => `${CARD_EMOJI[d.rarity]} ${d.name} (${d.rarity}, power ${d.power})${d.fresh ? ' ✨NEW' : ` x${d.qty}`}`;
export const drawnLine = fmtLine;
/** Opens a pack: `count` cards, at least `min` rarity on the LAST card (guarantee). Awards milestones. Call inside a tx. */
export async function openPack(env: Env, u: string, count: number, min: string = 'common', guaranteeMin = false) {
  const out: Drawn[] = [];
  for (let i = 0; i < count; i++) { const d = drawCard(env.rng, guaranteeMin ? min : 'common'); const g = await giveCard(env, u, d.id); out.push({ id: d.id, name: d.name, rarity: d.rarity, power: d.power, art: d.art, ...g }); }
  await env.q.run('INSERT INTO card_meta(user_id,packs_opened) VALUES(?,1) ON CONFLICT(user_id) DO UPDATE SET packs_opened=card_meta.packs_opened+1', [u]);
  await track(env, u, 'card', count);
  const rewards = await checkMilestones(env, u);
  return { cards: out, rewards };
}
export async function checkMilestones(env: Env, u: string): Promise<string[]> {
  const m = await meta(env, u), done: number[] = JSON.parse(m.milestones || '[]'), n = await distinctOwned(env, u), out: string[] = [];
  for (const ms of MILESTONES) {
    if (n < ms.n || done.includes(ms.n)) continue; done.push(ms.n);
    await env.q.run('UPDATE card_meta SET milestones=? WHERE user_id=?', [JSON.stringify(done), u]);
    await env.q.run('INSERT INTO player_titles(user_id,title,granted_at) VALUES(?,?,?) ON CONFLICT DO NOTHING', [u, ms.title, env.now]);
    const parts = [`🏅 ${ms.n} cards: title "${ms.title}"`];
    if (ms.coins) { await adjust(env, u, 'coins', ms.coins, 'card:milestone', { idem: `cardms:${u}:${ms.n}` }); parts.push(`+${ms.coins} Coins`); }
    if ('pack' in ms && ms.pack) { for (let i = 0; i < SHOP_PACKS.monarch.cards; i++) { const d = drawCard(env.rng, 'epic'); await giveCard(env, u, d.id); parts.push(`${CARD_EMOJI[d.rarity]} ${d.name}`); } }
    if ('abyssal' in ms && ms.abyssal) { const ab = CARDS.find(c => c.rarity === 'abyssal')!; await giveCard(env, u, ab.id); parts.push(`+1 ${ab.name}`); await env.q.run('UPDATE card_meta SET border=? WHERE user_id=?', [ms.border, u]); parts.push('profile border: ' + ms.border); }
    out.push(parts.join(' · '));
  }
  return out;
}
/** 20% chance of a card after a battle win. Returns a line or ''. Call inside the settle tx. */
export async function winDrop(env: Env, u: string, kind: 'battle' | 'war' = 'battle'): Promise<string> {
  if (kind === 'battle' && env.rng() >= 0.2) return '';
  const d = drawCard(env.rng, kind === 'war' ? 'legendary' : 'common'); const g = await giveCard(env, u, d.id); await checkMilestones(env, u);
  return `🃏 Card drop: ${fmtLine({ ...d, ...g })}`;
}
export async function buyShopPack(env: Env, u: string, key: keyof typeof SHOP_PACKS) {
  const p = SHOP_PACKS[key]; if (!p) throw new GameError('Unknown pack. Use .cardshop');
  await adjust(env, u, 'coins', -p.coins, 'card:shop:' + key);
  const out: Drawn[] = [];
  for (let i = 0; i < p.cards; i++) { const min = p.min === 'epic' ? 'epic' : 'common'; const d = drawCard(env.rng, min); const g = await giveCard(env, u, d.id); out.push({ id: d.id, name: d.name, rarity: d.rarity, power: d.power, art: d.art, ...g }); }
  await env.q.run('INSERT INTO card_meta(user_id,packs_opened) VALUES(?,1) ON CONFLICT(user_id) DO UPDATE SET packs_opened=card_meta.packs_opened+1', [u]);
  await track(env, u, 'card', p.cards);
  return { pack: p, cards: out, rewards: await checkMilestones(env, u) };
}
