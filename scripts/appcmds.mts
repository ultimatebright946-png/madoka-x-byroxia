import { readFileSync } from 'node:fs'; import { buildRegistry } from '../src/commands/index.ts';
const src = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8'); const reg: any = buildRegistry();
const names = new Set<string>(); for (const m of src.matchAll(/['`]\.([a-z0-9]+)/g)) names.add(m[1]); for (const m of src.matchAll(/\['([a-z ',]+)'\]\.map\(c => cmdBtn/g)) m[1].split("', '").forEach(x => names.add(x.replace(/'/g, '')));
const bad = [...names].filter(n => !reg.get(n)); console.log('checked', names.size, 'unknown:', bad);
