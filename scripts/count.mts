import { buildRegistry } from '../src/commands/index.ts'; const r: any = buildRegistry(); const l = r.list();
console.log('visible commands', l.length, 'aliases', l.reduce((n: number, c: any) => n + c.aliases.length, 0));
