import { GameError, fail } from '../core/errors.ts';
import { uid, clamp, pick, hashNum, sha, fmt } from '../core/util.ts';
import { type Env, tx, alert, credit, wallet, buffVal, activeBuffs, track } from './core.ts';
import { RACES, CLASSES, xpNeeded, rankFor, MAX_LEVEL, PETS, type Mods } from '../data/world.ts';
import { ITEMS } from '../data/items.ts';
import { entitlements } from './payments.ts';
import { STANDS, CARDS } from '../data/collectibles.ts';
import { pathwayById } from '../data/pathways.ts';
import { KINDS, THEMES, SECTIONS, sectionOf, type Kind, type Passive } from '../data/authorities.ts';

export const GENDERS: Record<string, string> = { male: 'male', m: 'male', man: 'male', boy: 'male', female: 'female', f: 'female', woman: 'female', girl: 'female', other: 'other', nonbinary: 'other', nb: 'other', o: 'other' };
export const START_BTG = 1000;

export async function uniqueUsername(env: Env, base: string) {
  base = base.replace(/\s+/g, ' ').trim().slice(0, 24) || 'Hunter';
  for (let i = 0; i < 50; i++) {
    const name = i === 0 ? base : `${base.slice(0, 20)}${i + 1}`;
    if (!(await env.q.get('SELECT 1 AS x FROM users WHERE username_lc=?', [name.toLowerCase()]))) return name;
  }
  return base + Math.floor(env.rng() * 1e6);
}
export async function createAccount(env: Env, o: { username: string; name?: string; passwordHash?: string | null; phone?: string | null; lid?: string | null; gender: string; role?: string; referral?: string }) {
  const gender = GENDERS[(o.gender || '').toLowerCase()]; if (!gender) fail('Gender must be male, female or other.');
  const name = (o.name || o.username).trim().slice(0, 24); if (name.length < 2) fail('Name must be at least 2 characters.');
  return tx(env, async e => {
    const username = await uniqueUsername(e, o.username);
    const id = uid(); const race = pick(e.rng, Object.keys(RACES));
    await e.q.run('INSERT INTO users(id,username,username_lc,password_hash,phone,lid,role,created_at) VALUES(?,?,?,?,?,?,?,?)', [id, username, username.toLowerCase(), o.passwordHash ?? null, o.phone ?? null, o.lid ?? null, o.role || 'player', e.now]);
    const code = sha(id).slice(0, 6).toUpperCase();
    await e.q.run('INSERT INTO players(user_id,name,name_lc,gender,race,hp,mana,vitals_at,referral_code,joined_at) VALUES(?,?,?,?,?,?,?,?,?,?)', [id, name, name.toLowerCase(), gender, race, 1e9, 1e9, e.now, code, e.now]);
    await e.q.run('INSERT INTO wallets(user_id,balance) VALUES(?,0)', [id]);
    await credit(e, id, START_BTG, 'welcome', { idem: 'welcome:' + id });
    await e.q.run('INSERT INTO player_titles(user_id,title,granted_at) VALUES(?,?,?)', [id, 'Hunter', e.now]);
    if (o.referral) await redeemReferral(e, id, o.referral).catch(() => {});
    return id;
  });
}
export async function redeemReferral(env: Env, uid_: string, code: string) {
  code = code.trim().toUpperCase();
  return tx(env, async e => {
    const ref = await e.q.get('SELECT user_id FROM players WHERE referral_code=?', [code]); if (!ref) fail('Unknown referral code.');
    if (ref.user_id === uid_) fail('You cannot refer yourself.');
    const n = await e.q.run('INSERT INTO referrals(referee_id,referrer_id,created_at) VALUES(?,?,?) ON CONFLICT DO NOTHING', [uid_, ref.user_id, e.now]);
    if (!n) fail('You already used a referral code.');
    await credit(e, uid_, 2500, 'referral:welcome', { idem: 'ref-in:' + uid_ });
    await credit(e, ref.user_id, 5000, 'referral:reward', { idem: 'ref-out:' + uid_ });
    return ref.user_id as string;
  });
}

// ---------- stats ----------
export interface Stats { maxHp: number; maxMana: number; atk: number; def: number; spd: number; crit: number; xpMult: number; btgMult: number; power: number; infinity: boolean; auth: { kind: Kind; section: string; evo: number }[] }
export const baseStats = (L: number) => ({ hp: 100 + L * 20, mana: 50 + L * 5, atk: 10 + L * 3, def: 5 + L * 2, spd: 10 + L });
const mulIn = (m: Record<string, number>, mods: Mods) => { for (const k of Object.keys(mods)) m[k] = (m[k] ?? 1) + ((mods as any)[k] - 1); };
export async function computeStats(env: Env, p: any): Promise<Stats> {
  const L = Number(p.level), b = baseStats(L);
  const m: Record<string, number> = { hp: 1, mana: 1, atk: 1, def: 1, spd: 1 };
  mulIn(m, RACES[p.race]?.mods || {}); if (p.class && CLASSES[p.class]) mulIn(m, CLASSES[p.class].mods);
  let crit = 0.05, xpMult = 1, btgMult = 1, infinity = false;
  const add = (x: Passive, f = 1) => { m.atk += (x.atk || 0) * f; m.def += (x.def || 0) * f; m.spd += (x.spd || 0) * f; m.hp += (x.hp || 0) * f; m.mana += (x.mana || 0) * f; crit += (x.crit || 0) * f; xpMult += (x.xp || 0) * f; btgMult += (x.btg || 0) * f; };
  const pw = pathwayById(p.pathway);
  if (pw) { const s = pw.scale, st = p.pathway_stage + 1; m.atk += (s.atk || 0) * st; m.def += (s.def || 0) * st; m.spd += (s.spd || 0) * st; m.hp += (s.hp || 0) * st; m.mana += (s.mana || 0) * st; crit += (s.crit || 0) * st; }
  const auth = (await env.q.all('SELECT kind,section,evo FROM player_authorities WHERE user_id=?', [p.user_id])) as any[];
  for (const a of auth) {
    const f = 1 + 0.15 * (a.evo - 1), k = KINDS[a.kind as Kind]; if (!k) continue;
    const base = { ...k.base }; if (a.kind === 'monarch') { add({ atk: .2, def: .2, spd: .2, hp: .2, mana: .2 }, f); } else add(base, f);
    const sec = sectionOf(a.kind, a.section); if (sec) add(THEMES[sec.theme].p, f);
    if (a.kind === 'honoured' && (await env.q.get("SELECT value FROM bot_config WHERE key='honoured_infinity'"))?.value !== 'off') infinity = true;
  }
  const eq = await env.q.all('SELECT item_id,level FROM equipment WHERE user_id=?', [p.user_id]);
  const flat = { atk: 0, def: 0, spd: 0, hp: 0, mana: 0 };
  for (const e of eq) { const it = ITEMS[e.item_id]; if (!it?.stats) continue; const f = 1 + 0.1 * e.level; flat.atk += (it.stats.atk || 0) * f; flat.def += (it.stats.def || 0) * f; flat.spd += (it.stats.spd || 0) * f; flat.hp += (it.stats.hp || 0) * f; flat.mana += (it.stats.mana || 0) * f; crit += (it.stats.crit || 0); }
  const st = await env.q.get('SELECT s.stand_id,s.level FROM player_stands s WHERE s.user_id=? AND s.equipped=1', [p.user_id]);
  if (st) { const d = STANDS.find(x => x.id === st.stand_id); if (d) { const f = 0.015 * (1 + 0.1 * (st.level - 1)); m.atk += d.power * f; m.spd += d.speed * f; m.def += d.durability * f; crit += d.precision_ * 0.004; m.mana += d.potential * f * 0.7; } }
  const cards = await env.q.all('SELECT card_id,level FROM player_cards WHERE user_id=? AND qty>0', [p.user_id]);
  let cs = 0; for (const c of cards) { const d = CARDS.find(x => x.id === c.card_id); if (d) cs += d.power * (1 + 0.25 * (c.level - 1)); }
  const cb = Math.min(0.2, cs / 50000); m.atk += cb; m.def += cb;
  if (p.pet && PETS[p.pet]) { const f = env.now - p.pet_fed_at < 86400e3 ? 1 : 0.5, pt = PETS[p.pet]; m.atk += pt.atk * f; m.def += pt.def * f; m.spd += pt.spd * f; }
  for (const bf of await activeBuffs(env, p.user_id)) {
    if (bf.key.startsWith('domain:')) { const d = KINDS[bf.key.slice(7) as Kind]?.domain; if (d) { m.atk += d.atk; m.def += d.def; m.spd += d.spd; } }
    if (bf.key === 'xp2') xpMult += 1; if (bf.key === 'ruler') { xpMult += 0.5; btgMult += 0.5; }
  }
  const stats = {
    maxHp: Math.round((b.hp * m.hp) + flat.hp + p.alloc_hp * 10), maxMana: Math.round((b.mana * m.mana) + flat.mana + p.alloc_mana * 5),
    atk: Math.round((b.atk * m.atk) + flat.atk + p.alloc_atk * 2), def: Math.round((b.def * m.def) + flat.def + p.alloc_def * 2), spd: Math.round((b.spd * m.spd) + flat.spd + p.alloc_spd),
  };
  const power = Math.round(stats.atk * 2 + stats.def * 1.5 + stats.spd + stats.maxHp / 10 + stats.maxMana / 10 + Number(p.army) * 2 + Number(p.bonus_power));
  return { ...stats, crit: clamp(crit, 0, 0.75), xpMult, btgMult, power, infinity, auth };
}
export interface Profile { user: any; p: any; w: any; stats: Stats; owner: boolean }
export async function getProfile(env: Env, uid_: string): Promise<Profile | null> {
  const user = await env.q.get('SELECT * FROM users WHERE id=?', [uid_]); if (!user) return null;
  const p = await env.q.get('SELECT * FROM players WHERE user_id=?', [uid_]); if (!p) return null;
  const w = await wallet(env, uid_); const stats = await computeStats(env, p);
  const mins = Math.max(0, (env.now - Number(p.vitals_at)) / 60000);
  p.hp = Math.round(Math.min(stats.maxHp, Number(p.hp) + stats.maxHp * 0.02 * mins)); p.mana = Math.round(Math.min(stats.maxMana, Number(p.mana) + stats.maxMana * 0.03 * mins));
  return { user, p, w, stats, owner: user.role === 'owner' };
}
export const saveVitals = (env: Env, u: string, hp: number, mana: number) => env.q.run('UPDATE players SET hp=?,mana=?,vitals_at=? WHERE user_id=?', [Math.max(0, Math.round(hp)), Math.max(0, Math.round(mana)), env.now, u]);

// ---------- xp / levels ----------
export async function multipliers(env: Env, u: string) { const p = await env.q.get('SELECT * FROM players WHERE user_id=?', [u]); const s = await computeStats(env, p); const ent = await entitlements(env, u); return { xp: Math.min(8, s.xpMult * ent.xp), btg: Math.min(8, s.btgMult * ent.gold) }; }
export async function earn(env: Env, u: string, base: number, kind: string, o: any = {}) {
  const m = await multipliers(env, u); const amt = Math.max(1, Math.round(base * m.btg));
  await credit(env, u, amt, kind, o); await track(env, u, 'earn', amt); return amt;
}
export async function grantXp(env: Env, u: string, base: number, o: { raw?: boolean } = {}) {
  return tx(env, async e => {
    const mult = o.raw ? 1 : (await multipliers(e, u)).xp; const amt = Math.max(1, Math.round(base * mult));
    const before = await e.q.get('SELECT level FROM players WHERE user_id=?', [u]); if (!before) return amt;
    await e.q.run('UPDATE players SET xp=xp+? WHERE user_id=?', [amt, u]);
    let gained = 0;
    for (let i = 0; i < 200; i++) {
      const p = await e.q.get('SELECT level,xp FROM players WHERE user_id=?', [u]); const need = xpNeeded(Number(p!.level));
      if (Number(p!.level) >= MAX_LEVEL || Number(p!.xp) < need) break;
      const n = await e.q.run('UPDATE players SET xp=xp-?, level=level+1, stat_points=stat_points+3, skill_points=skill_points+1 WHERE user_id=? AND level=? AND xp>=?', [need, u, p!.level, need]);
      if (n) gained++;
    }
    if (gained) {
      const after = await e.q.get('SELECT level,name FROM players WHERE user_id=?', [u]); const L = Number(after!.level);
      alert(e, 'levelup', 'LEVEL UP', [`${after!.name} reached Level ${L}`, '+' + gained * 3 + ' stat points · +' + gained + ' skill points']);
      if (rankFor(L) !== rankFor(Number(before.level))) alert(e, 'rank', 'RANK UPGRADE', [`New rank: ${rankFor(L)}`]);
      await checkAchievements(e, u);
    }
    return amt;
  });
}
export async function grantPathXp(env: Env, u: string, n: number) { await env.q.run('UPDATE players SET pathway_xp=pathway_xp+? WHERE user_id=? AND pathway IS NOT NULL', [n, u]); }

// ---------- achievements & titles ----------
export const ACHIEVEMENTS: { key: string; name: string; reward: number; title?: string; test: (c: any) => boolean }[] = [
  { key: 'first_blood', name: 'First Blood', reward: 500, test: c => c.p.wins >= 1 }, { key: 'warrior', name: 'Warrior (10 wins)', reward: 3000, title: 'Warrior', test: c => c.p.wins >= 10 },
  { key: 'champion', name: 'Champion (100 wins)', reward: 30000, title: 'Champion', test: c => c.p.wins >= 100 }, { key: 'lvl10', name: 'Level 10', reward: 2000, test: c => c.p.level >= 10 },
  { key: 'lvl25', name: 'Level 25', reward: 10000, title: 'Veteran', test: c => c.p.level >= 25 }, { key: 'lvl50', name: 'Level 50', reward: 50000, title: 'Elite Hunter', test: c => c.p.level >= 50 },
  { key: 'rich', name: 'Rich (100k BTG)', reward: 5000, test: c => c.w.balance >= 1e5 }, { key: 'millionaire', name: 'Millionaire', reward: 25000, title: 'Tycoon', test: c => c.w.balance >= 1e6 },
  { key: 'collector', name: 'Collector (10 cards)', reward: 8000, title: 'Collector', test: c => c.cards >= 10 }, { key: 'stand_user', name: 'Stand User', reward: 5000, title: 'Stand User', test: c => c.stands >= 1 },
  { key: 'trainer', name: 'Trainer (3 Pokémon)', reward: 3000, title: 'Trainer', test: c => c.poke >= 3 }, { key: 'pathfinder', name: 'Pathfinder', reward: 2000, test: c => !!c.p.pathway },
  { key: 'awakened', name: 'Awakened', reward: 20000, title: 'Awakened', test: c => c.auth >= 1 }, { key: 'guilded', name: 'Guild Member', reward: 1000, test: c => c.guild }, { key: 'kingdom', name: 'Citizen', reward: 1000, test: c => c.kingdom },
];
export async function checkAchievements(env: Env, u: string) {
  const p = await env.q.get('SELECT * FROM players WHERE user_id=?', [u]); if (!p) return;
  const w = await wallet(env, u); const cnt = async (sql: string) => Number((await env.q.get(sql, [u]))?.c ?? 0);
  const c = { p: { ...p, wins: Number(p.wins), level: Number(p.level) }, w, cards: await cnt('SELECT COUNT(*) AS c FROM player_cards WHERE user_id=? AND qty>0'), stands: await cnt('SELECT COUNT(*) AS c FROM player_stands WHERE user_id=?'),
    poke: await cnt('SELECT COUNT(*) AS c FROM player_pokemon WHERE user_id=?'), auth: await cnt('SELECT COUNT(*) AS c FROM player_authorities WHERE user_id=?'), guild: await cnt('SELECT COUNT(*) AS c FROM guild_members WHERE user_id=?') > 0, kingdom: await cnt('SELECT COUNT(*) AS c FROM kingdom_members WHERE user_id=?') > 0 };
  for (const a of ACHIEVEMENTS) {
    if (!a.test(c)) continue;
    const n = await env.q.run('INSERT INTO achievements(user_id,key,unlocked_at) VALUES(?,?,?) ON CONFLICT DO NOTHING', [u, a.key, env.now]);
    if (n) { await credit(env, u, a.reward, 'achievement:' + a.key, { idem: `ach:${u}:${a.key}` }); if (a.title) await env.q.run('INSERT INTO player_titles(user_id,title,granted_at) VALUES(?,?,?) ON CONFLICT DO NOTHING', [u, a.title, env.now]); alert(env, 'achievement', 'ACHIEVEMENT UNLOCKED', [a.name, `+${fmt(a.reward)} BTG` + (a.title ? ` · title: ${a.title}` : '')]); }
  }
}
export async function findPlayerByName(env: Env, name: string) {
  const n = name.replace(/^@/, '').trim().toLowerCase(); if (!n) return null;
  return (await env.q.get('SELECT user_id FROM players WHERE name_lc=?', [n]))?.user_id ?? (await env.q.get('SELECT id FROM users WHERE username_lc=?', [n]))?.id ?? null;
}
export const displayRank = (profile: Profile) => profile.owner ? 'Creator' : rankFor(Number(profile.p.level));
