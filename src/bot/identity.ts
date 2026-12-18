// WhatsApp identifier handling: JIDs (phone@s.whatsapp.net), LIDs (id@lid), device suffixes (:12), mappings, owner recognition.
import type { Env } from '../engine/core.ts';
export interface Ident { user: string; server: string; device?: string }
export function parseJid(raw?: string | null): Ident | null {
  if (!raw) return null; const m = String(raw).trim().match(/^([^@:]+)(?::(\d+))?(?:_\d+)?@?(.*)$/); if (!m) return null;
  return { user: m[1], device: m[2], server: m[3] || 's.whatsapp.net' };
}
export const isLid = (j?: string | null) => parseJid(j)?.server === 'lid' || /@hosted\.lid$/.test(j || '');
export const isPn = (j?: string | null) => { const p = parseJid(j); return !!p && (p.server === 's.whatsapp.net' || p.server === 'c.us'); };
export const isGroupJid = (j?: string | null) => /@g\.us$/.test(j || '');
/** canonical key: "pn:2348012345678" or "lid:1234567" (device suffix removed). */
export function canon(j?: string | null): string | null { const p = parseJid(j); if (!p) return null; return (p.server === 'lid' ? 'lid:' : 'pn:') + p.user.replace(/\D/g, p.server === 'lid' ? '' : ''); }
export const phoneOf = (j?: string | null) => { const p = parseJid(j); return p && (p.server === 's.whatsapp.net' || p.server === 'c.us') ? p.user.replace(/\D/g, '') : null; };
export async function learn(env: Env, lidJid: string | undefined | null, pnJid: string | undefined | null) {
  const lid = canon(lidJid), ph = phoneOf(pnJid); if (!lid || !ph || !lid.startsWith('lid:')) return;
  await env.q.run('INSERT INTO wa_identities(identifier,phone,updated_at) VALUES(?,?,?) ON CONFLICT(identifier) DO UPDATE SET phone=excluded.phone, updated_at=excluded.updated_at', [lid, ph, env.now]);
  await env.q.run('UPDATE users SET phone=? WHERE lid=? AND phone IS NULL', [ph, lid.slice(4)]).catch(() => {});
}
/** Resolve any JID/LID to a phone number if known (directly, or via learned mapping). */
export async function resolvePhone(env: Env, j?: string | null): Promise<string | null> {
  const ph = phoneOf(j); if (ph) return ph; const k = canon(j); if (!k) return null;
  return (await env.q.get('SELECT phone FROM wa_identities WHERE identifier=?', [k]))?.phone ?? null;
}
const OC: Map<object, { s: Set<string>; t: number }> = ((globalThis as any).__ownerCache ??= new Map());
export async function ownerNumbers(env: Env): Promise<Set<string>> {
  const hit = OC.get(env.cfg as object); if (hit && Date.now() - hit.t < 20000) return hit.s;
  const s = new Set(env.cfg.owners); const extra = await env.q.get("SELECT value FROM bot_config WHERE key='owners'"); if (extra) for (const n of JSON.parse(extra.value)) s.add(n);
  for (const r of await env.q.all("SELECT phone FROM users WHERE role='owner' AND phone IS NOT NULL")) s.add(r.phone); OC.set(env.cfg as object, { s, t: Date.now() }); return s;
}
export async function isOwnerJid(env: Env, j?: string | null, fromMe = false): Promise<boolean> {
  if (fromMe) return true; const ph = await resolvePhone(env, j); if (!ph) return false; return (await ownerNumbers(env)).has(ph);
}
export async function userByJid(env: Env, j?: string | null) {
  const p = parseJid(j); if (!p) return null; const ph = await resolvePhone(env, j);
  if (ph) { const u = await env.q.get('SELECT * FROM users WHERE phone=?', [ph]); if (u) return u; }
  if (p.server === 'lid') return (await env.q.get('SELECT * FROM users WHERE lid=?', [p.user])) ?? null; return null;
}
