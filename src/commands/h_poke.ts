import { def, box, me, T, fail, type Command, type Ctx } from './kit.ts';
import { SPECIES } from '../data/collectibles.ts';
import { takeItem } from '../engine/items.ts';
import { newFighter, newState, autoplay } from '../engine/combat.ts';
import { weighted, uid, fmt, clamp, rint } from '../core/util.ts';
import { needCd, track, credit } from '../engine/core.ts';
import { gsGet, gsSet, gsDel } from '../engine/gs.ts';
import { grantXp } from '../engine/players.ts';
const S = 'pokemon';
const stat = (b: number, lv: number) => Math.round(b * (1 + lv / 25));
const fighter = (sp: typeof SPECIES[number], lv: number, id: string, name: string, team: number, ai: boolean) => newFighter({ id, name, team, ai, maxHp: stat(sp.hp, lv) * 3, maxMana: 30, atk: stat(sp.atk, lv) / 2, def: stat(sp.def, lv) / 3, spd: stat(sp.spd, lv) / 2 } as any);
async function mine(c: Ctx) { return c.env.q.all('SELECT * FROM player_pokemon WHERE user_id=? ORDER BY active DESC, level DESC, caught_at', [c.user.id]); }
function find(rows: any[], q: string) { q = (q || '').toLowerCase(); if (/^\d+$/.test(q)) return rows[Number(q) - 1]; return rows.find(r => (r.nickname || '').toLowerCase() === q || r.species === q || SPECIES.find(s => s.id === r.species)?.name.toLowerCase() === q); }
export const poke: Command[] = [
  def('pc', S, 'Your Pokémon storage', async c => { await me(c); const rows = await mine(c); return T(box('ᴘᴄ', rows.length ? rows.map((r, i) => { const s = SPECIES.find(x => x.id === r.species)!; return `${i + 1}. ${r.active ? '⭐' : '▫️'} ${r.nickname || s.name} (${s.name}) Lv${r.level} ${s.type}`; }) : ['Empty. Catch one with .pokemon catch'])); }),
  def('pokemon', S, 'Pokémon: .pokemon (wild encounter) / .pokemon catch', async c => {
    const pr = await me(c); const sub = (c.args[0] || '').toLowerCase();
    const wild = () => gsGet(c.env, c.user.id, 'wild', 120e3);
    if (sub === 'catch') {
      const w = await wild(); if (!w) fail('No wild Pokémon. Use .pokemon to find one.'); const ball = (c.args[1] || 'pokeball').toLowerCase().includes('great') ? 'great_ball' : 'pokeball'; await takeItem(c.env, c.user.id, ball, 1);
      const sp = SPECIES.find(s => s.id === w.species)!; const rate = clamp((ball === 'great_ball' ? 0.65 : 0.45) * (1 - w.level / 120) * (sp.weight / 60 + 0.5), 0.1, 0.9);
      await gsDel(c.env, c.user.id, 'wild');
      if (c.env.rng() < rate) { const n = Number((await c.env.q.get('SELECT COUNT(*) AS c FROM player_pokemon WHERE user_id=?', [c.user.id]))!.c); if (n >= 50) fail('PC is full (50). .pokerelease one first.'); await c.env.q.run('INSERT INTO player_pokemon(id,user_id,species,level,active,caught_at) VALUES(?,?,?,?,?,?)', [uid(), c.user.id, sp.id, w.level, n === 0 ? 1 : 0, c.env.now]); await track(c.env, c.user.id, 'catch'); return T(`🎉 Gotcha! ${sp.name} Lv${w.level} was caught!`); }
      return T(`💨 ${sp.name} broke free and fled! (catch chance was ${(rate * 100).toFixed(0)}%)`);
    }
    await needCd(c.env, c.user.id, 'wild', 20e3, 'Searching'); const sp = weighted(c.env.rng, SPECIES, s => s.weight); const lv = clamp(rint(c.env.rng, 2, 8 + Math.floor(Number(pr.p.level) / 3)), 2, 60);
    await gsSet(c.env, c.user.id, 'wild', { species: sp.id, level: lv });
    return T(box('ᴡɪʟᴅ', [`A wild ${sp.name} (${sp.type}) Lv${lv} appeared!`, 'Throw a ball within 2 min: .pokemon catch [great]', 'Balls: .buy pokeball']));
  }),
  def('pokemain', S, 'Set your main Pokémon', async c => { await me(c); const r = find(await mine(c), c.args.join(' ')); if (!r) fail('Usage: .pokemain <number|name> (see .pc)'); await c.env.q.run('UPDATE player_pokemon SET active=CASE WHEN id=? THEN 1 ELSE 0 END WHERE user_id=?', [r.id, c.user.id]); return T('⭐ Main Pokémon set.'); }),
  def('pokerelease', S, 'Release a Pokémon for BTG', async c => { await me(c); const r = find(await mine(c), c.args.join(' ')); if (!r) fail('Usage: .pokerelease <number|name>'); const n = await c.env.q.run('DELETE FROM player_pokemon WHERE id=? AND user_id=?', [r.id, c.user.id]); if (n) await credit(c.env, c.user.id, 100 * r.level, 'poke:release'); return T(`👋 Released. +${fmt(100 * r.level)} BTG.`); }),
  def('poketrain', S, 'Train your main Pokémon (10 min cd)', async c => { await me(c); const rows = await mine(c); const m = rows.find(r => r.active) || rows[0]; if (!m) fail('You have no Pokémon.'); await needCd(c.env, c.user.id, 'poketrain', 600e3, 'Training'); const gain = rint(c.env.rng, 20, 60) + m.level * 3; let xp = Number(m.xp) + gain, lv = Number(m.level); while (lv < 100 && xp >= lv * 50) { xp -= lv * 50; lv++; } await c.env.q.run('UPDATE player_pokemon SET xp=?, level=? WHERE id=?', [xp, lv, m.id]); return T(`🏋️ ${SPECIES.find(s => s.id === m.species)!.name} gained ${gain} XP${lv > m.level ? ` and reached Lv${lv}!` : '.'}`); }),
  def('pokebattle', S, 'Battle a wild Pokémon with your main (auto-sim)', async c => {
    const pr = await me(c); const rows = await mine(c); const m = rows.find(r => r.active) || rows[0]; if (!m) fail('You have no Pokémon.'); await needCd(c.env, c.user.id, 'pokebattle', 120e3, 'Pokémon battle');
    const ms = SPECIES.find(s => s.id === m.species)!, es = weighted(c.env.rng, SPECIES, s => s.weight), el = clamp(m.level + rint(c.env.rng, -3, 3), 1, 100);
    const a = fighter(ms, m.level, 'me', ms.name, 0, false), b = fighter(es, el, 'foe', 'Wild ' + es.name, 1, true); const s = newState([a, b], 'poke', 80); autoplay(s, c.env.rng); const win = s.winner === 'me';
    if (win) { const btg = 150 + el * 20; await credit(c.env, c.user.id, btg, 'poke:win'); await grantXp(c.env, c.user.id, 40 + el * 5); await c.env.q.run('UPDATE player_pokemon SET wins=wins+1, xp=xp+? WHERE id=?', [el * 5, m.id]); return T(`⚔️ ${ms.name} defeated ${b.name}! +${fmt(btg)} BTG`); }
    return T(`💀 ${ms.name} lost to ${b.name}. Train with .poketrain`);
  }),
];
