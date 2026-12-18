// Cards, Stands, Pokémon catalogs. Cards/Stands are seeded into DB tables (real records); Pokémon species are static.
export const RARITIES = ['common', 'rare', 'epic', 'legendary', 'mythic'] as const;
export const RARITY_EMOJI: Record<string, string> = { common: '⚪', rare: '🔵', epic: '🟣', legendary: '🟡', mythic: '🔴' };
export const RARITY_WEIGHT: Record<string, number> = { common: 58, rare: 26, epic: 11, legendary: 4.5, mythic: 0.5 };
export const ART = ['hero-monarch-army', 'arise-split', 'shadow-giant', 'throne-dragon', 'moon-hunter', 'rain-hunter', 'combat-manga', 'reach-hand', 'banner-arise', 'collage', 'crystal-hall', 'dragon-knight', 'shadow-army-wide'];
// ---- MADOKA cards: 200 cards, each = 1 of the 71 pathways + a character ----
import { PATHWAYS } from './pathways.ts';
export const CARD_RARITIES = ['common', 'rare', 'epic', 'legendary', 'monarch', 'abyssal'] as const;
export const CARD_EMOJI: Record<string, string> = { common: '⚪', rare: '🔵', epic: '🟣', legendary: '🟡', monarch: '🔴', abyssal: '⚫' };
export const CARD_WEIGHT: Record<string, number> = { common: 55, rare: 25, epic: 12, legendary: 6, monarch: 1.5, abyssal: 0.5 };
export const CARD_COUNTS: Record<string, number> = { common: 110, rare: 50, epic: 24, legendary: 12, monarch: 3, abyssal: 1 };
const PW: Record<string, [number, number]> = { common: [10, 24], rare: [25, 44], epic: [45, 64], legendary: [65, 84], monarch: [85, 95], abyssal: [100, 100] };
export const CARD_SELL: Record<string, number> = { common: 200, rare: 800, epic: 3000, legendary: 12000, monarch: 40000, abyssal: 100000 };
const SUF: Record<string, string[]> = {
  common: ['Scout', 'Initiate', 'Apprentice', 'Wanderer', 'Acolyte', 'Squire', 'Recruit', 'Novice', 'Runner', 'Cadet'],
  rare: ['Adept', 'Warden', 'Duelist', 'Seeker', 'Sentinel', 'Stalker', 'Ranger'],
  epic: ['Commander', 'Paladin', 'Assassin', 'Archmage', 'Warlord'],
  legendary: ['Sovereign', 'Champion', 'Overlord', 'Titan'],
  monarch: ['Monarch', 'Emperor', 'Ascendant'], abyssal: ['Abyssal Lord'],
};
export const CARD_BORDER = 'Abyssal border';
export const CARDS = (() => { const out: { id: string; name: string; rarity: string; power: number; art: string; series: string; description: string; pathway: string; character: string }[] = []; let i = 0;
  for (const r of CARD_RARITIES) { const n = CARD_COUNTS[r], [lo, hi] = PW[r];
    for (let k = 0; k < n; k++, i++) { const pw = PATHWAYS[i % PATHWAYS.length].name, ch = SUF[r][(Math.floor(i / PATHWAYS.length) + (i % PATHWAYS.length)) % SUF[r].length], name = `${pw} ${ch}`;
      out.push({ id: 'c' + String(i + 1).padStart(3, '0'), name, rarity: r, power: n > 1 ? lo + Math.floor((hi - lo) * k / (n - 1)) : lo, art: ART[i % ART.length], series: 'Madoka Cards', pathway: pw, character: ch, description: `A ${r} Madoka card of the ${pw} Pathway: ${name}.` }); } }
  return out; })();

export interface StandDef { id: string; name: string; rarity: string; ability_name: string; ability_desc: string; ability_kind: string; power: number; speed: number; range_: number; durability: number; precision_: number; potential: number; art: string }
const S = (id: string, name: string, rarity: string, an: string, ad: string, kind: string, st: number[], art: string): StandDef => ({ id, name, rarity, ability_name: an, ability_desc: ad, ability_kind: kind, power: st[0], speed: st[1], range_: st[2], durability: st[3], precision_: st[4], potential: st[5], art });
export const STANDS: StandDef[] = [
  S('pale_whisper', 'Pale Whisper', 'common', 'Hush Strike', 'A quiet blow that slips past guard.', 'pierce', [2, 3, 2, 2, 2, 2], 'moon-hunter'),
  S('iron_echo', 'Iron Echo', 'common', 'Echoing Fist', 'A heavy strike that rings twice.', 'burst', [3, 2, 1, 3, 2, 2], 'combat-manga'),
  S('crimson_tide', 'Crimson Tide', 'rare', 'Blood Wave', 'Drains life through a crimson surge.', 'lifesteal', [3, 3, 3, 3, 3, 3], 'dragon-knight'),
  S('stormcaller', 'Stormcaller', 'rare', 'Thunderclap', 'Stuns the target with a thunderclap.', 'stun', [3, 4, 3, 2, 3, 3], 'rain-hunter'),
  S('chrono_mirage', 'Chrono Mirage', 'epic', 'Stolen Second', 'Bends time for a free extra strike.', 'burst', [4, 4, 3, 3, 4, 4], 'reach-hand'),
  S('void_marionette', 'Void Marionette', 'epic', 'Puppet Strings', 'Binds and drains the enemy.', 'stun', [4, 3, 4, 4, 4, 4], 'shadow-giant'),
  S('aurora_sovereign', 'Aurora Sovereign', 'legendary', 'Dawn Verdict', 'A beam of light that heals its wielder.', 'heal', [5, 4, 4, 4, 4, 5], 'crystal-hall'),
  S('eclipse_requiem', 'Eclipse Requiem', 'legendary', 'Total Eclipse', 'Blinding darkness and a crushing blow.', 'pierce', [5, 5, 4, 4, 5, 5], 'arise-split'),
  S('fools_gambit', "Fool's Gambit", 'mythic', 'All or Nothing', 'Spins fortune: wildly high or low damage.', 'gamble', [5, 5, 5, 4, 5, 6], 'collage'),
  S('the_architect', 'The Architect', 'mythic', 'System Override', 'Rewrites the fight: huge damage and a shield.', 'burst', [6, 5, 5, 5, 5, 6], 'throne-dragon'),
];
export const STAND_PRICE = { serum: 25000, box: 10000 };
export interface Species { id: string; name: string; type: string; hp: number; atk: number; def: number; spd: number; weight: number }
const P = (id: string, name: string, type: string, hp: number, atk: number, def: number, spd: number, weight: number): Species => ({ id, name, type, hp, atk, def, spd, weight });
export const SPECIES: Species[] = [
  P('rattata', 'Rattata', 'Normal', 30, 56, 35, 72, 60), P('pidgey', 'Pidgey', 'Flying', 40, 45, 40, 56, 60), P('caterpie', 'Caterpie', 'Bug', 45, 30, 35, 45, 60),
  P('zubat', 'Zubat', 'Poison', 40, 45, 35, 55, 50), P('geodude', 'Geodude', 'Rock', 40, 80, 100, 20, 50), P('magikarp', 'Magikarp', 'Water', 20, 10, 55, 80, 50),
  P('pikachu', 'Pikachu', 'Electric', 35, 55, 40, 90, 25), P('eevee', 'Eevee', 'Normal', 55, 55, 50, 55, 25), P('growlithe', 'Growlithe', 'Fire', 55, 70, 45, 60, 25),
  P('abra', 'Abra', 'Psychic', 25, 20, 15, 90, 22), P('machop', 'Machop', 'Fighting', 70, 80, 50, 35, 22), P('gastly', 'Gastly', 'Ghost', 30, 35, 30, 80, 20),
  P('onix', 'Onix', 'Rock', 35, 45, 160, 70, 12), P('snorlax', 'Snorlax', 'Normal', 160, 110, 65, 30, 8), P('gyarados', 'Gyarados', 'Water', 95, 125, 79, 81, 7),
  P('dragonite', 'Dragonite', 'Dragon', 91, 134, 95, 80, 3), P('gengar', 'Gengar', 'Ghost', 60, 65, 60, 110, 5), P('charizard', 'Charizard', 'Fire', 78, 84, 78, 100, 4),
  P('lapras', 'Lapras', 'Water', 130, 85, 80, 60, 5), P('mewtwo', 'Mewtwo', 'Psychic', 106, 110, 90, 130, 0.4),
];
