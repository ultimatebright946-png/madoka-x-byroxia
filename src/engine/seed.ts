import type { Queryable } from '../db/types.ts';
import { CARDS, STANDS } from '../data/collectibles.ts';
/** Upserts catalog definitions (cards, stands) so FK inserts work. Idempotent. */
export async function seedCatalog(q: Queryable) {
  for (const c of CARDS) await q.run('INSERT INTO card_defs(id,name,rarity,power,art,series,description) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, rarity=excluded.rarity, power=excluded.power, art=excluded.art, series=excluded.series, description=excluded.description', [c.id, c.name, c.rarity, c.power, c.art, c.series, c.description]);
  for (const s of STANDS) await q.run('INSERT INTO stand_defs(id,name,rarity,ability_name,ability_desc,ability_kind,power,speed,range_,durability,precision_,potential,art) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, rarity=excluded.rarity, ability_name=excluded.ability_name, ability_desc=excluded.ability_desc, ability_kind=excluded.ability_kind, power=excluded.power, speed=excluded.speed, range_=excluded.range_, durability=excluded.durability, precision_=excluded.precision_, potential=excluded.potential, art=excluded.art', [s.id, s.name, s.rarity, s.ability_name, s.ability_desc, s.ability_kind, s.power, s.speed, s.range_, s.durability, s.precision_, s.potential, s.art]);
}
