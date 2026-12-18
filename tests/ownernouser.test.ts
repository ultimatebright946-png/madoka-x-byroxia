import { test } from 'node:test'; import assert from 'node:assert/strict';
import { boot, J, OWNER } from './helpers.ts';
test('owner without a player account can run .ban without crashing', async () => {
  const b = await boot(); await b.say('.register Bob male', J(2)); const r = await b.say('.ban user=Bob', OWNER + '@s.whatsapp.net');
  assert.doesNotMatch(r, /went wrong|TypeError/); assert.match(r, /banned|register|not a registered/i);
});
