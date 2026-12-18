export type ItemType = 'weapon' | 'armor' | 'accessory' | 'consumable' | 'mineral' | 'artifact' | 'material';
export interface Item { id: string; name: string; type: ItemType; rarity: string; price: number; sell: number; emoji: string; desc: string;
  stats?: { atk?: number; def?: number; spd?: number; hp?: number; mana?: number; crit?: number }; use?: { hp?: number; mana?: number; xp?: number; buff?: [string, number, number]; serum?: boolean; pet?: boolean }; shop?: boolean }
const I: Item[] = [
  { id: 'wooden_sword', name: 'Wooden Sword', type: 'weapon', rarity: 'common', price: 500, sell: 150, emoji: '🗡️', desc: 'Better than fists.', stats: { atk: 8 }, shop: true },
  { id: 'iron_blade', name: 'Iron Blade', type: 'weapon', rarity: 'common', price: 3000, sell: 900, emoji: '⚔️', desc: 'Reliable steel.', stats: { atk: 25 }, shop: true },
  { id: 'steel_katana', name: 'Steel Katana', type: 'weapon', rarity: 'rare', price: 12000, sell: 3600, emoji: '🗡️', desc: 'Folded a thousand times.', stats: { atk: 70, crit: 0.02 }, shop: true },
  { id: 'mythril_spear', name: 'Mythril Spear', type: 'weapon', rarity: 'epic', price: 40000, sell: 12000, emoji: '🔱', desc: 'Light, long, lethal.', stats: { atk: 180, spd: 10 }, shop: true },
  { id: 'shadow_dagger', name: 'Shadow Dagger', type: 'weapon', rarity: 'epic', price: 120000, sell: 36000, emoji: '🗡️', desc: 'Drinks the light.', stats: { atk: 400, crit: 0.06, spd: 25 }, shop: true },
  { id: 'demon_fang', name: "Demon Monarch's Fang", type: 'weapon', rarity: 'legendary', price: 400000, sell: 120000, emoji: '👹', desc: 'Whispers when drawn.', stats: { atk: 1000, crit: 0.1 }, shop: true },
  { id: 'leather_vest', name: 'Leather Vest', type: 'armor', rarity: 'common', price: 800, sell: 240, emoji: '🦺', desc: 'Basic protection.', stats: { def: 10 }, shop: true },
  { id: 'chainmail', name: 'Chainmail', type: 'armor', rarity: 'rare', price: 6000, sell: 1800, emoji: '🛡️', desc: 'Rings of iron.', stats: { def: 40, hp: 100 }, shop: true },
  { id: 'knight_plate', name: "Knight's Plate", type: 'armor', rarity: 'epic', price: 60000, sell: 18000, emoji: '🛡️', desc: 'Forged for sieges.', stats: { def: 150, hp: 600 }, shop: true },
  { id: 'shadow_cloak', name: 'Shadow Cloak', type: 'armor', rarity: 'legendary', price: 250000, sell: 75000, emoji: '🧥', desc: 'Woven from dusk.', stats: { def: 300, spd: 50, hp: 1500 }, shop: true },
  { id: 'lucky_charm', name: 'Lucky Charm', type: 'accessory', rarity: 'rare', price: 15000, sell: 4500, emoji: '🍀', desc: 'Nudges the dice.', stats: { crit: 0.04 }, shop: true },
  { id: 'mana_ring', name: 'Mana Ring', type: 'accessory', rarity: 'rare', price: 20000, sell: 6000, emoji: '💍', desc: 'A pool of stored mana.', stats: { mana: 300, spd: 5 }, shop: true },
  { id: 'health_potion', name: 'Health Potion', type: 'consumable', rarity: 'common', price: 300, sell: 90, emoji: '🧪', desc: 'Restores 50% HP.', use: { hp: 0.5 }, shop: true },
  { id: 'mana_potion', name: 'Mana Potion', type: 'consumable', rarity: 'common', price: 300, sell: 90, emoji: '💙', desc: 'Restores 50% mana.', use: { mana: 0.5 }, shop: true },
  { id: 'xp_scroll', name: 'XP Scroll', type: 'consumable', rarity: 'rare', price: 5000, sell: 1500, emoji: '📜', desc: 'Grants 10% of a level.', use: { xp: 0.1 }, shop: true },
  { id: 'shield_charm', name: 'Shield Charm', type: 'consumable', rarity: 'rare', price: 2500, sell: 750, emoji: '🧿', desc: '6h protection from .rob.', use: { buff: ['shield', 6 * 3600e3, 1] }, shop: true },
  { id: 'pokeball', name: 'Poké Ball', type: 'consumable', rarity: 'common', price: 500, sell: 150, emoji: '⚪', desc: 'Catches wild Pokémon.', shop: true },
  { id: 'great_ball', name: 'Great Ball', type: 'consumable', rarity: 'rare', price: 2000, sell: 600, emoji: '🔵', desc: 'Better catch rate.', shop: true },
  { id: 'pet_food', name: 'Pet Food', type: 'consumable', rarity: 'common', price: 100, sell: 30, emoji: '🍖', desc: 'Feeds your pet.', use: { pet: true }, shop: true },
  { id: 'stand_serum', name: 'Stand Serum', type: 'consumable', rarity: 'epic', price: 25000, sell: 7500, emoji: '💉', desc: 'Awakens a Stand when drunk.', use: { serum: true } },
  { id: 'iron_ore', name: 'Iron Ore', type: 'mineral', rarity: 'common', price: 0, sell: 50, emoji: '🪨', desc: 'Dull but useful.' },
  { id: 'silver_ore', name: 'Silver Ore', type: 'mineral', rarity: 'common', price: 0, sell: 150, emoji: '⚪', desc: 'Pale and bright.' },
  { id: 'gold_ore', name: 'Gold Ore', type: 'mineral', rarity: 'rare', price: 0, sell: 500, emoji: '🟡', desc: 'Heavy and warm.' },
  { id: 'mythril_ore', name: 'Mythril Ore', type: 'mineral', rarity: 'epic', price: 0, sell: 2000, emoji: '🔷', desc: 'Impossibly light.' },
  { id: 'mana_crystal', name: 'Mana Crystal', type: 'mineral', rarity: 'legendary', price: 0, sell: 5000, emoji: '💎', desc: 'Condensed mana.' },
  { id: 'ancient_coin', name: 'Ancient Coin', type: 'artifact', rarity: 'rare', price: 0, sell: 1500, emoji: '🪙', desc: 'From a forgotten empire.' },
  { id: 'cursed_relic', name: 'Cursed Relic', type: 'artifact', rarity: 'epic', price: 0, sell: 6000, emoji: '🗿', desc: 'Hums with malice.' },
  { id: 'dragon_scale', name: 'Dragon Scale', type: 'artifact', rarity: 'legendary', price: 0, sell: 12000, emoji: '🐲', desc: 'Warm to the touch.' },
  { id: 'void_shard', name: 'Void Shard', type: 'artifact', rarity: 'mythic', price: 0, sell: 30000, emoji: '🌑', desc: 'A sliver of nothing.' },
  { id: 'carp', name: 'Carp', type: 'material', rarity: 'common', price: 0, sell: 80, emoji: '🐟', desc: 'Fish.' },
  { id: 'salmon', name: 'Salmon', type: 'material', rarity: 'common', price: 0, sell: 200, emoji: '🍣', desc: 'Fish.' },
  { id: 'golden_koi', name: 'Golden Koi', type: 'material', rarity: 'epic', price: 0, sell: 1500, emoji: '🐠', desc: 'Lucky fish.' },
  { id: 'abyss_eel', name: 'Abyss Eel', type: 'material', rarity: 'legendary', price: 0, sell: 5000, emoji: '🐍', desc: 'Glows faintly.' },
  { id: 'wolf_pelt', name: 'Wolf Pelt', type: 'material', rarity: 'common', price: 0, sell: 120, emoji: '🐺', desc: 'Warm.' },
  { id: 'boar_tusk', name: 'Boar Tusk', type: 'material', rarity: 'common', price: 0, sell: 250, emoji: '🦷', desc: 'Sharp.' },
  { id: 'drake_fang', name: 'Drake Fang', type: 'material', rarity: 'epic', price: 0, sell: 2500, emoji: '🦴', desc: 'Prized by smiths.' },
  { id: 'wheat', name: 'Wheat', type: 'material', rarity: 'common', price: 0, sell: 60, emoji: '🌾', desc: 'Crop.' },
  { id: 'herb', name: 'Healing Herb', type: 'material', rarity: 'common', price: 0, sell: 200, emoji: '🌿', desc: 'Crop.' },
  { id: 'mana_bloom', name: 'Mana Bloom', type: 'material', rarity: 'rare', price: 0, sell: 900, emoji: '💠', desc: 'Crop.' },
];
export const ITEMS: Record<string, Item> = Object.fromEntries(I.map(i => [i.id, i]));
export const itemByName = (q: string): Item | undefined => {
  q = q.toLowerCase().replace(/[^a-z0-9]/g, '');
  return I.find(i => i.id.replace(/_/g, '') === q) || I.find(i => i.name.toLowerCase().replace(/[^a-z0-9]/g, '') === q) || I.find(i => i.name.toLowerCase().replace(/[^a-z0-9]/g, '').startsWith(q) && q.length >= 3);
};
export const slotOf = (i: Item) => i.type === 'weapon' ? 'weapon' : i.type === 'armor' ? 'armor' : i.type === 'accessory' ? 'accessory' : null;
export const GATHER = {
  mine: [['iron_ore', 50], ['silver_ore', 30], ['gold_ore', 14], ['mythril_ore', 5], ['mana_crystal', 1]],
  dig: [['iron_ore', 30], ['ancient_coin', 35], ['cursed_relic', 20], ['dragon_scale', 10], ['void_shard', 5]],
  fish: [['carp', 50], ['salmon', 30], ['golden_koi', 15], ['abyss_eel', 5]],
  hunt: [['wolf_pelt', 55], ['boar_tusk', 32], ['drake_fang', 13]],
  farm: [['wheat', 55], ['herb', 33], ['mana_bloom', 12]],
} as Record<string, [string, number][]>;
