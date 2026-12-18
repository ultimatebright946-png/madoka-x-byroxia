// Authority system. Sections + skill commands are GENERATED from menu-catalog.json (your menu), so names are exact.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { Fx, SkillDef } from './pathways.ts';
export type Kind = 'monarch' | 'harbinger' | 'messenger' | 'honoured' | 'ruler';
export interface Passive { atk?: number; def?: number; spd?: number; hp?: number; mana?: number; crit?: number; xp?: number; btg?: number }
export interface Section { id: string; kind: Kind; name: string; title: string; theme: string; head?: string; skills: AuthSkill[] }
export interface AuthSkill extends SkillDef { cmd: string; kind: Kind; section: string; slot: number; n: number; unlockEvo: number; ultimate: boolean; learnCost: number }
export interface Catalog { title: string; plain: string; cmds: string[] }
const here = dirname(fileURLToPath(import.meta.url));
export const CATALOG: Catalog[] = JSON.parse(readFileSync(join(here, 'menu-catalog.json'), 'utf8'));

export const KINDS: Record<Kind, { name: string; reqLevel: number; cost: number; evoBase: number; base: Passive; perk: string; domain: { name: string; atk: number; def: number; spd: number; mins: number; cdH: number } }> = {
  harbinger: { name: 'Harbinger', reqLevel: 10, cost: 50_000, evoBase: 25_000, base: { atk: 0.15, crit: 0.10 }, perk: 'Heralds the coming storm: +15% ATK, +10% crit.', domain: { name: "Herald's Omen", atk: 0.3, def: 0, spd: 0.1, mins: 30, cdH: 6 } },
  messenger: { name: 'Messenger', reqLevel: 15, cost: 150_000, evoBase: 60_000, base: { spd: 0.20, btg: 0.10 }, perk: '+20% SPD, +10% BTG. May use .messengerannounce.', domain: { name: 'Divine Dispatch', atk: 0.1, def: 0.1, spd: 0.3, mins: 30, cdH: 6 } },
  ruler: { name: 'Ruler', reqLevel: 20, cost: 400_000, evoBase: 150_000, base: { xp: 0.10, btg: 0.10, atk: 0.05, def: 0.05 }, perk: '+10% XP, +10% BTG; kingdoms cost 50% less.', domain: { name: "Ruler's Decree", atk: 0.2, def: 0.2, spd: 0.1, mins: 30, cdH: 6 } },
  monarch: { name: 'Monarch', reqLevel: 30, cost: 1_000_000, evoBase: 300_000, base: { atk: 0.20, def: 0.20, spd: 0.20, hp: 0.20, mana: 0.20 }, perk: '+20% to every stat; army cap doubled.', domain: { name: 'Domain of the Monarch', atk: 0.5, def: 0.5, spd: 0.2, mins: 30, cdH: 6 } },
  honoured: { name: 'Honoured One', reqLevel: 40, cost: 2_000_000, evoBase: 600_000, base: { def: 0.25, mana: 0.30 }, perk: '+25% DEF, +30% mana. Infinity: first hit each battle is negated.', domain: { name: 'Realm of Stillness', atk: 0.3, def: 0.6, spd: 0.2, mins: 30, cdH: 6 } },
};
export const EVO_MAX = 5;
export const evoCost = (k: Kind, evo: number) => KINDS[k].evoBase * evo * evo;
export const evoLevelReq = (k: Kind, evo: number) => KINDS[k].reqLevel + 8 * evo;

type T = { fx: [string, string, string]; p: Passive };
const T = (fx: [string, string, string], p: Passive): T => ({ fx, p });
export const THEMES: Record<string, T> = {
  beast: T(['bleed', 'atkUp', 'heal'], { atk: .12, hp: .08 }), frost: T(['slow', 'stun', 'shield'], { def: .1, mana: .1 }), plague: T(['poison', 'weaken', 'lifesteal'], { hp: .1, crit: .03 }),
  iron: T(['shield', 'defUp', 'stun'], { def: .2, hp: .1 }), shift: T(['evade', 'lifesteal', 'blind'], { spd: .1, crit: .05 }), flame: T(['burn', 'atkUp', 'burn'], { atk: .15 }),
  shadow: T(['lifesteal', 'echo', 'drain'], { atk: .1, spd: .1, xp: .05 }), dragon: T(['pierce', 'burn', 'stun'], { atk: .15, def: .1 }), genesis: T(['heal', 'atkUp', 'pierce'], { mana: .15, xp: .1 }),
  angel: T(['heal', 'shield', 'blind'], { hp: .12, def: .08 }), reap: T(['execute', 'bleed', 'lifesteal'], { crit: .08, atk: .08 }), light: T(['heal', 'blind', 'burn'], { mana: .1, hp: .08 }),
  peace: T(['blind', 'weaken', 'shield'], { def: .12 }), calm: T(['slow', 'heal', 'shield'], { hp: .12, mana: .08 }), dark: T(['blind', 'silence', 'drain'], { spd: .08, crit: .04 }),
  chaos: T(['random', 'burn', 'stun'], { crit: .08, atk: .1 }), void: T(['pierce', 'silence', 'drain'], { atk: .1, mana: .1 }), star: T(['echo', 'pierce', 'evade'], { spd: .12, mana: .08 }),
  time: T(['extra', 'slow', 'evade'], { spd: .15 }), harvest: T(['heal', 'poison', 'mana'], { btg: .15, hp: .06 }), gravity: T(['slow', 'stun', 'weaken'], { def: .1, atk: .08 }),
  tide: T(['heal', 'slow', 'shield'], { hp: .1, mana: .1 }), thunder: T(['stun', 'burn', 'extra'], { spd: .1, atk: .1 }), silence: T(['silence', 'blind', 'evade'], { spd: .1, crit: .05 }),
  dream: T(['stun', 'weaken', 'drain'], { mana: .12, xp: .05 }), honour: T(['shield', 'pierce', 'stun'], { def: .1 }),
};
const FXV: Record<string, [number, number]> = { bleed: [.4, 3], burn: [.35, 3], poison: [.3, 4], slow: [.3, 2], blind: [.35, 2], weaken: [.25, 3], atkUp: [.25, 3], defUp: [.3, 3], heal: [.2, 0], shield: [.18, 0], evade: [1, 0], lifesteal: [.3, 0], drain: [.15, 0], echo: [.5, 0], pierce: [.5, 0], execute: [.25, 0], mana: [.2, 0], stun: [0, 1], silence: [0, 2], extra: [0, 0], random: [0, 0] };
const mkFx = (k: string, f: number): Fx => { const [v, t] = FXV[k] || [0, 0]; return { k, v: k === 'evade' ? (f > 1 ? 2 : 1) : +(v * f).toFixed(3), t: t ? t + (f > 1.2 ? 1 : 0) : undefined }; };

// word segmentation for pretty skill names ("primalregeneration" -> "Primal Regeneration")
const WORDS = 'a absolute adamant age agony angel annihilation anvil aegis army ash astral abyss abyssal beast beginning binding black blight bloom bonk bounty bountiful breath brand barrage carapace cataclysm call calm celestial chain charge choir chrono claw cloud collapse concord convergence cosmic creation crush crushing current dagger dawn death deep descent dimension divine domain dragon dread dusk eclipse edict ember emperor end endless entropy eternal event extinction extraction faces fall false fang feather feral fire first flame flare flight flood fold forge fortress fractal frost frozen genesis gentle glacier grasp grave gravity grand guard guardian halo harvest haste heart heaven heavens heavenly herald hive holy hoarfrost horizon hush hymn infernal inferno iron judgment lance lash last law legion light lightning lullaby mending mimic mind monarch muted nebula night nightmare of origin pacify pale pandemonium paradox plague pounce pouncing primal primordial pulse radiant radiance rain rampage reap reaper reapers regeneration rend requiem rewind rich rift rime rot rule rush sanctuary savage scales scythe seraphic serenity shadow shape shear shield shift silence silent singularity skin sky skydive slam snare soil soul spear spells space star starfall stillwater still storm strike sovereigns sovereignty sun sunrise surge swarm temporal the thorn thousand thunder thunderfall tide tidal time timeless titan touch trans transfigure truce tsunami umbral unbound unbreakable undertow unmaking unmoving unspoken venom verdict veil voice void wave water weight weightless well white wild will wing wings world worlds worldbefore wrath zero extraction sovereign one origin field fall hearts heart blackplaguebloom a on at in to and my for harbinger host sacred song phantom roar final guardians peace bind step chaos ancient awakening healing spring static eternal reaper touch field'.split(' ').sort((a, b) => b.length - a.length);
export function prettyCmd(c: string): string {
  const out: string[] = []; let s = c;
  while (s) { const w = WORDS.find(w => s.startsWith(w)); if (!w) return c.charAt(0).toUpperCase() + c.slice(1); out.push(w); s = s.slice(w.length); }
  return out.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ').replace(/ Of /g, ' of ').replace(/ The /g, ' the ').replace(/ A /g, ' a ');
}

const MAP: [RegExp, Kind, string, string][] = [
  [/^rakan/, 'monarch', 'rakan', 'beast'], [/^sillad/, 'monarch', 'sillad', 'frost'], [/^querehsha/, 'monarch', 'querehsha', 'plague'], [/^tarnak/, 'monarch', 'tarnak', 'iron'],
  [/^yogumunt/, 'monarch', 'yogumunt', 'shift'], [/^baran/, 'monarch', 'baran', 'flame'], [/^ashborn/, 'monarch', 'ashborn', 'shadow'], [/^antares/, 'monarch', 'antares', 'dragon'],
  [/^legia/, 'monarch', 'legia', 'genesis'], [/^seraphiel/, 'monarch', 'seraphiel', 'angel'],
  [/^harbinger of death/, 'harbinger', 'death', 'reap'], [/^harbinger of light/, 'harbinger', 'light', 'light'], [/^harbinger of angels/, 'harbinger', 'angels', 'angel'],
  [/^harbinger of peace/, 'harbinger', 'peace', 'peace'], [/^harbinger of tranquility/, 'harbinger', 'tranquility', 'calm'], [/^harbinger of darkness/, 'harbinger', 'darkness', 'dark'], [/^harbinger of chaos/, 'harbinger', 'chaos', 'chaos'],
  [/^divine messenger/, 'messenger', 'divine', 'light'], [/^primordial messenger/, 'messenger', 'primordial', 'genesis'], [/^abyssal messenger/, 'messenger', 'abyssal', 'void'],
  [/^celestial messenger/, 'messenger', 'celestial', 'star'], [/^eternal messenger/, 'messenger', 'eternal', 'time'],
  [/^ruler of light/, 'ruler', 'light', 'light'], [/^ruler of harvest/, 'ruler', 'harvest', 'harvest'], [/^ruler of time/, 'ruler', 'time', 'time'], [/^ruler of gravity/, 'ruler', 'gravity', 'gravity'],
  [/^ruler of tide/, 'ruler', 'tide', 'tide'], [/^ruler of thunder/, 'ruler', 'thunder', 'thunder'], [/^ruler of silence/, 'ruler', 'silence', 'silence'], [/^ruler of death/, 'ruler', 'death', 'reap'], [/^ruler of dreams/, 'ruler', 'dreams', 'dream'],
];
function genSkills(kind: Kind, section: string, theme: string, cmds: string[]): AuthSkill[] {
  const th = THEMES[theme], n = cmds.length;
  return cmds.map((cmd, i) => {
    const t = n > 1 ? i / (n - 1) : 1, f = 0.7 + 0.8 * t, ult = i === n - 1;
    const fx = ult ? [mkFx(th.fx[0], 1.4), mkFx(th.fx[2], 1.4), { k: 'pierce', v: 0.35 }] : [mkFx(th.fx[i % 3], f)];
    const support = !ult && ['heal', 'shield', 'evade', 'atkUp', 'defUp', 'mana'].includes(th.fx[i % 3]) && i % 2 === 1;
    return { id: `${kind}.${section}.${cmd}`, cmd, name: prettyCmd(cmd), desc: '', mult: support ? 0 : ult ? 3.4 : +(1.1 + 1.6 * t).toFixed(2), cost: +(ult ? 0.35 : 0.06 + 0.2 * t).toFixed(3), cd: ult ? 6 : 1 + Math.floor(3 * t),
      fx, kind, section, slot: i, n, unlockEvo: 1 + Math.floor(i * 4 / Math.max(1, n - 1)), ultimate: ult, learnCost: 1 + Math.floor(i / 3) };
  });
}
export const SECTIONS: Section[] = [];
for (const c of CATALOG) {
  const m = MAP.find(([re]) => re.test(c.plain)); if (!m) continue;
  const [, kind, id, theme] = m; let cmds = [...c.cmds], head: string | undefined;
  if (kind === 'monarch') head = cmds.shift();
  const sec: Section = { id, kind, name: c.plain.split(' — ')[0].replace(/^./, s => s.toUpperCase()), title: c.plain.replace(/^./, s => s.toUpperCase()), theme, head, skills: genSkills(kind, id, theme, cmds) };
  for (const s of sec.skills) s.desc = `${sec.name} skill (${theme}). x${s.mult.toFixed(1)} dmg, ${Math.round(s.cost * 100)}% mana, ${s.cd}t cd; ` + (s.fx.map(f => f.k).join(' + ') || 'strike') + '.';
  SECTIONS.push(sec);
}
// Honoured One: skills are cast with .honouredskill <n|name> (the menu lists no per-skill commands)
const HON = [['Aegis of Nothing', 0, 'shield', 'shield'], ['Inward Pull', 1.5, 'stun', 'stun'], ['Outward Burst', 2.2, 'pierce', 'pierce'], ['Convergent Beam', 3, 'pierce', 'pierce'], ['Realm of Stillness', 3.6, 'stun', 'slow']] as const;
SECTIONS.push({ id: 'honoured', kind: 'honoured', name: 'Honoured One', title: 'Honoured One', theme: 'honour', skills: HON.map(([name, mult, a, b], i) => ({
  id: `honoured.honoured.${name.toLowerCase().replace(/[^a-z]/g, '')}`, cmd: name.toLowerCase().replace(/[^a-z]/g, ''), name, desc: `x${mult} dmg, ${a}`, mult, cost: +(0.08 + i * 0.07).toFixed(2), cd: 1 + i, fx: [mkFx(a, 0.7 + 0.2 * i), ...(i === 4 ? [mkFx(b, 1.3)] : [])],
  kind: 'honoured' as Kind, section: 'honoured', slot: i, n: 5, unlockEvo: 1 + i, ultimate: i === 4, learnCost: 1 + Math.floor(i / 2) })) });
export const sectionOf = (kind: Kind, id?: string) => SECTIONS.find(s => s.kind === kind && (!id || s.id === id.toLowerCase() || s.head === id.toLowerCase() || s.name.toLowerCase() === id.toLowerCase()));
export const sectionsOf = (kind: Kind) => SECTIONS.filter(s => s.kind === kind);
export const SKILLS: Record<string, AuthSkill> = Object.fromEntries(SECTIONS.flatMap(s => s.skills).map(s => [s.id, s]));
export const skillByCmd = (cmd: string) => Object.values(SKILLS).filter(s => s.cmd === cmd);
export const MISSIONS: Record<Kind, { id: string; text: string; key: string; goal: number; reward: number }[]> = Object.fromEntries((Object.keys(KINDS) as Kind[]).map(k => [k, [
  { id: 'wins', text: 'Win 5 battles this week', key: 'win', goal: 5, reward: 2 }, { id: 'casts', text: 'Cast 10 authority skills this week', key: 'cast', goal: 10, reward: 2 }, { id: 'work', text: 'Complete 10 jobs/gathers this week', key: 'work', goal: 10, reward: 1 }] as any])) as any;
export const DAILY_QUESTS = [
  { id: 'win2', text: 'Win 2 battles', key: 'win', goal: 2, btg: 600, xp: 0.03 }, { id: 'work3', text: 'Work or gather 3 times', key: 'work', goal: 3, btg: 400, xp: 0.02 },
  { id: 'cast3', text: 'Cast 3 skills', key: 'cast', goal: 3, btg: 500, xp: 0.02 }, { id: 'game2', text: 'Play 2 mini-games', key: 'game', goal: 2, btg: 300, xp: 0.02 }, { id: 'earn2k', text: 'Earn 2,000 BTG', key: 'earn', goal: 2000, btg: 700, xp: 0.03 },
];
