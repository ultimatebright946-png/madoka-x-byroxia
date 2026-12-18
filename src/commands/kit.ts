import type { Env, App, Alert } from '../engine/core.ts';
import { GameError, fail } from '../core/errors.ts';
import { getProfile, findPlayerByName, type Profile } from '../engine/players.ts';
import { userByJid } from '../bot/identity.ts';
import { dur } from '../core/util.ts';

export type Perm = 'public' | 'player' | 'group' | 'groupadmin' | 'mod' | 'owner';
export interface Target { userId?: string; jid?: string; name: string }
export interface GroupApi { id: string; members(): Promise<{ jid: string; admin: boolean }[]>; kick(jids: string[]): Promise<void>; add(jids: string[]): Promise<void>; promote(jids: string[]): Promise<void>; demote(jids: string[]): Promise<void>; setAnnounce(on: boolean): Promise<void>; inviteLink(): Promise<string>; info(): Promise<{ subject: string; size: number; desc?: string }>; botIsAdmin: boolean }
export interface Result { text: string; image?: { jid?: string; asset?: string; url?: string; file?: string }; mentions?: string[]; alerts?: Alert[]; doc?: { path: string; name: string }; action?: string }
export interface Ctx {
  env: Env; app: App; reg: any; platform: 'whatsapp' | 'web' | 'test'; user?: any; args: string[]; text: string; flags: Record<string, string>;
  mentions: Target[]; replied?: Target; senderName: string; senderJid?: string; senderIdent?: { phone?: string | null; lid?: string | null };
  isOwner: boolean; isMod: boolean; isGroup: boolean; isGroupAdmin: boolean; groupId?: string; group?: GroupApi; msgId?: string; cmd: Command; quotedMedia?: any; media?: any;
  extra?: Record<string, any>;
}
export interface Command { name: string; aliases?: string[]; cat: string; desc: string; usage: string; perm: Perm; cd?: number; noTx?: boolean; hidden?: boolean; examples?: string[]; run: (c: Ctx) => Promise<Result | string> }

const SC: Record<string, string> = Object.fromEntries([...'ᴀʙᴄᴅᴇғɢʜɪᴊᴋʟᴍɴᴏᴘǫʀsᴛᴜᴠᴡxʏᴢ'].map((ch, i) => [ch, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i]]).concat([['ꜱ', 'S']]));
export const plainTitle = (t: string) => [...t].map(ch => SC[ch] ?? ch).join('').toUpperCase();
const stylize = (t: string) => [...t.toUpperCase()].map(ch => ch >= 'A' && ch <= 'Z' ? String.fromCodePoint(0x1d670 + ch.charCodeAt(0) - 65) : ch).join('');
export const BRAND = stylize(process.env.BOT_NAME || 'Madoka');
const EMO: [RegExp, string][] = [[/main|general/i, '⚔️'], [/profile|player/i, '👤'], [/combat|fight|battle|pvp/i, '⚔️'], [/stand|serum/i, '🧿'], [/poke/i, '🐾'], [/king|guild|marshal/i, '🏰'], [/card/i, '🃏'], [/money|econom|bank|work|coin|premium|pay/i, '💰'], [/monarch/i, '👑'], [/harbinger|messenger|honoured|ruler|authorit|awaken/i, '🌑'], [/admin|creator|owner/i, '🛡️'], [/gamble|chip|casino/i, '🎲'], [/game|quest|mission/i, '🎮'], [/fun|meter|utility/i, '✨'], [/item|gear|shop|inventory/i, '🎒'], [/skill/i, '📘'], [/path/i, '🧭']];
const emojiOf = (t: string) => { const m = /^(\p{Extended_Pictographic}\uFE0F?)/u.exec(t.trim()); if (m) return m[1]; return EMO.find(([r]) => r.test(t))?.[1] ?? '⚔️'; };
const stripEmoji = (t: string) => t.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '').replace(/\p{Extended_Pictographic}\uFE0F?/gu, '').trim();
/** Madoka category block. Lines are rendered as "┣ ✦ line"; blank lines are dropped. */
export const box = (title: string, lines: (string | undefined | false)[], _foot = true) => { const raw = stripEmoji(title) || title, e = emojiOf(title + ' ' + plainTitle(raw)); return `*${e} ${plainTitle(raw)} ${e}*\n${lines.filter((l): l is string => !!l && l.trim() !== '').map(l => `┣ ✦ ${l.replace(/\n/g, '\n┃   ')}`).join('\n')}\n┗━━━━━━━━━━━`; };
/** Madoka header used by .menu, .profile and the main listing commands. */
export const header = (userName: string, prefix = '.') => `╭━━★彡 ${BRAND} 彡★━━╮\n┃  𖤓 Prefix: ${prefix}\n┃  𖤓 Name: ${userName}\n┃  𖤓 Creator: Benjamin\n╰━━━━━━━━━━━━━╯\nꕥ *.support* for support ticket\nꕥ *.community* for official groups\nꕥ *.addbot* for adding in your group`;
export const FOOT = `*${BRAND} • THE MONARCH SYSTEM*`;
export const T = (text: string): Result => ({ text });
export async function me(c: Ctx): Promise<Profile> {
  if (!c.user) fail('You are not registered yet. Use .register <name> <male|female|other> (or sign up on the website).');
  const p = await getProfile(c.env, c.user.id); if (!p) fail('Profile missing. Use .register <name> <gender>.'); return p;
}
export async function target(c: Ctx, o: { self?: boolean; needPlayer?: boolean } = { self: true, needPlayer: false }): Promise<Target | null> {
  const { env } = c;
  if (c.flags.user) { const id = await findPlayerByName(env, c.flags.user); return { userId: id ?? undefined, name: c.flags.user }; }
  if (c.flags.txt) return { name: c.flags.txt };
  if (c.flags.replied && c.replied) return c.replied;
  if (c.mentions.length) return c.mentions[0];
  const at = c.args.find(a => a.startsWith('@') && a.length > 1);
  if (at) { const id = await findPlayerByName(env, at); if (id) return { userId: id, name: at.slice(1) }; return { name: at.slice(1) }; }
  if (c.replied) return c.replied;
  return o.self === false ? null : { userId: c.user?.id, jid: c.senderJid, name: c.senderName };
}
export async function targetPlayerId(c: Ctx, allowSelf = false): Promise<string> {
  const t = await target(c, { self: allowSelf }); if (!t) fail('Mention, reply to, or name a player (e.g. @user, user=Name).');
  let id = t.userId; if (!id && t.jid) id = (await userByJid(c.env, t.jid))?.id; if (!id) fail(`${t.name} is not a registered player.`);
  if (!allowSelf && id === c.user?.id) fail('You cannot target yourself.'); return id!;
}
export const nameOf = async (c: Ctx, id: string) => (await c.env.q.get('SELECT name FROM players WHERE user_id=?', [id]))?.name ?? 'Unknown';
export const arg = (c: Ctx, i: number) => c.args[i];
export function restFrom(c: Ctx, i: number) { return c.args.slice(i).filter(a => !(a.startsWith('@') && c.mentions.length)).join(' ').trim(); }
export const ms = (m: number) => m * 60e3;
export function def(name: string, cat: string, desc: string, run: Command['run'], o: Partial<Command> = {}): Command {
  return { name, cat, desc, usage: o.usage ?? `.${name}`, perm: o.perm ?? 'player', run, ...o };
}
export const needOwner = async (c: Ctx) => { if (!c.isOwner) await denyOwner(c); };
export const needMod = (c: Ctx) => { if (!c.isOwner && !c.isMod) fail('🛡️ Moderators and the Creator only.'); };
export { GameError, fail, dur };

/** Owner gate with the required wording for Monarchs/Rulers (they may only raise MANA). */
export async function denyOwner(c: Ctx): Promise<never> {
  if (c.user) { const r = await c.env.q.get("SELECT 1 AS x FROM player_authorities WHERE user_id=? AND kind IN ('monarch','ruler')", [c.user.id]); if (r) fail('Monarchs/Rulers can only increase MANA. Use .grantmana'); }
  return fail('👑 This command is for the Creator (owner) only.');
}

/** WhatsApp JID of a target (for profile pictures): its own jid, else looked up from the registered player. */
export async function jidOf(c: Ctx, t?: Target | null): Promise<string | undefined> {
  if (t?.jid) return t.jid; const id = t?.userId ?? (t ? undefined : c.user?.id); if (!id) return c.senderJid || undefined;
  const u = await c.env.q.get('SELECT phone,lid FROM users WHERE id=?', [id]); return u?.phone ? u.phone + '@s.whatsapp.net' : u?.lid ? u.lid + '@lid' : undefined;
}
