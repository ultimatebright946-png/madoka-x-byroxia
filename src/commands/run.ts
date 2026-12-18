import { buildRegistry } from './index.ts';
import type { Registry } from './registry.ts';
import type { Ctx, Result, Target, GroupApi } from './kit.ts';
import { GameError } from '../core/errors.ts';
import { makeEnv, tx, type App, cfgGet, cdLeft, takeCd } from '../engine/core.ts';
import { parseJid, phoneOf, userByJid, isOwnerJid, ownerNumbers, resolvePhone, learn } from '../bot/identity.ts';
import { renderAlert } from './render.ts';
import { log } from '../core/log.ts';
import { dur } from '../core/util.ts';
import { box, header } from './kit.ts';
const HEADED = new Set(['profile', 'hunter', 'fight', 'pathways', 'harbingers', 'messengers', 'honouredones', 'marshals', 'monarchs', 'rulers', 'help']);

export interface Incoming {
  text: string; platform: 'whatsapp' | 'web' | 'test'; senderName?: string; senderJid?: string; userId?: string; msgId?: string; fromMe?: boolean;
  mentions?: Target[]; replied?: Target; isGroup?: boolean; groupId?: string; isGroupAdmin?: boolean; group?: GroupApi; media?: any; quotedMedia?: any; extra?: Record<string, any>;
}
let REG: Registry | null = null;
export const registry = () => (REG ??= buildRegistry());
export function parseLine(text: string, prefix: string) {
  const t = text.trim(); if (!t.startsWith(prefix) || t.length <= prefix.length) return null;
  const toks: string[] = []; const re = /"([^"]*)"|(\S+)/g; let m; const body = t.slice(prefix.length); while ((m = re.exec(body))) toks.push(m[1] ?? m[2]);
  const name = (toks.shift() || '').toLowerCase(); if (!/^[a-z0-9_]{1,40}$/.test(name)) return null;
  const flags: Record<string, string> = {}; const args: string[] = [];
  for (const a of toks) { const f = /^(user|txt|ref)=(.+)$/i.exec(a); if (f) flags[f[1].toLowerCase()] = f[2]; else if (a.toLowerCase() === 'replied') flags.replied = '1'; else args.push(a); }
  return { name, args, flags };
}
const boxed = (msg: string) => box('NOTICE', [msg]);
const MENUNAV = ['profile', 'fight', 'stands', 'pc', 'kingdoms', 'bank'];

export async function runLine(app: App, inc: Incoming): Promise<Result | null> {
  const env = makeEnv(app); const prefix = app.cfg.prefix; const reg = registry();
  let text = inc.text ?? '';
  try {
    // resolve user (server-side only)
    let user: any = null;
    if (inc.userId) user = await env.q.get('SELECT * FROM users WHERE id=?', [inc.userId]);
    else if (inc.senderJid) user = await userByJid(env, inc.senderJid);
    if (user && user.banned && user.role !== 'owner') return /^\s*\./.test(text) ? { text: boxed('🔨 Your account is banned.') } : null;
    // menu number reply
    if (!text.startsWith(prefix) && user && /^[1-6]$/.test(text.trim()) && !inc.isGroup) { const st = await env.q.get("SELECT updated_at FROM game_states WHERE user_id=? AND game='menunav'", [user.id]); if (st && env.now - Number(st.updated_at) < 120e3) { await env.q.run("DELETE FROM game_states WHERE user_id=? AND game='menunav'", [user.id]); text = prefix + MENUNAV[Number(text.trim()) - 1]; } }
    const p = parseLine(text, prefix); if (!p) return null;
    if (inc.msgId) { const n = await env.q.run('INSERT INTO seen_messages(msg_id,created_at) VALUES(?,?) ON CONFLICT DO NOTHING', [inc.msgId, env.now]); if (!n) return null; }
    const cmd = reg.get(p.name);
    // owner / mod resolution
    let isOwner = false; if (inc.platform === 'whatsapp') isOwner = await isOwnerJid(env, inc.senderJid, inc.fromMe);
    if (user && user.phone && (await ownerNumbers(env)).has(user.phone)) isOwner = true;
    if (user && user.role === 'owner') isOwner = true;
    if (isOwner && user && user.role !== 'owner') { await env.q.run("UPDATE users SET role='owner' WHERE id=?", [user.id]); user.role = 'owner'; }
    const isMod = !!user && user.role === 'mod';
    if (!cmd) return { text: boxed(`Unknown command .${p.name}\nTry .menu or .help`) };
    // hidden-existence: staff-only finance commands look unknown to everyone else
    if (cmd.perm === 'mod' && !isOwner && !isMod && ['earnings', 'pendingorders', 'viewpayments', 'sales', 'salestoday', 'salesweek', 'salesmonth'].includes(cmd.name)) return { text: boxed(`Unknown command .${p.name}\nTry .menu or .help`) };
    const mode = (await cfgGet(env, 'mode')) || app.cfg.mode;
    if (mode.toUpperCase() === 'PRIVATE' && !isOwner && !(user && user.approved) && !['register', 'help', 'ping', 'owner', 'menu'].includes(cmd.name)) return { text: boxed('🔐 The bot is in PRIVATE mode. Ask the Owner to approve you.') };
    if (inc.groupId) { const g = await env.q.get('SELECT data FROM group_settings WHERE group_id=?', [inc.groupId]); if (g && inc.senderJid && (JSON.parse(g.data).muted || []).includes(inc.senderJid) && !isOwner) return null; }
    if (user && !isOwner) { const ex = await cdLeft(env, user.id, 'exiled'); if (ex > 0 && !['help', 'ping', 'support', 'owner'].includes(cmd.name)) return { text: boxed(`🏝️ You are exiled for another ${dur(ex)}.`) }; }
    // permission tiers
    const perm = cmd.perm;
    if (perm === 'owner' && !isOwner) { const { denyOwner } = await import('./kit.ts'); const stub: any = { env, user }; try { await denyOwner(stub); } catch (e: any) { return { text: boxed(e.message) }; } }
    if (perm === 'mod' && !isOwner && !isMod) return { text: boxed('🛡️ Moderators and the Creator only.') };
    if ((perm === 'group' || perm === 'groupadmin') && !inc.isGroup) return { text: boxed('👥 Use this command inside a group.') };
    if (perm === 'groupadmin' && !isOwner && !isMod && !inc.isGroupAdmin) return { text: boxed('🛡️ Group admins only.') };
    if (perm === 'player' && !user && cmd.name !== 'register') return { text: boxed('You are not registered yet.\nUse .register <name> <male|female|other>') };
    if (cmd.cd && user) { const ok = await takeCd(env, user.id, 'cmd:' + cmd.name, cmd.cd); if (!ok) return { text: boxed(`⏳ Slow down — ${cmd.name} is on cooldown.`) }; }
    // learn LID<->phone when both known
    if (inc.extra?.lid && inc.extra?.pn) await learn(env, inc.extra.lid, inc.extra.pn).catch(() => {});
    const pj = parseJid(inc.senderJid); const ident = { phone: await resolvePhone(env, inc.senderJid), lid: pj?.server === 'lid' ? pj.user : (inc.extra?.lid ? parseJid(inc.extra.lid)?.user ?? null : null) }; if (!ident.phone && inc.extra?.pn) ident.phone = phoneOf(inc.extra.pn);
    const base: Omit<Ctx, 'env'> = { senderIdent: ident, app, reg, platform: inc.platform, user, args: p.args, text: p.args.join(' '), flags: p.flags, mentions: inc.mentions ?? [], replied: inc.replied, senderName: inc.senderName ?? user?.username ?? 'Hunter', senderJid: inc.senderJid, isOwner, isMod, isGroup: !!inc.isGroup, isGroupAdmin: !!inc.isGroupAdmin, groupId: inc.groupId, group: inc.group, msgId: inc.msgId, cmd, quotedMedia: inc.quotedMedia, media: inc.media, extra: inc.extra };
    const exec = async (e: typeof env) => { const c: Ctx = { ...base, env: e } as Ctx; if (!c.user && c.cmd.name === 'register') c.user = undefined; const r = await cmd.run(c); return typeof r === 'string' ? { text: r } : r; };
    const res: Result = cmd.noTx ? await exec(env) : await tx(env, exec);
    if (HEADED.has(cmd.name) && !res.text.startsWith('╭━━★')) res.text = header(user?.username ? ((await env.q.get('SELECT name FROM players WHERE user_id=?', [user.id]))?.name ?? base.senderName) : base.senderName, prefix) + '\n\n' + res.text;
    if (env.ev.length) { res.alerts = [...(res.alerts ?? []), ...env.ev]; res.text += '\n\n' + env.ev.map(renderAlert).join('\n\n'); }
    return res;
  } catch (e: any) {
    if (e instanceof GameError) return { text: boxed(e.message) };
    log.error('command failed', text.slice(0, 60), e); return { text: boxed('Something went wrong. Please try again; if it keeps happening use .support') };
  }
}
void resolvePhone;
