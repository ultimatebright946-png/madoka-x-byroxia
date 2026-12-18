export const xpNeeded = (lvl: number) => 100 * lvl * lvl;          // matches "Level 500 (0/25,000,000 XP)"
export const MAX_LEVEL = 1000;
export interface Mods { hp?: number; mana?: number; atk?: number; def?: number; spd?: number }
export const RACES: Record<string, { name: string; mods: Mods; desc: string }> = {
  human: { name: 'Human', mods: { hp: 1, atk: 1, def: 1, spd: 1, mana: 1 }, desc: 'Balanced and adaptable.' },
  magma: { name: 'Magma Elemental', mods: { atk: 1.15, def: 1.1, spd: 0.9 }, desc: 'Molten power, slow of foot.' },
  wraith: { name: 'Shadow Wraith', mods: { spd: 1.2, atk: 1.05, hp: 0.9 }, desc: 'Swift, fragile, deadly.' },
  frost: { name: 'Frost Giant', mods: { hp: 1.25, def: 1.1, spd: 0.85 }, desc: 'A mountain of ice and vitality.' },
  elf: { name: 'Storm Elf', mods: { mana: 1.3, spd: 1.1, def: 0.9 }, desc: 'Channelers of lightning.' },
  dragonkin: { name: 'Dragonkin', mods: { atk: 1.1, def: 1.1, hp: 1.1, mana: 1.1 }, desc: 'Draconic blood in every vein.' },
  primal: { name: 'Primal Elemental', mods: { atk: 1.12, hp: 1.12, mana: 1.12 }, desc: 'Raw, untamed elemental force.' },
};
export const CLASSES: Record<string, { name: string; mods: Mods; desc: string }> = {
  fighter: { name: 'Fighter', mods: { atk: 1.1, hp: 1.05 }, desc: 'Frontline bruiser.' },
  mage: { name: 'Mage', mods: { mana: 1.3, atk: 1.05, def: 0.9 }, desc: 'Arcane artillery.' },
  assassin: { name: 'Assassin', mods: { spd: 1.25, atk: 1.1, hp: 0.9 }, desc: 'Strikes first, strikes twice.' },
  tank: { name: 'Tank', mods: { def: 1.3, hp: 1.2, atk: 0.9 }, desc: 'Immovable.' },
  healer: { name: 'Healer', mods: { mana: 1.2, hp: 1.1, def: 1.05 }, desc: 'Keeps the party alive.' },
  ranger: { name: 'Ranger', mods: { spd: 1.15, atk: 1.1 }, desc: 'Precision from a distance.' },
};
export const AFFINITIES = ['Fire', 'Water', 'Wind', 'Earth', 'Lightning', 'Shadow', 'Light', 'Void'] as const;
const BEATS: Record<string, string> = { Fire: 'Wind', Wind: 'Earth', Earth: 'Lightning', Lightning: 'Water', Water: 'Fire' };
export function affinityMult(a?: string | null, d?: string | null) {
  if (!a || !d) return 1;
  if (BEATS[a] === d) return 1.25; if (BEATS[d] === a) return 0.8;
  if ((a === 'Shadow' && d === 'Light') || (a === 'Light' && d === 'Shadow')) return 1.15;
  return 1;
}
export const RANKS: [number, string][] = [[1, 'Novice'], [5, 'E-Rank Hunter'], [15, 'D-Rank Hunter'], [30, 'C-Rank Hunter'], [50, 'B-Rank Hunter'], [80, 'A-Rank Hunter'], [120, 'S-Rank Hunter'], [200, 'National Level'], [350, 'Shadow Sovereign'], [500, 'Transcendent']];
export const rankFor = (lvl: number) => [...RANKS].reverse().find(r => lvl >= r[0])![1];
export const LOCATIONS: Record<string, { name: string; minLevel: number; cost: number; bias: Record<string, number>; desc: string }> = {
  capital: { name: 'Hunter Association Hall', minLevel: 1, cost: 0, bias: {}, desc: 'The hub. Safe, boring, profitable.' },
  forest: { name: 'Whispering Forest', minLevel: 3, cost: 300, bias: { hunt: 1.6, farm: 1.2 }, desc: 'Game and herbs.' },
  mountain: { name: 'Ironpeak Mountains', minLevel: 8, cost: 1000, bias: { mine: 1.7, dig: 1.3 }, desc: 'Ore-rich cliffs.' },
  coast: { name: 'Stormcoast Harbor', minLevel: 5, cost: 600, bias: { fish: 1.8 }, desc: 'Salt, nets, and sea-monsters.' },
  ruins: { name: 'Forgotten Ruins', minLevel: 15, cost: 3000, bias: { dig: 2, explore: 1.4 }, desc: 'Relics buried under dust.' },
  abyss: { name: 'The Abyss Gate', minLevel: 30, cost: 10000, bias: { explore: 2, hunt: 1.5 }, desc: 'Dangerous and lucrative.' },
};
export const PETS: Record<string, { name: string; price: number; atk: number; def: number; spd: number; emoji: string }> = {
  wolf: { name: 'Shadow Wolf', price: 5000, atk: 0.03, def: 0, spd: 0.02, emoji: '🐺' },
  hawk: { name: 'Storm Hawk', price: 4000, atk: 0.01, def: 0, spd: 0.05, emoji: '🦅' },
  turtle: { name: 'Stone Turtle', price: 4500, atk: 0, def: 0.06, spd: 0, emoji: '🐢' },
  fox: { name: 'Ember Fox', price: 8000, atk: 0.04, def: 0.02, spd: 0.03, emoji: '🦊' },
  drake: { name: 'Baby Drake', price: 25000, atk: 0.06, def: 0.04, spd: 0.04, emoji: '🐉' },
};
export const JOBS = ['Gate Scout', 'Relic Courier', 'Mana Stone Appraiser', 'Guild Clerk', 'Monster Butcher', 'Rune Scribe', 'Hunter Escort'];
export const HIERARCHY = ['creator', 'grandmarshal', 'marshal', 'elite', 'honored'] as const;
export const COUNTRIES_HINT = 'Any name up to 24 characters';
