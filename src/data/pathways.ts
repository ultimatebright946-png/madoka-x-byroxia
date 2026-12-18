export interface Fx { k: string; v?: number; t?: number }
export interface SkillDef { id: string; name: string; desc: string; mult: number; cost: number; cd: number; fx: Fx[]; gamble?: [number, number] }
export interface Stage { name: string; title: string; reqLevel: number; xp: number; cost: number; skill: SkillDef }
export interface Pathway { id: string; name: string; theme: string; desc: string; chooseCost: number; scale: { atk?: number; def?: number; spd?: number; hp?: number; mana?: number; crit?: number }; stages: Stage[] }
// Documented progression (also shown in-game by .pathlevel / .pathway):
//   reach stage i requires: player level >= reqLevel[i], pathway XP >= xp[i], and BTG cost[i].
//   Stage 0 is entered by .choosepath (cost = chooseCost). Pathway XP comes from wins, work, daily, dungeons.
const LV = [5, 12, 25, 40, 60, 90], XP = [0, 300, 1500, 6000, 20000, 60000], COST = [0, 3000, 15000, 60000, 250000, 1000000];
const mk = (pid: string, names: string[], titles: string[], sk: Omit<SkillDef, 'id'>[]): Stage[] =>
  names.map((n, i) => ({ name: n, title: titles[i], reqLevel: LV[i], xp: XP[i], cost: COST[i], skill: { ...sk[i], id: `${pid}.${i + 1}` } }));
type Arch = 'striker' | 'guardian' | 'trickster' | 'mystic' | 'healer' | 'venom' | 'control' | 'cosmic' | 'assassin';
const RANKS = ['Initiate', 'Adept', 'Master', 'Sovereign', 'Paragon', 'Apex'];
const TITLES = ['Awakened', 'Rising', 'Veteran', 'Champion', 'Legend', 'Transcendent'];
const fx = (k: string, v?: number, t?: number): Fx => ({ k, ...(v !== undefined ? { v } : {}), ...(t !== undefined ? { t } : {}) });
/** Archetypes: skill shape + stat scaling. Pathway skill NAMES are generated from the pathway name; effects come from the archetype. */
const ARCH: Record<Arch, { flavor: string; chooseCost: number; scale: Pathway['scale']; sk: (N: string) => Omit<SkillDef, 'id'>[] }> = {
  striker: { flavor: 'raw force and overwhelming offense', chooseCost: 3000, scale: { atk: 0.06, hp: 0.05 }, sk: N => [
    { name: `${N} Strike`, desc: 'A crashing blow.', mult: 1.4, cost: 0.06, cd: 0, fx: [] },
    { name: `${N} Fury`, desc: '+25% attack for 3 turns.', mult: 1.8, cost: 0.10, cd: 3, fx: [fx('atkUp', 0.25, 3)] },
    { name: `${N} Shock`, desc: 'Stuns for 1 turn.', mult: 1.6, cost: 0.12, cd: 4, fx: [fx('stun', undefined, 1)] },
    { name: `${N} Rend`, desc: 'Bleeding cuts.', mult: 2.2, cost: 0.15, cd: 3, fx: [fx('bleed', 0.4, 3)] },
    { name: `${N} Quake`, desc: 'Slows and stuns.', mult: 2.6, cost: 0.2, cd: 5, fx: [fx('slow', 0.3, 2), fx('stun', undefined, 1)] },
    { name: `${N} Annihilation`, desc: 'Armor-piercing devastation.', mult: 3.6, cost: 0.3, cd: 6, fx: [fx('pierce', 0.5)] }] },
  guardian: { flavor: 'unbreakable defense and endurance', chooseCost: 3000, scale: { def: 0.06, hp: 0.06 }, sk: N => [
    { name: `${N} Bash`, desc: 'A steady blow.', mult: 1.2, cost: 0.05, cd: 0, fx: [] },
    { name: `${N} Ward`, desc: 'Absorb 30% max HP.', mult: 0, cost: 0.10, cd: 4, fx: [fx('shield', 0.3)] },
    { name: `${N} Bulwark`, desc: 'Strike and slow the enemy.', mult: 1.5, cost: 0.12, cd: 3, fx: [fx('slow', 0.3, 2)] },
    { name: `${N} Retribution`, desc: 'Counter-strike that stuns.', mult: 1.9, cost: 0.15, cd: 4, fx: [fx('stun', undefined, 1)] },
    { name: `${N} Aegis`, desc: 'Absorb 45% max HP.', mult: 0, cost: 0.2, cd: 5, fx: [fx('shield', 0.45)] },
    { name: `${N} Citadel`, desc: 'Massive blow and a shield.', mult: 3.0, cost: 0.3, cd: 6, fx: [fx('shield', 0.3), fx('pierce', 0.3)] }] },
  trickster: { flavor: 'luck, speed and deception', chooseCost: 2500, scale: { crit: 0.03, spd: 0.04, atk: 0.02 }, sk: N => [
    { name: `${N} Jab`, desc: 'A strike with +30% crit chance.', mult: 1.3, cost: 0.05, cd: 0, fx: [fx('luck', 0.3)] },
    { name: `${N} Gambit`, desc: '+20% crit chance for 3 turns.', mult: 0, cost: 0.08, cd: 4, fx: [fx('critUp', 0.2, 3)] },
    { name: `${N} Veil`, desc: 'Enemy misses 40% of attacks for 3 turns.', mult: 1.0, cost: 0.10, cd: 3, fx: [fx('blind', 0.4, 3)] },
    { name: `${N} Mirage`, desc: 'Evade the next 2 attacks.', mult: 0, cost: 0.12, cd: 5, fx: [fx('evade', 2)] },
    { name: `${N} Wheel`, desc: 'Damage multiplier spins between x0.5 and x3.0.', mult: 1, cost: 0.15, cd: 4, fx: [], gamble: [0.5, 3.0] },
    { name: `${N} Deception`, desc: 'Heavy strike that steals life and mana.', mult: 2.0, cost: 0.25, cd: 6, fx: [fx('lifesteal', 0.25), fx('drain', 0.2)] }] },
  mystic: { flavor: 'mana, flame and arcane power', chooseCost: 3000, scale: { mana: 0.06, atk: 0.04 }, sk: N => [
    { name: `${N} Bolt`, desc: 'A bolt of power.', mult: 1.4, cost: 0.06, cd: 0, fx: [] },
    { name: `${N} Flame`, desc: 'Burning damage for 3 turns.', mult: 1.5, cost: 0.10, cd: 2, fx: [fx('burn', 0.35, 3)] },
    { name: `${N} Siphon`, desc: 'Drains mana from the enemy.', mult: 1.4, cost: 0.12, cd: 3, fx: [fx('drain', 0.25)] },
    { name: `${N} Chains`, desc: 'Slows the enemy.', mult: 1.9, cost: 0.15, cd: 4, fx: [fx('slow', 0.35, 2)] },
    { name: `${N} Nova`, desc: 'Pierces armor and burns.', mult: 2.6, cost: 0.2, cd: 5, fx: [fx('pierce', 0.4), fx('burn', 0.3, 3)] },
    { name: `${N} Cataclysm`, desc: 'Devastating burst.', mult: 3.6, cost: 0.3, cd: 6, fx: [fx('pierce', 0.5), fx('burn', 0.4, 3)] }] },
  healer: { flavor: 'sustain, renewal and radiance', chooseCost: 3000, scale: { def: 0.05, hp: 0.06, mana: 0.05 }, sk: N => [
    { name: `${N} Mend`, desc: 'Heal 30% HP.', mult: 0, cost: 0.08, cd: 3, fx: [fx('heal', 0.3)] },
    { name: `${N} Smite`, desc: 'Burning light.', mult: 1.5, cost: 0.1, cd: 2, fx: [fx('burn', 0.35, 3)] },
    { name: `${N} Guard`, desc: 'Absorb 30% max HP.', mult: 0, cost: 0.12, cd: 4, fx: [fx('shield', 0.3)] },
    { name: `${N} Flare`, desc: 'Blinds the enemy.', mult: 1.8, cost: 0.15, cd: 4, fx: [fx('blind', 0.4, 2)] },
    { name: `${N} Lance`, desc: 'Pierces armor.', mult: 2.4, cost: 0.2, cd: 4, fx: [fx('pierce', 0.5)] },
    { name: `${N} Renewal`, desc: 'Burn and heal.', mult: 3.4, cost: 0.3, cd: 6, fx: [fx('burn', 0.4, 3), fx('heal', 0.25)] }] },
  venom: { flavor: 'poison, decay and attrition', chooseCost: 2500, scale: { atk: 0.04, crit: 0.02, hp: 0.03 }, sk: N => [
    { name: `${N} Sting`, desc: 'A venomous strike.', mult: 1.3, cost: 0.05, cd: 0, fx: [fx('bleed', 0.25, 2)] },
    { name: `${N} Blight`, desc: 'Lingering damage for 4 turns.', mult: 1.2, cost: 0.09, cd: 3, fx: [fx('bleed', 0.35, 4)] },
    { name: `${N} Leech`, desc: 'Steals life.', mult: 1.6, cost: 0.12, cd: 3, fx: [fx('lifesteal', 0.25)] },
    { name: `${N} Miasma`, desc: 'Slows and burns.', mult: 1.8, cost: 0.15, cd: 4, fx: [fx('slow', 0.3, 2), fx('burn', 0.3, 3)] },
    { name: `${N} Plague`, desc: 'Heavy bleeding.', mult: 2.4, cost: 0.2, cd: 5, fx: [fx('bleed', 0.5, 4)] },
    { name: `${N} Extinction`, desc: 'Drains life and mana.', mult: 3.2, cost: 0.3, cd: 6, fx: [fx('lifesteal', 0.3), fx('drain', 0.25)] }] },
  control: { flavor: 'control, stasis and domination', chooseCost: 3000, scale: { spd: 0.04, mana: 0.05, def: 0.03 }, sk: N => [
    { name: `${N} Touch`, desc: 'A binding strike.', mult: 1.3, cost: 0.05, cd: 0, fx: [fx('slow', 0.2, 1)] },
    { name: `${N} Bind`, desc: 'Slows the enemy.', mult: 1.2, cost: 0.1, cd: 3, fx: [fx('slow', 0.4, 3)] },
    { name: `${N} Stasis`, desc: 'Stuns for 1 turn.', mult: 1.4, cost: 0.12, cd: 4, fx: [fx('stun', undefined, 1)] },
    { name: `${N} Dread`, desc: 'Blinds the enemy.', mult: 1.6, cost: 0.15, cd: 4, fx: [fx('blind', 0.4, 3)] },
    { name: `${N} Lock`, desc: 'Slow and stun.', mult: 2.4, cost: 0.2, cd: 5, fx: [fx('slow', 0.35, 2), fx('stun', undefined, 1)] },
    { name: `${N} Dominion`, desc: 'Crushing control strike.', mult: 3.2, cost: 0.3, cd: 6, fx: [fx('stun', undefined, 1), fx('pierce', 0.4)] }] },
  cosmic: { flavor: 'balanced, far-reaching authority', chooseCost: 4000, scale: { atk: 0.03, def: 0.03, spd: 0.02, hp: 0.03, mana: 0.03 }, sk: N => [
    { name: `${N} Edict`, desc: 'A decisive strike.', mult: 1.4, cost: 0.06, cd: 0, fx: [] },
    { name: `${N} Blessing`, desc: '+20% attack for 3 turns.', mult: 0, cost: 0.1, cd: 4, fx: [fx('atkUp', 0.2, 3)] },
    { name: `${N} Mantle`, desc: 'Absorb 35% max HP.', mult: 0, cost: 0.12, cd: 4, fx: [fx('shield', 0.35)] },
    { name: `${N} Decree`, desc: 'Strike and heal.', mult: 2.0, cost: 0.15, cd: 4, fx: [fx('heal', 0.15)] },
    { name: `${N} Eclipse`, desc: 'Pierces armor and slows.', mult: 2.6, cost: 0.2, cd: 5, fx: [fx('pierce', 0.4), fx('slow', 0.3, 2)] },
    { name: `${N} Ascension`, desc: 'Overwhelming authority.', mult: 3.6, cost: 0.3, cd: 6, fx: [fx('pierce', 0.5), fx('heal', 0.2)] }] },
  assassin: { flavor: 'speed, precision and lethal strikes', chooseCost: 2500, scale: { crit: 0.04, spd: 0.04, atk: 0.03 }, sk: N => [
    { name: `${N} Slash`, desc: 'A quick cut with +30% crit chance.', mult: 1.3, cost: 0.05, cd: 0, fx: [fx('luck', 0.3)] },
    { name: `${N} Step`, desc: 'Evade the next 2 attacks.', mult: 0, cost: 0.1, cd: 5, fx: [fx('evade', 2)] },
    { name: `${N} Fang`, desc: 'Bleeding cut.', mult: 1.8, cost: 0.12, cd: 3, fx: [fx('bleed', 0.4, 3)] },
    { name: `${N} Focus`, desc: '+25% crit chance for 3 turns.', mult: 0, cost: 0.12, cd: 4, fx: [fx('critUp', 0.25, 3)] },
    { name: `${N} Execution`, desc: 'Armor-piercing strike.', mult: 2.8, cost: 0.2, cd: 4, fx: [fx('pierce', 0.5)] },
    { name: `${N} Reaper`, desc: 'Lethal strike that steals life.', mult: 3.6, cost: 0.3, cd: 6, fx: [fx('pierce', 0.4), fx('lifesteal', 0.3)] }] },
};
/** The 71 pathways (Set B). Order = the order of the Madoka pathway list. */
const LIST: [string, Arch][] = [['Shadow', 'assassin'], ['Time', 'control'], ['Death', 'venom'], ['Void', 'mystic'], ['Honoured One', 'cosmic'], ['Architect', 'cosmic'], ['Abyss', 'striker'], ['Throne', 'guardian'], ['Doom', 'striker'], ['Whisper', 'trickster'],
  ['Chaos', 'trickster'], ['Order', 'guardian'], ['Fate', 'trickster'], ['Destiny', 'cosmic'], ['Eternity', 'healer'], ['Infinity', 'cosmic'], ['Creation', 'healer'], ['Destruction', 'striker'], ['Judgment', 'control'], ['Rebirth', 'healer'],
  ['Fire', 'mystic'], ['Ice', 'control'], ['Lightning', 'assassin'], ['Wind', 'assassin'], ['Earth', 'guardian'], ['Water', 'healer'], ['Light', 'healer'], ['Darkness', 'venom'], ['Storm', 'striker'], ['Thunder', 'striker'],
  ['Metal', 'guardian'], ['Nature', 'healer'], ['Blood', 'assassin'], ['Poison', 'venom'], ['Venom', 'venom'], ['Soul', 'mystic'], ['Life', 'healer'], ['Space', 'control'], ['Gravity', 'control'], ['Star', 'cosmic'],
  ['Moon', 'mystic'], ['Sun', 'healer'], ['Eclipse', 'cosmic'], ['Beast', 'striker'], ['Dragon', 'striker'], ['Demon', 'striker'], ['Angel', 'healer'], ['Infernal', 'mystic'], ['War', 'striker'], ['Peace', 'guardian'],
  ['Sword', 'assassin'], ['Shield', 'guardian'], ['Assassin', 'assassin'], ['Healer', 'healer'], ['Justice', 'guardian'], ['Vengeance', 'striker'], ['Dream', 'mystic'], ['Nightmare', 'control'], ['Illusion', 'trickster'], ['Mind', 'control'],
  ['Memory', 'mystic'], ['Knowledge', 'mystic'], ['Wisdom', 'mystic'], ['Desire', 'trickster'], ['Wrath', 'striker'], ['Pride', 'guardian'], ['Greed', 'trickster'], ['Envy', 'venom'], ['Sloth', 'control'], ['Gluttony', 'venom'], ['Emperor', 'cosmic']];
const slug = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, '_');
export const PATHWAYS: Pathway[] = LIST.map(([N, a]) => { const A = ARCH[a], id = slug(N);
  return { id, name: N, theme: `The ${N} path: ${A.flavor}.`, desc: `A ${a} pathway built on ${A.flavor}. Every stage deepens the ${N} power.`, chooseCost: A.chooseCost, scale: A.scale, stages: mk(id, RANKS.map(r => `${N} ${r}`), TITLES, A.sk(N)) }; });
export const pathwayById = (id?: string | null) => { const k = slug(String(id || '').replace(/\s+pathway$/i, '').trim()); return PATHWAYS.find(p => p.id === k || p.id.replace(/_/g, '') === k.replace(/_/g, '')); };
export const PATH_SWITCH_COST = 25000, PATH_SWITCH_COOLDOWN = 7 * 86400e3;
