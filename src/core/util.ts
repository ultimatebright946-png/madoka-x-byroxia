import { randomInt, randomUUID, createHash } from 'node:crypto';
export type Rng = () => number;
export const cryptoRng: Rng = () => randomInt(0, 2 ** 40) / 2 ** 40;
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const rint = (r: Rng, a: number, b: number) => a + Math.floor(r() * (b - a + 1));
export const pick = <T>(r: Rng, a: readonly T[]): T => a[Math.floor(r() * a.length)];
export function weighted<T>(r: Rng, items: readonly T[], w: (t: T) => number): T {
  const tot = items.reduce((s, i) => s + w(i), 0); let x = r() * tot;
  for (const i of items) { x -= w(i); if (x < 0) return i; }
  return items[items.length - 1];
}
export const uid = () => randomUUID();
export const fmt = (n: number) => Math.floor(Number(n) || 0).toLocaleString('en-US');
export const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
export const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export const hashNum = (s: string) => parseInt(sha(s).slice(0, 8), 16);
export const bar = (pct: number, len = 10, f = '▰', e = '▱') => { const n = Math.round(clamp(pct, 0, 100) / 100 * len); return f.repeat(n) + e.repeat(len - n); };
export const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);
export function weekKey(t: number) { const d = new Date(t); const j = new Date(Date.UTC(d.getUTCFullYear(), 0, 1)); return `${d.getUTCFullYear()}-W${Math.floor((d.getTime() - j.getTime()) / 604800000)}`; }
export const dur = (ms: number) => { const s = Math.ceil(ms / 1000); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? `${h}h ${m}m` : m ? `${m}m ${x}s` : `${x}s`; };
export const dateFmt = (t: number) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const pretty = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').split(' ').map(cap).join(' ');
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
/** 1k 2.5m 3b, "all", "half" */
export function parseAmount(s: string | undefined, all = 0): number | null {
  if (!s) return null; s = s.toLowerCase().replace(/,/g, '').trim();
  if (s === 'all' || s === 'max') return all; if (s === 'half') return Math.floor(all / 2);
  const m = s.match(/^(\d+(?:\.\d+)?)([kmbt]?)$/); if (!m) return null;
  const v = Math.floor(Number(m[1]) * ({ '': 1, k: 1e3, m: 1e6, b: 1e9, t: 1e12 } as any)[m[2]]);
  return Number.isSafeInteger(v) && v <= 1e13 ? v : null;
}
export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
