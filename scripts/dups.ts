import { ALL } from '../src/commands/index.ts';
const seen = new Map<string, number>(); ALL.forEach((c, i) => { for (const n of [c.name, ...(c.aliases || [])]) { if (seen.has(n)) console.log('DUP', n, 'idx', seen.get(n), i, c.cat); else seen.set(n, i); } });
