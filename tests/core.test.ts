import { test } from 'node:test'; import assert from 'node:assert/strict';
import { boot, J, OWNER, uidOf } from './helpers.ts';
import { buildRegistry, coverage } from '../src/commands/index.ts';
import { CATALOG } from '../src/data/authorities.ts';
import { xpNeeded } from '../src/data/world.ts';
import { calc } from '../src/commands/h_fun.ts';
import { parseLine } from '../src/commands/run.ts';

test('registry: all 665 menu commands registered with handlers, no duplicates', () => {
  const r = buildRegistry(); const c = coverage(r); assert.equal(c.catalog, 665); assert.deepEqual(c.missing, []); assert.ok(r.all.every(x => typeof x.run === 'function'));
  assert.ok(CATALOG.length >= 50);
});
test('menu uses the Madoka design and keeps command names', async () => {
  const b = await boot(); await b.say('.register Benjamin male'); const m = await b.say('.menu');
  assert.match(m, /╭━━★彡 𝙼𝙰𝙳𝙾𝙺𝙰 彡★━━╮/); assert.match(m, /Creator: Benjamin/); assert.match(m, /\*⚔️ MAIN SYSTEM ⚔️\*\n┣ ✦ \.menu\n┣ ✦ \.help\n┣ ✦ \.ping/); assert.match(m, /┗━━━━━━━━━━━/); assert.match(m, /\*𝙼𝙰𝙳𝙾𝙺𝙰 • THE MONARCH SYSTEM\*/);
  assert.doesNotMatch(m.replace('.architect', ''), /〔|┈⊷|✫|ARCHITECT|Powered by/i);
});
test('profile: Madoka header, no flower emoji', async () => {
  const b = await boot(); await b.say('.register Benjamin male'); const p = await b.say('.profile'); assert.doesNotMatch(p, /🌸/); assert.match(p, /HUNTER PROFILE/); assert.match(p, /Name: Benjamin/);
});
test('registration, duplicate, gender validation', async () => {
  const b = await boot(); assert.match(await b.say('.register A male'), /Name must be/); assert.match(await b.say('.register Alice robot'), /Usage/); assert.match(await b.say('.register Alice female'), /Welcome, Alice/); assert.match(await b.say('.register Alice female'), /already registered/);
});
test('xp curve: level 500 needs 25,000,000', () => assert.equal(xpNeeded(500), 25_000_000));
test('safe calculator', () => { assert.equal(calc('2*(3+4)'), 14); assert.equal(calc('2^10'), 1024); assert.throws(() => calc('process.exit()')); assert.throws(() => calc('1/0')); });
test('prefix/flag parsing', () => { const p = parseLine('.gay user=Sam replied', '.')!; assert.equal(p.name, 'gay'); assert.equal(p.flags.user, 'Sam'); assert.equal(p.flags.replied, '1'); assert.equal(parseLine('hello', '.'), null); });
test('unregistered users are told to register; unknown commands do not crash', async () => {
  const b = await boot(); assert.match(await b.say('.profile', J(5)), /not registered/i); assert.match(await b.say('.nosuchcommand'), /Unknown command/);
});
test('every command runs without an internal error (player and owner)', async () => {
  const b = await boot(); await b.say('.register Alice female'); await b.say('.register Boss male', OWNER + '@s.whatsapp.net'); const { registry } = await import('../src/commands/run.ts'); const bad: string[] = [];
  const e = console.error; console.error = () => {};
  try { for (const c of registry().all) for (const who of [J(1), OWNER + '@s.whatsapp.net']) { if (c.name === 'shutdown') continue; if (/Something went wrong/.test(await b.say('.' + c.name, who))) bad.push(c.name); } } finally { console.error = e; }
  assert.deepEqual(bad, []);
});
void uidOf;
