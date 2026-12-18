// Pure, deterministic (given an RNG) turn-based combat engine. Used identically by WhatsApp and the website.
import { GameError } from '../core/errors.ts';
import { clamp, type Rng } from '../core/util.ts';
import { affinityMult } from '../data/world.ts';
import type { SkillDef, Fx } from '../data/pathways.ts';

export interface Dot { t: number; v: number }
export interface Fighter {
  id: string; name: string; ai: boolean; team: number; hp: number; maxHp: number; mana: number; maxMana: number; atk: number; def: number; spd: number; crit: number;
  affinity?: string | null; skills: SkillDef[]; ult: SkillDef; inf?: boolean; infUsed?: boolean; god?: boolean;
  st: { burn?: Dot; poison?: Dot; bleed?: Dot; stun: number; silence: number; slow?: { t: number; v: number }; blind?: { t: number; v: number }; weaken?: { t: number; v: number };
    atkUp?: { t: number; v: number }; defUp?: { t: number; v: number }; critUp?: { t: number; v: number }; shield: number; evade: number; stance: string | null; charge: number; extra: number };
  cd: Record<string, number>;
}
export interface BState { kind: string; fighters: Fighter[]; cur: number; turn: number; log: string[]; over: boolean; winner: string | null; winnerTeam: number | null; maxTurns: number; pve?: any }
export const newFighter = (o: Partial<Fighter> & Pick<Fighter, 'id' | 'name' | 'maxHp' | 'maxMana' | 'atk' | 'def' | 'spd'>): Fighter => ({
  ai: false, team: 0, hp: o.maxHp, mana: o.maxMana, crit: 0.05, skills: [], ult: GENERIC_ULT, ...o,
  st: { stun: 0, silence: 0, shield: 0, evade: 0, stance: null, charge: 0, extra: 0 }, cd: {} } as Fighter);
export const GENERIC_ULT: SkillDef = { id: 'ult.generic', name: 'Overdrive', desc: 'A devastating all-out strike.', mult: 2.8, cost: 0.4, cd: 5, fx: [] };
export function newState(fighters: Fighter[], kind: string, maxTurns = 60): BState {
  let cur = 0; fighters.forEach((f, i) => { if (f.spd > fighters[cur].spd) cur = i; });
  return { kind, fighters, cur, turn: 0, log: [`⚔️ ${fighters.map(f => f.name).join(' vs ')} — ${fighters[cur].name} moves first!`], over: false, winner: null, winnerTeam: null, maxTurns };
}
const alive = (f: Fighter) => f.hp > 0;
const teamsAlive = (s: BState) => new Set(s.fighters.filter(alive).map(f => f.team));
const hpPct = (f: Fighter) => f.hp / f.maxHp;
const fxOf = (sk: SkillDef, k: string) => sk.fx.find(f => f.k === k);
const rnd = (r: Rng, a: number, b: number) => a + r() * (b - a);

function finish(s: BState) {
  const t = teamsAlive(s);
  if (t.size <= 1 && !s.over) { s.over = true; const w = s.fighters.find(alive); s.winner = w ? w.id : null; s.winnerTeam = w ? w.team : null; s.log.push(w ? `🏆 ${w.name} wins!` : '🤝 Nobody is left standing — draw.'); }
  else if (s.turn >= s.maxTurns && !s.over) {
    s.over = true; const live = s.fighters.filter(alive).sort((a, b) => hpPct(b) - hpPct(a));
    if (live.length > 1 && Math.abs(hpPct(live[0]) - hpPct(live[1])) < 0.001) { s.winner = null; s.winnerTeam = null; s.log.push('⏱️ Time! Draw.'); }
    else { s.winner = live[0].id; s.winnerTeam = live[0].team; s.log.push(`⏱️ Time! ${live[0].name} wins on remaining HP.`); }
  }
}
function pickTarget(s: BState, a: Fighter, want?: string): Fighter {
  const foes = s.fighters.filter(f => alive(f) && f.team !== a.team);
  if (!foes.length) throw new GameError('There is nobody left to attack.');
  if (want) { const w = want.toLowerCase().replace(/^@/, ''); const t = foes.find(f => f.id === want || f.name.toLowerCase() === w || f.name.toLowerCase().startsWith(w)); if (!t) throw new GameError('Invalid target. Alive foes: ' + foes.map(f => f.name).join(', ')); return t; }
  return foes.sort((x, y) => hpPct(x) - hpPct(y))[0];
}
function dealDirect(f: Fighter, n: number) { n = Math.round(n); if (f.god) return; f.hp = Math.max(0, f.hp - n); }
function strike(s: BState, a: Fighter, d: Fighter, mult: number, r: Rng, o: { pierce?: number; critBonus?: number; label?: string; noStance?: boolean } = {}): { hit: boolean; dmg: number } {
  const L = s.log, lab = o.label || 'attacks';
  if (a.st.blind && r() < a.st.blind.v) { L.push(`💨 ${a.name}'s ${lab} misses blindly!`); return { hit: false, dmg: 0 }; }
  if (d.st.evade > 0) { d.st.evade--; L.push(`🌀 ${d.name} evades ${a.name}'s ${lab}!`); return { hit: false, dmg: 0 }; }
  if (d.inf && !d.infUsed) { d.infUsed = true; L.push(`♾️ ${d.name}'s Infinity negates the first strike!`); return { hit: false, dmg: 0 }; }
  const sp = (x: Fighter) => x.spd * (x.st.slow ? 1 - x.st.slow.v : 1);
  if (d.st.stance === 'dodge') { const c = clamp(0.45 + (sp(d) - sp(a)) / (sp(d) + sp(a)) * 0.5, 0.25, 0.8); if (r() < c) { L.push(`🏃 ${d.name} dodges ${a.name}'s ${lab}!`); return { hit: false, dmg: 0 }; } }
  if (d.st.stance === 'parry') { const c = clamp(0.4 + (sp(d) - sp(a)) / (sp(d) + sp(a)) * 0.5, 0.3, 0.8); if (r() < c) { a.st.stun = Math.max(a.st.stun, 1); L.push(`🤺 ${d.name} parries ${a.name}'s ${lab} and stuns them!`); return { hit: false, dmg: 0 }; } }
  let raw = a.atk * (a.st.atkUp ? 1 + a.st.atkUp.v : 1) * (a.st.weaken ? 1 - a.st.weaken.v : 1) * mult;
  const de = d.def * (d.st.defUp ? 1 + d.st.defUp.v : 1) * (1 - (o.pierce || 0));
  let dmg = raw * (raw / (raw + Math.max(1, de))) * 1.7 * affinityMult(a.affinity, d.affinity) * rnd(r, 0.92, 1.08);
  const cc = a.crit + (a.st.critUp?.v || 0) + (o.critBonus || 0); let crit = false;
  if (r() < cc) { dmg *= 1.75; crit = true; }
  if (a.st.charge) { dmg *= 2; a.st.charge = 0; L.push(`⚡ ${a.name}'s charge unleashes!`); }
  let reflect = 0;
  if (d.st.stance === 'block') { dmg *= 0.4; d.mana = Math.min(d.maxMana, d.mana + d.maxMana * 0.08); }
  if (d.st.stance === 'counter') { dmg *= 0.5; reflect = 0.7; }
  dmg = Math.max(1, Math.round(dmg));
  if (d.st.shield > 0) { const ab = Math.min(d.st.shield, dmg); d.st.shield -= ab; dmg -= ab; if (ab) L.push(`🛡️ ${d.name}'s shield absorbs ${ab}.`); }
  dealDirect(d, dmg);
  L.push(`${crit ? '💥 CRIT! ' : '🗡️ '}${a.name}'s ${lab} hits ${d.name} for ${dmg}.`);
  if (reflect && dmg > 0) { const rf = Math.round(dmg * reflect); dealDirect(a, rf); L.push(`🔁 ${d.name} counters, reflecting ${rf} to ${a.name}!`); }
  return { hit: true, dmg };
}
const DOT: Record<string, string> = { burn: '🔥', poison: '☠️', bleed: '🩸' };
function applyFx(s: BState, a: Fighter, d: Fighter, fx: Fx, r: Rng, dmg: number) {
  const L = s.log, v = fx.v ?? 0, t = fx.t ?? 0;
  switch (fx.k) {
    case 'burn': case 'poison': case 'bleed': (d.st as any)[fx.k] = { t: t || 3, v: Math.max(1, Math.round(a.atk * v)) }; L.push(`${DOT[fx.k]} ${d.name} is afflicted with ${fx.k}!`); break;
    case 'slow': d.st.slow = { t: t || 2, v }; L.push(`🐌 ${d.name} is slowed.`); break;
    case 'blind': d.st.blind = { t: t || 2, v }; L.push(`🌫️ ${d.name} is blinded.`); break;
    case 'weaken': d.st.weaken = { t: t || 3, v }; L.push(`📉 ${d.name} is weakened.`); break;
    case 'stun': d.st.stun = Math.max(d.st.stun, t || 1); L.push(`💫 ${d.name} is stunned!`); break;
    case 'silence': d.st.silence = Math.max(d.st.silence, t || 2); L.push(`🤐 ${d.name} is silenced.`); break;
    case 'drain': { const m = Math.min(d.mana, d.maxMana * v); d.mana -= m; a.mana = Math.min(a.maxMana, a.mana + m); L.push(`🔮 ${a.name} drains ${Math.round(m)} mana.`); break; }
    case 'heal': { const h = Math.round(a.maxHp * v); a.hp = Math.min(a.maxHp, a.hp + h); L.push(`💚 ${a.name} recovers ${h} HP.`); break; }
    case 'shield': a.st.shield += Math.round(a.maxHp * v); L.push(`🛡️ ${a.name} gains a ${Math.round(a.maxHp * v)} HP shield.`); break;
    case 'atkUp': a.st.atkUp = { t: t || 3, v }; L.push(`⬆️ ${a.name}'s attack rises.`); break;
    case 'defUp': a.st.defUp = { t: t || 3, v }; L.push(`⬆️ ${a.name}'s defense rises.`); break;
    case 'critUp': a.st.critUp = { t: t || 3, v }; L.push(`🍀 ${a.name}'s luck surges (+${Math.round(v * 100)}% crit).`); break;
    case 'evade': a.st.evade += Math.round(v) || 1; L.push(`🌀 ${a.name} will evade the next ${Math.round(v) || 1} attack(s).`); break;
    case 'mana': a.mana = Math.min(a.maxMana, a.mana + a.maxMana * v); L.push(`💠 ${a.name} restores mana.`); break;
    case 'lifesteal': { const h = Math.round(dmg * v); if (h > 0) { a.hp = Math.min(a.maxHp, a.hp + h); L.push(`🩸 ${a.name} steals ${h} HP.`); } break; }
    case 'extra': a.st.extra = 1; L.push(`⏩ ${a.name} gains an extra turn!`); break;
    case 'echo': if (alive(d)) { const e = strike(s, a, d, 0.5, r, { label: 'echo' }); } break;
    case 'random': { const pool = ['burn', 'stun', 'blind', 'heal', 'echo']; const k = pool[Math.floor(r() * pool.length)]; L.push(`🎲 Chaos rolls: ${k}!`); applyFx(s, a, d, { k, v: k === 'burn' ? 0.35 : k === 'blind' ? 0.35 : 0.2, t: 2 }, r, dmg); break; }
  }
}
export function castSkill(s: BState, a: Fighter, d: Fighter, sk: SkillDef, r: Rng, rank = 1) {
  const L = s.log; let mult = sk.mult * (1 + 0.12 * (rank - 1));
  const ex = fxOf(sk, 'execute'); if (ex && d.hp / d.maxHp <= (ex.v || 0.25)) { mult *= 2.5; L.push(`☠️ Execute threshold reached!`); }
  if (sk.gamble) { const g = rnd(r, sk.gamble[0], sk.gamble[1]); mult *= g; L.push(`🎡 The wheel spins… x${g.toFixed(2)}!`); }
  L.push(`✨ ${a.name} uses ${sk.name}!`);
  let res = { hit: true, dmg: 0 };
  if (mult > 0) res = strike(s, a, d, mult, r, { pierce: fxOf(sk, 'pierce')?.v, critBonus: fxOf(sk, 'luck')?.v, label: sk.name });
  for (const fx of sk.fx) {
    if (['pierce', 'luck', 'execute'].includes(fx.k)) continue;
    const selfFx = ['heal', 'shield', 'atkUp', 'defUp', 'critUp', 'evade', 'mana', 'lifesteal', 'extra', 'drain'].includes(fx.k);
    if (!selfFx && !res.hit) continue; if (!alive(d) && !selfFx) continue;
    applyFx(s, a, d, fx, r, res.dmg);
  }
}
const COSTS: Record<string, [number, number]> = { punch: [0, 1], kick: [0.05, 1.25], slash: [0.1, 1.6] };
export const ACTIONS = ['punch', 'kick', 'slash', 'charge', 'counter', 'ultimate', 'parry', 'dodge', 'block', 'finish', 'skill'] as const;
function perform(s: BState, a: Fighter, act: { type: string; target?: string; skill?: SkillDef; rank?: number }, r: Rng) {
  const d = act.type === 'block' || act.type === 'charge' || act.type === 'counter' || act.type === 'parry' || act.type === 'dodge' ? null : pickTarget(s, a, act.target);
  const pay = (frac: number) => { const c = Math.round(a.maxMana * frac); if (a.mana < c && !a.god) throw new GameError(`Not enough mana (${c} needed, you have ${Math.round(a.mana)}).`); if (!a.god) a.mana -= c; };
  switch (act.type) {
    case 'punch': case 'kick': case 'slash': { const [c, m] = COSTS[act.type]; pay(c); strike(s, a, d!, m, r, { label: act.type }); if (act.type === 'punch') a.mana = Math.min(a.maxMana, a.mana + a.maxMana * 0.04); break; }
    case 'charge': a.st.charge = 1; a.mana = Math.min(a.maxMana, a.mana + a.maxMana * 0.1); s.log.push(`⚡ ${a.name} gathers power — next strike deals double damage.`); break;
    case 'counter': case 'parry': case 'dodge': case 'block': a.st.stance = act.type; s.log.push(`🛡️ ${a.name} takes a ${act.type} stance.`); break;
    case 'finish': { pay(0.2); if (a.cd['finish'] > 0) throw new GameError(`Finish is on cooldown (${a.cd['finish']} turns).`); a.cd['finish'] = 3;
      if (d!.hp / d!.maxHp <= 0.25) { s.log.push(`☠️ ${a.name} delivers a finishing blow!`); dealDirect(d!, d!.hp); s.log.push(`${d!.name} falls.`); } else strike(s, a, d!, 1.2, r, { label: 'failed finisher' }); break; }
    case 'ultimate': case 'skill': {
      const sk = act.type === 'ultimate' ? a.ult : act.skill!; if (!sk) throw new GameError('No such skill.');
      if (a.st.silence > 0) throw new GameError('You are silenced and cannot use skills.');
      if ((a.cd[sk.id] || 0) > 0) throw new GameError(`${sk.name} is on cooldown (${a.cd[sk.id]} turns).`);
      pay(sk.cost); a.cd[sk.id] = sk.cd + 1; const tg = sk.mult === 0 ? pickTargetSoft(s, a, act.target) : d || pickTarget(s, a, act.target);
      castSkill(s, a, tg, sk, r, act.rank || 1); break; }
    default: throw new GameError('Unknown action.');
  }
}
function pickTargetSoft(s: BState, a: Fighter, want?: string) { try { return pickTarget(s, a, want); } catch { return a; } }
function beginTurn(s: BState, f: Fighter): boolean {
  f.st.stance = null; for (const k of Object.keys(f.cd)) if (f.cd[k] > 0) f.cd[k]--;
  f.mana = Math.min(f.maxMana, f.mana + f.maxMana * 0.03);
  for (const k of ['burn', 'poison', 'bleed'] as const) { const d = f.st[k]; if (d) { dealDirect(f, d.v); s.log.push(`${DOT[k]} ${f.name} takes ${d.v} ${k} damage.`); if (--d.t <= 0) delete f.st[k]; } }
  for (const k of ['slow', 'blind', 'weaken', 'atkUp', 'defUp', 'critUp'] as const) { const d = f.st[k]; if (d && --d.t < 0) delete f.st[k]; }
  if (f.st.silence > 0) f.st.silence--;
  if (!alive(f)) return false;
  if (f.st.stun > 0) { f.st.stun--; s.log.push(`💤 ${f.name} is stunned and loses the turn.`); return false; }
  return true;
}
function advance(s: BState, r: Rng) {
  for (let guard = 0; guard < 200 && !s.over; guard++) {
    finish(s); if (s.over) return;
    const cur = s.fighters[s.cur];
    if (cur.st.extra && alive(cur)) { cur.st.extra = 0; if (beginTurn(s, cur)) { if (!cur.ai) return; aiAct(s, cur, r); continue; } }
    let i = s.cur; do { i = (i + 1) % s.fighters.length; } while (!alive(s.fighters[i]));
    s.cur = i; const f = s.fighters[i];
    finish(s); if (s.over) return;
    if (!beginTurn(s, f)) { finish(s); continue; }
    if (f.ai) { aiAct(s, f, r); continue; }
    return;
  }
}
function aiAct(s: BState, f: Fighter, r: Rng) {
  const ready = (sk: SkillDef) => (f.cd[sk.id] || 0) <= 0 && f.mana >= f.maxMana * sk.cost && !f.st.silence;
  const opts: [string, number, SkillDef?][] = [['punch', 3], ['kick', f.mana >= f.maxMana * .05 ? 2 : 0], ['slash', f.mana >= f.maxMana * .1 ? 2 : 0], ['charge', 1], ['dodge', 1]];
  if (hpPct(f) < 0.3) opts.push(['block', 3]);
  if (ready(f.ult)) opts.push(['ultimate', 3]); for (const sk of f.skills) if (ready(sk)) opts.push(['skill', 2, sk]);
  const tot = opts.reduce((x, o) => x + o[1], 0); let x = r() * tot, ch = opts[0];
  for (const o of opts) { x -= o[1]; if (x < 0) { ch = o; break; } }
  try { perform(s, f, { type: ch[0], skill: ch[2] }, r); } catch { perform(s, f, { type: 'punch' }, r); }
  s.turn++;
}
/** Execute one player action, then run any AI turns until it is a human's turn again (or the battle ends). */
export function act(s: BState, actorId: string, a: { type: string; target?: string; skill?: SkillDef; rank?: number }, r: Rng): string[] {
  if (s.over) throw new GameError('This battle is over.');
  const f = s.fighters[s.cur]; if (f.id !== actorId) throw new GameError("It's not your turn.");
  const start = s.log.length;
  perform(s, f, a, r); s.turn++;
  advance(s, r);
  const out = s.log.slice(start);
  if (s.log.length > 80) s.log.splice(0, s.log.length - 80);
  return out;
}
/** Run an all-AI fight to completion (used by Pokémon battles / army wars). */
export function autoplay(s: BState, r: Rng) { for (let i = 0; i < 300 && !s.over; i++) { const f = s.fighters[s.cur]; aiAct(s, f, r); advance(s, r); } }
export function forfeit(s: BState, id: string) {
  const f = s.fighters.find(x => x.id === id); if (!f || !alive(f)) throw new GameError('You are not in this battle.');
  f.hp = 0; s.log.push(`🏳️ ${f.name} forfeits.`); finish(s);
}
const ICONS = ['🔥', '🌑', '⚡', '🌿', '💠', '🟣'];
const tags = (f: Fighter) => [f.st.stun > 0 && '💫', f.st.burn && '🔥', f.st.poison && '☠️', f.st.bleed && '🩸', f.st.slow && '🐌', f.st.blind && '🌫️', f.st.shield > 0 && '🛡️', f.st.stance && '⚔️', f.st.charge > 0 && '⚡'].filter(Boolean).join('');
/** Two lines per fighter: name + HP, then the HP bar + MP. */
export const bars = (s: BState) => s.fighters.map((f, i) => { const n = Math.round(clamp(f.hp / f.maxHp, 0, 1) * 10); const t = tags(f);
  return `${f.hp > 0 ? (f.ai && s.kind !== 'duel' && s.kind !== 'pvp' ? '👹' : ICONS[i % ICONS.length]) : '☠️'} ${f.name}  ${Math.max(0, Math.round(f.hp))}/${f.maxHp} ❤️${t ? ' ' + t : ''}\n${'█'.repeat(n)}${'░'.repeat(10 - n)}  MP ${f.inf ? '∞' : Math.round(f.mana)} 🔮`; }).join('\n\n');
export const BATTLE_HELP = '.punch .kick .slash .charge\n.counter .parry .dodge .block\n.ultimate .finish .skill <n>';
const KIND: Record<string, string> = { pvp: 'DUEL', duel: 'DUEL', ffa: 'FREE-FOR-ALL', pve: 'FIGHT' };
/** The Madoka battle card: title, fighters, recent events, turn + move list. */
export function battleCard(s: BState, o: { title?: string; summary?: string[]; events?: number } = {}) {
  const names = s.fighters.map(f => f.name.toUpperCase()).join(' vs '); const ev = s.log.slice(-(o.events ?? 4)).filter(l => l && !/moves first!/.test(l));
  const head = `⚔️ ${o.title ?? KIND[s.kind] ?? 'BATTLE'} — ${names}`;
  const tail = s.over ? ['', ...(o.summary ?? [])] : ['', `— TURN ${Math.max(1, s.turn)} —`, `➡️ ${s.fighters[s.cur].name} to move`, '', BATTLE_HELP];
  return [head, '', bars(s), ...(ev.length ? ['', ...ev] : []), ...tail].join('\n');
}
/** The fighter at s.cur is AI-controlled and has not acted yet (battle start): let AIs act until a human's turn. */
export function aiOpen(s: BState, r: Rng) { const f = s.fighters[s.cur]; if (f.ai && !s.over) { aiAct(s, f, r); advance(s, r); } }
