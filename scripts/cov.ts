import { buildRegistry, coverage } from '../src/commands/index.ts';
const r = buildRegistry(); const c = coverage(r); console.log(JSON.stringify({ ...c, missing: c.missing.length ? c.missing : [], extra: c.extra }, null, 0));
console.log('missing:', c.missing.join(' ')); console.log('extra:', c.extra.join(' '));
