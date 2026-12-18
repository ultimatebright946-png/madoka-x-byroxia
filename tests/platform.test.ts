import { test } from 'node:test'; import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { boot, J, uidOf, OWNER } from './helpers.ts';
import { makeAi } from '../src/ai/providers.ts'; import { loadConfig } from '../src/core/config.ts';
import { isOwnerJid, learn } from '../src/bot/identity.ts'; import { createHttp, hashPw, checkPw, resetLimits } from '../src/server/http.ts';
import { openSqlite } from '../src/db/sqlite.ts'; import { wallet } from '../src/engine/core.ts';

test('AI fallback chain: skips failing providers in order, never throws, never leaks keys', async () => {
  const cfg = loadConfig({ OPENROUTER_API_KEY: 'sk-or-SECRET', OPENAI_API_KEY: 'sk-oa-SECRET', GROQ_API_KEY: 'gq-SECRET', GEMINI_API_KEY: 'gm-SECRET' }); const called: string[] = [];
  const f: any = async (url: string) => { called.push(new URL(url).host); if (/openrouter|openai/.test(url)) return new Response('x', { status: 500 }); if (/groq/.test(url)) throw new Error('network down'); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'hello from gemini' }] } }] })); };
  const ai = makeAi(cfg, f); assert.equal(await ai.ask('hi'), 'hello from gemini'); assert.deepEqual(called, ['openrouter.ai', 'api.openai.com', 'api.groq.com', 'generativelanguage.googleapis.com']);
  const dead = makeAi(cfg, (async () => { throw new Error('boom'); }) as any); assert.match(await dead.ask('x', { user: 'u2' }), /unavailable/); assert.ok(!JSON.stringify(ai.health()).includes('SECRET'));
  assert.match(await makeAi(loadConfig({})).ask('x'), /not configured/);
});
test('AI settings: 18000 ms timeout and 220 max tokens by default', () => { const c = loadConfig({}); assert.equal(c.ai.timeoutMs, 18000); assert.equal(c.ai.maxTokens, 220); assert.deepEqual(c.ai.providers.map(p => p.name), ['openrouter', 'openai', 'groq', 'gemini']); });
test('owner recognition: phone JID, device suffix, fromMe and a learned LID all resolve server-side', async () => {
  const b = await boot(); const env = b.env(); assert.ok(await isOwnerJid(env, OWNER + '@s.whatsapp.net')); assert.ok(await isOwnerJid(env, OWNER + ':12@s.whatsapp.net')); assert.ok(!(await isOwnerJid(env, '2348111111111@s.whatsapp.net'))); assert.ok(await isOwnerJid(env, 'x@lid', true));
  assert.ok(!(await isOwnerJid(env, '99887766@lid'))); await learn(env, '99887766@lid', OWNER + '@s.whatsapp.net'); assert.ok(await isOwnerJid(env, '99887766@lid'));
  await b.say('.register Boss male', '99887766@lid'); assert.match(await b.say('.addmoney 50', '99887766@lid'), /\+50 BTG/);
});
test('non-owners cannot use owner commands (spoofed text does nothing)', async () => { const b = await boot(); await b.say('.register Alice female', J(1)); assert.match(await b.say('.addmoney 999999', J(1)), /Creator \(owner\) only/); assert.match(await b.say('.ban @Alice', J(1)), /Creator/); });
test('persistence: data survives closing and reopening the database', async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'bx-')), 'p.db'); let b = await boot({}, path); await b.say('.register Alice female', J(1)); await b.say('.daily', J(1)); const a = await uidOf(b, 'Alice'); const bal = (await wallet(b.env(), a)).balance; await b.db.close();
  const db2 = openSqlite(path); const w = await db2.get('SELECT balance FROM wallets WHERE user_id=?', [a]); assert.equal(Number(w!.balance), bal); assert.ok(bal > 1000); await db2.close();
});
const listen = async (b: any) => { resetLimits(); const srv = createHttp(b.app, { webDir: '/nonexistent', assetsDir: '/nonexistent' }); await new Promise<void>(r => srv.listen(0, '127.0.0.1', r)); const port = (srv.address() as any).port; let cookie = '', csrf = '';
  const call = async (path: string, method = 'GET', body?: any, o: { csrf?: boolean } = {}) => { const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...(o.csrf !== false && csrf && method !== 'GET' ? { 'x-csrf-token': csrf } : {}) }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const j: any = await r.json().catch(() => ({})); if (j.csrf) csrf = j.csrf; return { status: r.status, j, headers: r.headers }; };
  return { srv, call, close: () => { srv.close(); srv.closeAllConnections(); } }; };
test('web: register, login, session cookie flags, CSRF, logout', async () => {
  const b = await boot(); const s = await listen(b);
  try {
    assert.equal((await s.call('/api/me')).status, 401); assert.equal((await s.call('/api/auth/register', 'POST', { username: 'webuser', password: 'short', gender: 'male', acceptTerms: true })).status, 400); assert.equal((await s.call('/api/auth/register', 'POST', { username: 'webuser', password: 'longenough1', gender: 'male' })).status, 400, 'terms required');
    const r = await s.call('/api/auth/register', 'POST', { username: 'webuser', password: 'longenough1', gender: 'male', acceptTerms: true }); assert.equal(r.status, 200); const sc = r.headers.get('set-cookie')!; assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Lax/);
    const me = await s.call('/api/me'); assert.equal(me.j.profile.name, 'webuser'); assert.equal(me.j.wallet.btg, 1000); assert.equal(me.j.wallet.ngn, 18000); assert.equal(me.j.isOwner, false);
    assert.equal((await s.call('/api/cmd', 'POST', { command: '.daily' }, { csrf: false })).status, 403); const c = await s.call('/api/cmd', 'POST', { command: '.daily' }); assert.match(c.j.text, /Daily reward/);
    assert.equal((await s.call('/api/owner/earnings')).status, 404, 'owner API hidden from players');
    const row = await b.db.get("SELECT password_hash FROM users WHERE username_lc='webuser'"); assert.match(row!.password_hash, /^scrypt\$/); assert.ok(!row!.password_hash.includes('longenough1')); assert.ok(checkPw('longenough1', row!.password_hash)); assert.ok(!checkPw('wrong', row!.password_hash));
    await s.call('/api/auth/logout', 'POST', {}); assert.equal((await s.call('/api/me')).status, 401);
  } finally { s.close(); }
});
test('web login: wrong password rejected; brute force is rate-limited', async () => { const b = await boot(); await b.db.run("INSERT INTO users(id,username,username_lc,password_hash,role,created_at) VALUES('u1','x','x',?, 'player',?)", [hashPw('rightpassword'), Date.now()]); const s = await listen(b); try { let last = 0; for (let i = 0; i < 12; i++) last = (await s.call('/api/auth/login', 'POST', { username: 'x', password: 'bad' + i })).status; assert.equal(last, 429); } finally { s.close(); } });
test('website ↔ WhatsApp sync: link code binds one account; both platforms see the same wallet', async () => {
  const b = await boot(); const s = await listen(b);
  try {
    await s.call('/api/auth/register', 'POST', { username: 'syncer', password: 'longenough1', gender: 'female', acceptTerms: true }); const { j } = await s.call('/api/me/link-code', 'POST', {}); assert.match(j.code, /^[0-9A-F]{8}$/);
    assert.match(await b.say('.link ' + j.code, J(7)), /Linked/); assert.match(await b.say('.link ' + j.code, J(8)), /Invalid|expired|already/i);
    await b.say('.daily', J(7)); const waBal = await b.say('.balance', J(7)); const web = await s.call('/api/me'); assert.ok(web.j.wallet.btg > 1000); assert.ok(waBal.includes(web.j.wallet.btg.toLocaleString('en-US')));
    await s.call('/api/cmd', 'POST', { command: '.deposit 500' }); assert.match(await b.say('.bank', J(7)), /Bank: 500/);
  } finally { s.close(); }
});
test('web: only the owner reaches the owner dashboard API, and approval delivers coins', async () => {
  const b = await boot(); const s = await listen(b);
  try {
    await s.call('/api/auth/register', 'POST', { username: 'buyer', password: 'longenough1', gender: 'male', acceptTerms: true }); const o = await s.call('/api/orders', 'POST', { product: 'coins:starter' }); assert.equal(o.status, 200); assert.equal(o.j.amountNgn, 1000); await s.call('/api/orders/paid', 'POST', { ref: o.j.ref, payRef: 'TXN-998877' });
    const s2 = await listen(b); await s2.call('/api/auth/register', 'POST', { username: 'ownerweb', password: 'longenough1', gender: 'male', acceptTerms: true }); assert.equal((await s2.call('/api/owner/orders')).status, 404);
    await b.db.run("UPDATE users SET phone=? WHERE username_lc='ownerweb'", [OWNER]); assert.equal((await s2.call('/api/owner/orders')).status, 200); const ap = await s2.call('/api/owner/approve', 'POST', { ref: o.j.ref }); assert.equal(ap.j.status, 'paid'); assert.equal((await s.call('/api/me')).j.wallet.coins, 100); assert.equal((await s2.call('/api/owner/earnings')).j.total.ngn, 1000); s2.close();
  } finally { s.close(); }
});
test('command center is generated from the live registry', async () => { const b = await boot(); const s = await listen(b); try { const r = await s.call('/api/public/commands'); const { registry } = await import('../src/commands/run.ts'); assert.equal(r.j.count, registry().list().length); assert.ok(r.j.sections.some((x: any) => x.commands.some((c: any) => c.name === 'menu'))); } finally { s.close(); } });
