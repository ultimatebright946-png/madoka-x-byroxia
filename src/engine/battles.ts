import { winDrop } from './cards.ts';
import { GameError, fail } from '../core/errors.ts';
import { uid, fmt, pick, clamp } from '../core/util.ts';
import { type Env, tx, credit, track, alert, takeCd, audit, postNews } from './core.ts';
import { getProfile, grantXp, grantPathXp, saveVitals, earn, baseStats, checkAchievements, type Profile } from './players.ts';
import { newFighter, newState, act, forfeit, aiOpen, type BState, type Fighter, GENERIC_ULT } from './combat.ts';
import type { SkillDef } from '../data/pathways.ts';
import { pathwayById } from '../data/pathways.ts';
import { STANDS } from '../data/collectibles.ts';
import { NPC_NAMES } from '../data/content.ts';
import { xpNeeded } from '../data/world.ts';
import { ITEMS } from '../data/items.ts';

export const STALE_ACTIVE = 15 * 60e3, STALE_PENDING = 5 * 60e3;
const standUlt = (kind: string, name: string, lvl: number): SkillDef => {
  const sc = 1 + 0.05 * (lvl - 1); const b = { id: 'ult.stand', name, desc: '', cost: 0.4, cd: 5 };
  switch (kind) {
    case 'pierce': return { ...b, mult: 2.6 * sc, fx: [{ k: 'pierce', v: 0.5 }] }; case 'heal': return { ...b, mult: 2.2 * sc, fx: [{ k: 'heal', v: 0.2 }] };
    case 'stun': return { ...b, mult: 2.4 * sc, fx: [{ k: 'stun', t: 1 }] }; case 'lifesteal': return { ...b, mult: 2.6 * sc, fx: [{ k: 'lifesteal', v: 0.35 }] };
    case 'gamble': return { ...b, mult: 1, gamble: [0.4, 4.2 * sc] as [number, number], fx: [] }; default: return { ...b, mult: 3 * sc, fx: [] };
  }
};
export async function buildFighter(env: Env, pr: Profile, o: { pvp?: boolean; team?: number } = {}): Promise<Fighter> {
  const { p, stats } = pr; const st = await env.q.get('SELECT stand_id,level FROM player_stands WHERE user_id=? AND equipped=1', [p.user_id]);
  const sd = st && STANDS.find(s => s.id === st.stand_id);
  const pw = pathwayById(p.pathway); const skills = pw ? pw.stages.slice(0, p.pathway_stage + 1).map(s => s.skill) : [];
  return newFighter({ id: p.user_id, name: p.name, team: o.team ?? 0, maxHp: stats.maxHp, maxMana: stats.maxMana, hp: o.pvp ? stats.maxHp : Math.max(1, Math.min(stats.maxHp, p.hp)), mana: o.pvp ? stats.maxMana : Math.min(stats.maxMana, p.mana),
    atk: stats.atk, def: stats.def, spd: stats.spd, crit: stats.crit, affinity: p.affinity, skills, ult: sd ? standUlt(sd.ability_kind, sd.ability_name, st!.level) : GENERIC_ULT, inf: stats.infinity, god: !!p.godmode });
}
export function npc(level: number, mult: number, name: string, i: number, boss = false): Fighter {
  const b = baseStats(level), m = mult * (boss ? 1.35 : 1);
  return newFighter({ id: `npc:${i}`, name: (boss ? '👑 ' : '') + name, ai: true, team: 1, maxHp: Math.round(b.hp * m * (boss ? 1.8 : 0.9)), maxMana: Math.round(b.mana * m), atk: Math.round(b.atk * m * 0.85), def: Math.round(b.def * m * 0.85), spd: Math.round(b.spd * m * 0.9), crit: 0.05 });
}
export async function busy(env: Env, u: string) {
  return !!(await env.q.get("SELECT b.id FROM battles b JOIN battle_players bp ON bp.battle_id=b.id WHERE bp.user_id=? AND b.status IN ('active','pending','lobby') LIMIT 1", [u]));
}
export async function expireStale(env: Env) {
  await env.q.run("UPDATE battles SET status='expired', finished_at=? WHERE status='active' AND updated_at<?", [env.now, env.now - STALE_ACTIVE]);
  await env.q.run("UPDATE battles SET status='expired', finished_at=? WHERE status IN ('pending','lobby') AND created_at<?", [env.now, env.now - STALE_PENDING]);
}
async function insertBattle(env: Env, kind: string, status: string, state: any, by: string, users: string[]) {
  const id = uid(); await env.q.run('INSERT INTO battles(id,kind,status,state,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?)', [id, kind, status, JSON.stringify(state), by, env.now, env.now]);
  for (const u of users) await env.q.run('INSERT INTO battle_players(battle_id,user_id) VALUES(?,?)', [id, u]); return id;
}
export const activeBattle = async (env: Env, u: string) => {
  const r = await env.q.get("SELECT b.* FROM battles b JOIN battle_players bp ON bp.battle_id=b.id WHERE bp.user_id=? AND b.status='active' LIMIT 1", [u]);
  return r ? { ...r, state: JSON.parse(r.state) as BState } : null;
};
export async function pendingFor(env: Env, u: string) {
  return env.q.get("SELECT b.* FROM battles b JOIN battle_players bp ON bp.battle_id=b.id WHERE bp.user_id=? AND b.status IN ('pending','lobby') AND b.created_by<>? ORDER BY b.created_at DESC LIMIT 1", [u, u]);
}
// ---------- PvP ----------
export async function invite(env: Env, from: string, to: string, kind = 'pvp') {
  if (from === to) fail('You cannot duel yourself.');
  return tx(env, async e => {
    await expireStale(e);
    if (await busy(e, from)) fail('You are already in a battle or have a pending invitation.');
    if (await busy(e, to)) fail('That player is busy right now.');
    if (!(await e.q.get('SELECT 1 AS x FROM players WHERE user_id=?', [to]))) fail('That player is not registered.');
    return insertBattle(e, kind, 'pending', { from, to }, from, [from, to]);
  });
}
export async function accept(env: Env, u: string) {
  return tx(env, async e => {
    await expireStale(e);
    const inv = await pendingFor(e, u); if (!inv || inv.status !== 'pending') fail('You have no pending duel invitation.');
    const { from, to } = JSON.parse(inv.state); if (to !== u) fail('That invitation is not for you.');
    const n = await e.q.run("UPDATE battles SET status='active', updated_at=?, version=version+1 WHERE id=? AND status='pending' AND created_at>?", [e.now, inv.id, e.now - STALE_PENDING]);
    if (!n) fail('That invitation has expired.');
    const a = await getProfile(e, from), b = await getProfile(e, to); if (!a || !b) fail('Player missing.');
    const s = newState([await buildFighter(e, a, { pvp: true, team: 0 }), await buildFighter(e, b, { pvp: true, team: 1 })], inv.kind);
    await e.q.run('UPDATE battles SET state=? WHERE id=?', [JSON.stringify(s), inv.id]); return { id: inv.id as string, state: s };
  });
}
export async function decline(env: Env, u: string) {
  const inv = await pendingFor(env, u); if (!inv || inv.status !== 'pending') fail('You have no pending duel invitation.');
  const n = await env.q.run("UPDATE battles SET status='declined', finished_at=? WHERE id=? AND status='pending'", [env.now, inv.id]); if (!n) fail('Invitation no longer exists.');
  return JSON.parse(inv.state).from as string;
}
export async function ffaJoin(env: Env, u: string, start = false) {
  return tx(env, async e => {
    await expireStale(e);
    if (await e.q.get("SELECT 1 AS x FROM battles b JOIN battle_players bp ON bp.battle_id=b.id WHERE bp.user_id=? AND b.status='active'", [u])) fail('You are already in a battle.');
    let lobby = await e.q.get("SELECT * FROM battles WHERE status='lobby' AND kind='pvp4' ORDER BY created_at LIMIT 1");
    const mine = lobby && await e.q.get('SELECT 1 AS x FROM battle_players WHERE battle_id=? AND user_id=?', [lobby.id, u]);
    if (!lobby) { const id = await insertBattle(e, 'pvp4', 'lobby', { host: u }, u, [u]); return { lobby: id, members: [u], started: false }; }
    if (!mine) await e.q.run('INSERT INTO battle_players(battle_id,user_id) VALUES(?,?)', [lobby.id, u]);
    const members = (await e.q.all('SELECT user_id FROM battle_players WHERE battle_id=?', [lobby.id])).map(r => r.user_id as string);
    const host = JSON.parse(lobby.state).host;
    if (members.length >= 4 || (start && host === u && members.length >= 3)) {
      const fs: Fighter[] = []; for (const [i, m] of members.slice(0, 4).entries()) fs.push(await buildFighter(e, (await getProfile(e, m))!, { pvp: true, team: i }));
      const s = newState(fs, 'pvp4', 100);
      await e.q.run("UPDATE battles SET status='active', state=?, updated_at=?, version=version+1 WHERE id=? AND status='lobby'", [JSON.stringify(s), e.now, lobby.id]);
      return { lobby: lobby.id as string, members, started: true, state: s };
    }
    if (start) fail(`Need at least 3 players to start (have ${members.length}).`);
    return { lobby: lobby.id as string, members, started: false };
  });
}
// ---------- PvE ----------
export interface PveSpec { mode: 'fight' | 'dungeon' | 'raid' | 'survival' | 'tower' | 'gate'; name: string; waves: number | null; mult: number; rewardMult: number; boss?: string; floor?: number; ref?: string; fee?: number }
export async function startPve(env: Env, u: string, spec: PveSpec) {
  return tx(env, async e => {
    await expireStale(e); if (await busy(e, u)) fail('You are already in a battle. Use .fightstatus, or .retreat to flee.');
    const pr = (await getProfile(e, u))!; if (pr.p.hp < pr.stats.maxHp * 0.15 && !pr.p.godmode) fail('You are too wounded to fight. Use .rest or a Health Potion first.');
    const me = await buildFighter(e, pr);
    const L = Number(pr.p.level);
    const s = newState([me, spawn(e, spec, 0, L)], spec.mode, 80); s.pve = { ...spec, wave: 0, cleared: 0 };
    s.log[0] = `⚔️ ${spec.name} — wave 1${spec.waves ? '/' + spec.waves : ''}: ${s.fighters[1].name} appears!`;
    s.cur = s.fighters[1].spd > me.spd ? 1 : 0;
    aiOpen(s, e.rng);
    const id = await insertBattle(e, spec.mode, 'active', s, u, [u]);
    return { id, state: s };
  });
}
function spawn(e: Env, spec: PveSpec, i: number, L: number): Fighter {
  const last = spec.waves !== null && i === spec.waves - 1; const lv = spec.mode === 'survival' ? L + Math.floor(i / 3) : spec.mode === 'tower' ? Math.max(1, Math.round(L * (1 + 0.04 * (spec.floor || 1)))) : L;
  const m = spec.mult * (spec.mode === 'survival' ? 0.8 + 0.07 * i : 1) * (spec.mode === 'raid' ? 2.2 : 1);
  const name = last && spec.boss ? spec.boss : pick(e.rng, NPC_NAMES);
  return npc(lv, m, name, i, (last && !!spec.boss) || spec.mode === 'raid');
}
// ---------- acting ----------
export interface ActResult { log: string[]; state: BState; over: boolean; summary?: string[]; id: string }
export async function battleAct(env: Env, u: string, action: { type: string; target?: string; skill?: SkillDef; rank?: number }): Promise<ActResult> {
  return tx(env, async e => {
    await expireStale(e);
    const b = await activeBattle(e, u); if (!b) fail('You are not in an active battle. Start one with .fight or .duel @user.');
    const s = b.state; const log = act(s, u, action, e.rng);
    const pve = s.pve as (PveSpec & { wave: number; cleared: number }) | undefined;
    // wave progression
    while (pve && s.over && s.winnerTeam === 0 && (pve.waves === null || pve.wave + 1 < pve.waves) && pve.mode !== 'raid') {
      pve.cleared++; pve.wave++; const me = s.fighters[0]; const pr = (await getProfile(e, u))!;
      me.hp = Math.min(me.maxHp, me.hp + me.maxHp * 0.1); me.mana = Math.min(me.maxMana, me.mana + me.maxMana * 0.1);
      s.fighters = [me, spawn(e, pve, pve.wave, Number(pr.p.level))]; s.over = false; s.winner = null; s.winnerTeam = null; s.cur = 0; s.turn = 0;
      const msg = `➡️ Wave ${pve.wave + 1}${pve.waves ? '/' + pve.waves : ''}: ${s.fighters[1].name} appears!`; s.log.push(msg); log.push(msg);
      if (s.fighters[1].spd > me.spd) { s.cur = 1; const st = s.log.length; aiOpen(s, e.rng); log.push(...s.log.slice(st)); }
    }
    const json = JSON.stringify(s);
    if (!s.over) {
      const n = await e.q.run("UPDATE battles SET state=?, version=version+1, updated_at=? WHERE id=? AND version=? AND status='active'", [json, e.now, b.id, b.version]);
      if (!n) fail('Battle state changed, please try again.');
      return { log, state: s, over: false, id: b.id };
    }
    if (pve && s.winnerTeam === 0) pve.cleared++;
    const n = await e.q.run("UPDATE battles SET state=?, status='done', winner=?, rewarded=1, finished_at=?, version=version+1, updated_at=? WHERE id=? AND version=? AND status='active' AND rewarded=0", [json, s.winner, e.now, e.now, b.id, b.version]);
    if (!n) fail('This battle was already settled.');
    const summary = await settle(e, b.id, s);
    return { log, state: s, over: true, summary, id: b.id };
  });
}
export async function forfeitBattle(env: Env, u: string, flee = false) {
  return tx(env, async e => {
    const b = await activeBattle(e, u); if (!b) fail('You are not in an active battle.');
    const s = b.state;
    if (flee && s.pve) { await e.q.run("UPDATE battles SET status='expired', finished_at=?, rewarded=1 WHERE id=? AND status='active'", [e.now, b.id]); await saveVitals(e, u, Math.max(1, s.fighters[0].hp), s.fighters[0].mana); return { summary: ['🏃 You fled the battle. No rewards, no penalty.'], over: true, id: b.id as string, state: s }; }
    forfeit(s, u);
    const n = await e.q.run("UPDATE battles SET state=?, status='done', winner=?, rewarded=1, finished_at=?, version=version+1 WHERE id=? AND version=? AND status='active' AND rewarded=0", [JSON.stringify(s), s.winner, e.now, b.id, b.version]);
    if (!n) fail('Battle already settled.');
    return { summary: await settle(e, b.id, s), over: true, id: b.id as string, state: s };
  });
}
// ---------- settlement (runs exactly once: guarded by the status/rewarded update above) ----------
const DROPS = ['health_potion', 'mana_potion', 'iron_ore', 'silver_ore', 'xp_scroll', 'gold_ore'];
async function settle(e: Env, id: string, s: BState): Promise<string[]> {
  const humans = s.fighters.filter(f => !f.ai); const out: string[] = [];
  if (s.pve) return settlePve(e, id, s, humans[0]);
  const rows: any[] = []; for (const h of humans) rows.push({ f: h, pr: (await getProfile(e, h.id))! });
  if (humans.length === 2) {
    const [A, B] = rows; const w = s.winner; const draw = !w;
    const recent = await e.q.get("SELECT COUNT(*) AS c FROM battles b JOIN battle_players x ON x.battle_id=b.id JOIN battle_players y ON y.battle_id=b.id WHERE b.kind IN ('pvp','duel') AND b.status='done' AND b.finished_at>? AND x.user_id=? AND y.user_id=? AND b.id<>?", [e.now - 3600e3, A.f.id, B.f.id, id]);
    const farm = Number(recent!.c) >= 5;
    const ra = Number(A.pr.p.pvp_rating), rb = Number(B.pr.p.pvp_rating); const ea = 1 / (1 + 10 ** ((rb - ra) / 400));
    for (const [me, op, exp] of [[A, B, ea], [B, A, 1 - ea]] as any[]) {
      const win = w === me.f.id; const score = draw ? 0.5 : win ? 1 : 0; const delta = farm ? 0 : Math.round(32 * (score - exp)); const L = Number(me.pr.p.level);
      await e.q.run('UPDATE players SET pvp_rating=pvp_rating+?, pvp_wins=pvp_wins+?, pvp_losses=pvp_losses+?, wins=wins+?, losses=losses+? WHERE user_id=?', [delta, win ? 1 : 0, !win && !draw ? 1 : 0, win ? 1 : 0, !win && !draw ? 1 : 0, me.f.id]);
      await e.q.run('UPDATE battle_players SET result=?, rating_delta=? WHERE battle_id=? AND user_id=?', [draw ? 'draw' : win ? 'win' : 'loss', delta, id, me.f.id]);
      if (!farm) { const xp = Math.round(xpNeeded(L) * (win ? 0.05 : draw ? 0.025 : 0.015)); await grantXp(e, me.f.id, xp); if (win) await earn(e, me.f.id, 300 + 40 * L, 'pvp:win', { ref: id, idem: `pvp:${id}:${me.f.id}` }); }
      if (win) { if (!farm) { const dr = await winDrop(e, me.f.id); if (dr) out.push(dr); } await track(e, me.f.id, 'win'); await grantPathXp(e, me.f.id, 30 + L); alert(e, 'pvp', 'PVP VICTORY', [`${me.f.name} defeated ${op.f.name}`, `Rating ${delta >= 0 ? '+' : ''}${delta}`]); }
      await checkAchievements(e, me.f.id);
    }
    out.push(draw ? '🤝 Draw.' : `🏆 ${s.fighters.find(f => f.id === w)!.name} wins the duel!`); if (farm) out.push('⚠️ Farm protection: 5+ fights vs this player in the last hour — no rewards or rating change.');
    return out;
  }
  // free-for-all
  for (const { f, pr } of rows) {
    const win = s.winner === f.id; const L = Number(pr.p.level); const delta = win ? 20 : -7;
    await e.q.run('UPDATE players SET pvp_rating=CASE WHEN pvp_rating+? < 100 THEN 100 ELSE pvp_rating+? END, pvp_wins=pvp_wins+?, pvp_losses=pvp_losses+?, wins=wins+?, losses=losses+? WHERE user_id=?', [delta, delta, win ? 1 : 0, win ? 0 : 1, win ? 1 : 0, win ? 0 : 1, f.id]);
    await e.q.run('UPDATE battle_players SET result=?, rating_delta=? WHERE battle_id=? AND user_id=?', [win ? 'win' : 'loss', delta, id, f.id]);
    await grantXp(e, f.id, Math.round(xpNeeded(L) * (win ? 0.08 : 0.02)));
    if (win) { await earn(e, f.id, 500 + 60 * L, 'ffa:win', { ref: id, idem: `ffa:${id}:${f.id}` }); await track(e, f.id, 'win'); alert(e, 'pvp', 'FFA VICTORY', [`${f.name} is the last one standing!`]); }
  }
  out.push(s.winner ? `🏆 ${s.fighters.find(f => f.id === s.winner)!.name} wins the free-for-all!` : '🤝 Draw.'); return out;
}
async function settlePve(e: Env, id: string, s: BState, me: Fighter): Promise<string[]> {
  const pve = s.pve!; const pr = (await getProfile(e, me.id))!; const L = Number(pr.p.level); const won = s.winnerTeam === 0; const out: string[] = [];
  if (!won) {
    await e.q.run('UPDATE players SET losses=losses+1 WHERE user_id=?', [me.id]); await e.q.run('UPDATE battle_players SET result=? WHERE battle_id=? AND user_id=?', ['loss', id, me.id]);
    await saveVitals(e, me.id, Math.max(1, Math.round(pr.stats.maxHp * 0.1)), me.mana);
    if (pve.mode === 'survival' && pve.cleared > Number(pr.p.survival_best)) { await e.q.run('UPDATE players SET survival_best=? WHERE user_id=?', [pve.cleared, me.id]); }
    if (pve.mode === 'survival' && pve.cleared > 0) { const xp = await grantXp(e, me.id, Math.round(xpNeeded(L) * 0.03 * pve.cleared)); const b = await earn(e, me.id, (80 + 30 * L) * pve.cleared, 'survival', { ref: id, idem: `pve:${id}` }); out.push(`🌊 Survived ${pve.cleared} wave(s): +${fmt(xp)} XP, +${fmt(b)} BTG`); }
    out.push('💀 You were defeated. HP restored to 10%.'); return out;
  }
  const waves = Math.max(1, pve.cleared); const m = pve.rewardMult;
  const xp = await grantXp(e, me.id, Math.round(xpNeeded(L) * 0.06 * m * waves)); const btg = await earn(e, me.id, Math.round((100 + 50 * L) * m * waves), 'pve:' + pve.mode, { ref: id, idem: `pve:${id}` });
  await e.q.run('UPDATE players SET wins=wins+1, dungeon_clears=dungeon_clears+? WHERE user_id=?', [pve.mode === 'dungeon' || pve.mode === 'gate' || pve.mode === 'raid' ? 1 : 0, me.id]);
  await e.q.run('UPDATE battle_players SET result=? WHERE battle_id=? AND user_id=?', ['win', id, me.id]);
  await track(e, me.id, 'win'); if (pve.mode !== 'fight') await track(e, me.id, 'dungeon'); await grantPathXp(e, me.id, 25 + L);
  await saveVitals(e, me.id, me.hp, me.mana);
  out.push(`🏆 Victory! +${fmt(xp)} XP, +${fmt(btg)} BTG`);
  { const dr = await winDrop(e, me.id); if (dr) out.push(dr); }
  if (pve.mode === 'tower') { const n = await e.q.run('UPDATE players SET tower_floor=tower_floor+1 WHERE user_id=? AND tower_floor=?', [me.id, (pve.floor || 1) - 1]); if (n) out.push(`🗼 Tower floor ${pve.floor} cleared!`); }
  if (e.rng() < 0.3) { const it = pick(e.rng, DROPS); await e.q.run('INSERT INTO inventory(user_id,item_id,qty) VALUES(?,?,1) ON CONFLICT(user_id,item_id) DO UPDATE SET qty=inventory.qty+1', [me.id, it]); out.push(`🎁 Loot: ${ITEMS[it].emoji} ${ITEMS[it].name}`); }
  alert(e, 'victory', 'VICTORY', [`${pve.name} cleared`, `+${fmt(xp)} XP · +${fmt(btg)} BTG`]);
  await checkAchievements(e, me.id); return out;
}
export async function history(env: Env, u: string, limit = 10) {
  const rows = await env.q.all("SELECT b.id,b.kind,b.finished_at,bp.result,bp.rating_delta,b.state FROM battle_players bp JOIN battles b ON b.id=bp.battle_id WHERE bp.user_id=? AND b.status='done' ORDER BY b.finished_at DESC LIMIT ?", [u, limit]);
  return rows.map(r => { const s = JSON.parse(r.state) as BState; return { id: r.id, kind: r.kind, at: r.finished_at, result: r.result, delta: r.rating_delta, vs: s.fighters.filter(f => f.id !== u).map(f => f.name).join(', ') }; });
}
