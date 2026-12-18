import { CATALOG } from '../data/authorities.ts';
import type { Command } from './kit.ts';
export class Registry {
  map = new Map<string, Command>(); all: Command[] = [];
  add(c: Command) {
    for (const n of [c.name, ...(c.aliases || [])]) { if (this.map.has(n)) throw new Error('duplicate command ' + n); this.map.set(n, c); }
    this.all.push(c);
  }
  get(n: string) { return this.map.get(n.toLowerCase()); }
  /** The catalog (your menu) drives sections; commands registered but absent from the catalog go to "Extra". */
  sections() {
    const used = new Set<string>(); const out = CATALOG.map(s => ({ title: s.title, plain: s.plain, cmds: s.cmds.map(n => this.get(n)).filter(Boolean) as Command[] }));
    for (const s of out) for (const c of s.cmds) used.add(c.name);
    const extra = this.all.filter(c => !used.has(c.name) && !c.hidden); if (extra.length) out.push({ title: 'ᴇxᴛʀᴀ', plain: 'extra', cmds: extra });
    return out;
  }
  list() { return this.all.filter(c => !c.hidden).map(c => ({ name: c.name, aliases: c.aliases || [], category: c.cat, description: c.desc, usage: c.usage, permission: c.perm, cooldown: c.cd || 0, examples: c.examples || [c.usage] })); }
}
