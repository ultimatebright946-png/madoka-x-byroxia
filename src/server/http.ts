import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import type { App } from '../engine/core.ts';
import { makeEnv, audit } from '../engine/core.ts';
import { createAccount, getProfile, findPlayerByName } from '../engine/players.ts';
import { runLine, registry } from '../commands/run.ts';
import { board, BOARDS } from '../engine/leaderboards.ts';
import { catalog, createOrder, submitPayment, decide, sales, entitlements, REFUND_POLICY, expireOrders } from '../engine/payments.ts';
import { PATHWAYS } from '../data/pathways.ts';
import { STANDS, CARDS, SPECIES } from '../data/collectibles.ts';
import { GameError } from '../core/errors.ts';
import { isOwnerJid, ownerNumbers } from '../bot/identity.ts';
import { TERMS, PRIVACY, RULES } from '../commands/h_pay.ts';
import { log } from '../core/log.ts';
import { uid } from '../core/util.ts';

export const hashPw = (pw: string) => { const salt = randomBytes(16); return `scrypt$${salt.toString('hex')}$${scryptSync(pw, salt, 64).toString('hex')}`; };
export const checkPw = (pw: string, h: string | null) => { if (!h) return false; const [, s, k] = h.split('$'); const a = Buffer.from(k, 'hex'), b = scryptSync(pw, Buffer.from(s, 'hex'), 64); return a.length === b.length && timingSafeEqual(a, b); };
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon' };
const hits = new Map<string, number[]>();
export const resetLimits = () => hits.clear();
const limited = (k: string, max: number, win = 60e3) => { const n = Date.now(), a = (hits.get(k) || []).filter(t => n - t < win); a.push(n); hits.set(k, a); return a.length > max; };
class HttpErr extends Error { constructor(public status: number, m: string) { super(m); } }
const COOKIE = 'bx_sid';
const parseCookies = (h?: string) => Object.fromEntries((h || '').split(';').map(x => x.trim().split('=')).filter(x => x[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));

export function createHttp(app: App, o: { webDir: string; assetsDir: string; qr?: () => string | null }) {
  const secure = app.cfg.nodeEnv === 'production';
  const json = (res: ServerResponse, code: number, body: unknown, hdr: Record<string, string | string[]> = {}) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', ...hdr }); res.end(JSON.stringify(body)); };
  async function body(req: IncomingMessage): Promise<any> { let n = 0; const ch: Buffer[] = []; for await (const c of req) { n += c.length; if (n > 100_000) throw new HttpErr(413, 'Body too large'); ch.push(c as Buffer); } try { return ch.length ? JSON.parse(Buffer.concat(ch).toString()) : {}; } catch { throw new HttpErr(400, 'Bad JSON'); } }
  async function session(req: IncomingMessage) {
    const sid = parseCookies(req.headers.cookie)[COOKIE]; if (!sid) return null; const env = makeEnv(app);
    const s = await env.q.get('SELECT s.*, u.username, u.role, u.banned, u.phone FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires_at>?', [createHash('sha256').update(sid).digest('hex'), env.now]); if (!s || s.banned) return null; return s;
  }
  const newSession = async (res: ServerResponse, userId: string) => { const env = makeEnv(app); const sid = randomBytes(32).toString('hex'), csrf = randomBytes(24).toString('hex'); await env.q.run('INSERT INTO sessions(id,user_id,csrf,expires_at,created_at) VALUES(?,?,?,?,?)', [createHash('sha256').update(sid).digest('hex'), userId, csrf, env.now + 7 * 86400e3, env.now]); return { cookie: `${COOKIE}=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${7 * 86400}${secure ? '; Secure' : ''}`, csrf }; };
  const isOwnerSess = async (s: any) => { if (s.role === 'owner') return true; if (s.phone && (await ownerNumbers(makeEnv(app))).has(s.phone)) return true; return false; };
  async function api(req: IncomingMessage, res: ServerResponse, path: string) {
    const ip = String(req.socket.remoteAddress); const m = req.method!; const env = makeEnv(app);
    if (limited('g:' + ip, 240)) throw new HttpErr(429, 'Too many requests');
    if (path === '/api/health') return json(res, 200, { ok: true, version: app.cfg.version, db: app.db.dialect });
    if (path === '/api/public/info') return json(res, 200, { name: 'Madoka', tagline: 'THE MONARCH SYSTEM', version: app.cfg.version, btgNgnRate: app.cfg.btgNgnRate, commands: registry().list().length, paymentsConfigured: catalog().configured });
    if (path === '/api/public/commands') return json(res, 200, { count: registry().list().length, sections: registry().sections().map(s => ({ title: s.title, plain: s.plain, commands: s.cmds.map(c => ({ name: c.name, description: c.desc, usage: c.usage, permission: c.perm })) })) });
    if (path === '/api/public/catalog') return json(res, 200, { pathways: PATHWAYS.map(p => ({ id: p.id, name: p.name, stages: p.stages })), stands: STANDS, cards: CARDS, pokemon: SPECIES });
    if (path === '/api/public/leaderboards') return json(res, 200, Object.fromEntries(await Promise.all(Object.keys(BOARDS).map(async k => [k, await board(env, k as any, 10)]))));
    if (path === '/api/public/policies') return json(res, 200, { terms: TERMS, privacy: PRIVACY, rules: RULES, refund: REFUND_POLICY });
    if (path === '/api/auth/register' && m === 'POST') {
      if (limited('reg:' + ip, 5, 3600e3)) throw new HttpErr(429, 'Too many sign-ups from this address'); const b = await body(req);
      const pw = String(b.password || ''); const un = String(b.username || '').trim(); if (!/^[A-Za-z0-9_]{3,20}$/.test(un)) throw new HttpErr(400, 'Username: 3-20 letters, digits or _'); if (pw.length < 8 || pw.length > 100) throw new HttpErr(400, 'Password must be 8-100 characters');
      if (!b.acceptTerms) throw new HttpErr(400, 'You must accept the Terms.');
      const id = await createAccount(env, { username: un, name: String(b.name || un), passwordHash: hashPw(pw), gender: String(b.gender || ''), referral: b.referral ? String(b.referral) : undefined }).catch(e => { if (e instanceof GameError) throw new HttpErr(400, e.message); throw e; });
      const s = await newSession(res, id); return json(res, 200, { ok: true, csrf: s.csrf }, { 'set-cookie': s.cookie });
    }
    if (path === '/api/auth/login' && m === 'POST') {
      if (limited('login:' + ip, 10, 300e3)) throw new HttpErr(429, 'Too many attempts — wait 5 minutes'); const b = await body(req); const u = await env.q.get('SELECT * FROM users WHERE username_lc=?', [String(b.username || '').toLowerCase()]);
      if (!u || !checkPw(String(b.password || ''), u.password_hash) || u.banned) { await audit(env, null, 'login.fail', u?.id ?? null, { ip: createHash('sha256').update(ip).digest('hex').slice(0, 8) }); throw new HttpErr(401, 'Invalid username or password'); }
      const s = await newSession(res, u.id); return json(res, 200, { ok: true, csrf: s.csrf }, { 'set-cookie': s.cookie });
    }
    const s = await session(req); if (!s) throw new HttpErr(401, 'Not signed in');
    if (m !== 'GET' && req.headers['x-csrf-token'] !== s.csrf) throw new HttpErr(403, 'Bad CSRF token');
    const owner = await isOwnerSess(s);
    if (path === '/api/auth/logout' && m === 'POST') { await env.q.run('DELETE FROM sessions WHERE id=?', [s.id]); return json(res, 200, { ok: true }, { 'set-cookie': `${COOKIE}=; Max-Age=0; Path=/` }); }
    if (path === '/api/me') { const pr = await getProfile(env, s.user_id); const ent = await entitlements(env, s.user_id); return json(res, 200, { csrf: s.csrf, username: s.username, role: owner ? 'owner' : s.role, isOwner: owner, whatsappLinked: !!s.phone, profile: pr && { name: pr.p.name, level: pr.p.level, xp: pr.p.xp, race: pr.p.race, power: pr.stats.power, hp: pr.p.hp, maxHp: pr.stats.maxHp, mana: pr.p.mana, maxMana: pr.stats.maxMana, army: pr.p.army, wins: pr.p.wins, pathway: pr.p.pathway, pathwayStage: pr.p.pathway_stage, location: pr.p.location, referral: pr.p.referral_code }, wallet: pr && { btg: pr.w.balance, bank: pr.w.bank, debt: pr.w.debt, coins: pr.w.coins, ngn: Math.round(pr.w.balance * app.cfg.btgNgnRate), note: 'NGN is a display estimate only; BTG cannot be withdrawn.' }, premium: ent }); }
    if (path === '/api/me/link-code' && m === 'POST') { const code = randomBytes(4).toString('hex').toUpperCase(); await env.q.run('DELETE FROM link_codes WHERE user_id=?', [s.user_id]); await env.q.run('INSERT INTO link_codes(code,user_id,expires_at) VALUES(?,?,?)', [code, s.user_id, env.now + 600e3]); return json(res, 200, { code, expiresInSeconds: 600, instruction: `Send ".link ${code}" to the bot on WhatsApp.` }); }
    if (path === '/api/cmd' && m === 'POST') {
      if (limited('cmd:' + s.user_id, 40)) throw new HttpErr(429, 'Slow down'); const b = await body(req); const line = String(b.command || '').slice(0, 300); if (!line.startsWith(app.cfg.prefix)) throw new HttpErr(400, `Commands start with ${app.cfg.prefix}`);
      const r = await runLine(app, { text: line, platform: 'web', userId: s.user_id, senderName: s.username, msgId: 'web:' + uid() }); return json(res, 200, { text: r?.text ?? '', alerts: r?.alerts ?? [], image: r?.image?.asset ?? null });
    }
    if (path === '/api/shop' && m === 'GET') { const c = catalog(); return json(res, 200, { ...c, payment: { bank: 'Moniepoint', accountName: c.configured ? process.env.MONIEPOINT_ACCOUNT_NAME : null, accountNumber: c.configured ? process.env.MONIEPOINT_ACCOUNT_NUMBER : null }, refund: REFUND_POLICY }); }
    if (path === '/api/orders' && m === 'POST') { const b = await body(req); try { return json(res, 200, await createOrder(env, s.user_id, String(b.product || ''))); } catch (e) { if (e instanceof GameError) throw new HttpErr(400, e.message); throw e; } }
    if (path === '/api/orders' && m === 'GET') { await expireOrders(env); return json(res, 200, { orders: await env.q.all('SELECT ref,product,amount_ngn,status,created_at FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT 30', [s.user_id]) }); }
    if (path === '/api/orders/paid' && m === 'POST') { const b = await body(req); try { return json(res, 200, await submitPayment(env, s.user_id, String(b.ref || ''), String(b.payRef || ''), b.proof ? String(b.proof) : undefined)); } catch (e) { if (e instanceof GameError) throw new HttpErr(400, e.message); throw e; } }
    if (path.startsWith('/api/owner/')) {
      if (!owner) throw new HttpErr(404, 'Not found'); // existence hidden from non-owners
      if (path === '/api/owner/earnings') return json(res, 200, await sales(env));
      if (path === '/api/owner/orders') return json(res, 200, { orders: await env.q.all('SELECT o.ref,o.product,o.kind,o.amount_ngn,o.status,o.pay_ref,o.proof,o.created_at,o.submitted_at,p.name FROM orders o JOIN players p ON p.user_id=o.user_id ORDER BY o.created_at DESC LIMIT 100') });
      if ((path === '/api/owner/approve' || path === '/api/owner/reject') && m === 'POST') { const b = await body(req); try { const r = await decide(env, { id: s.user_id, isOwner: true }, String(b.ref || ''), path.endsWith('approve'), b.reason ? String(b.reason) : undefined); return json(res, 200, r); } catch (e) { if (e instanceof GameError) throw new HttpErr(400, e.message); throw e; } }
      if (path === '/api/owner/audit') return json(res, 200, { logs: await env.q.all('SELECT action,actor_id,target,created_at FROM audit_logs ORDER BY created_at DESC LIMIT 100') });
    }
    throw new HttpErr(404, 'Not found');
  }
  async function serveStatic(req: IncomingMessage, res: ServerResponse, path: string) {
    const cands: string[] = [];
    if (path.startsWith('/assets/')) cands.push(join(o.assetsDir, normalize(path.slice(8)))); else cands.push(join(o.webDir, normalize(path === '/' ? '/index.html' : path)));
    for (const f of cands) { if (!f.startsWith(o.webDir) && !f.startsWith(o.assetsDir)) continue; try { const d = await readFile(f); res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream', 'cache-control': f.endsWith('.html') ? 'no-cache' : 'public, max-age=3600', 'x-content-type-options': 'nosniff' }); return res.end(d); } catch { /* try next */ } }
    if (!extname(path)) { const d = await readFile(join(o.webDir, 'index.html')); res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-cache' }); return res.end(d); }
    res.writeHead(404); res.end('Not found');
  }
  return createServer(async (req, res) => {
    res.setHeader('x-frame-options', 'DENY'); res.setHeader('referrer-policy', 'same-origin'); res.setHeader('content-security-policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'");
    try {
      const url = new URL(req.url || '/', 'http://x'); const path = decodeURIComponent(url.pathname);
      if (path === '/health') return json(res, 200, { ok: true });
      if (path === '/qr') { const key = url.searchParams.get('key'); if (!app.cfg.qrKey || key !== app.cfg.qrKey) { res.writeHead(404); return res.end('Not found'); } const q = o.qr?.(); res.writeHead(200, { 'content-type': 'text/html' }); return res.end(`<!doctype html><meta name=viewport content="width=device-width"><body style="font-family:sans-serif;background:#000;color:#fff;text-align:center"><h2>Link WhatsApp</h2>${q ? `<img alt="QR" src="${q}" width=300>` : '<p>No QR right now (already linked, or bot disabled). Refresh in a few seconds.</p>'}<script>setTimeout(()=>location.reload(),15000)</script>`); }
      if (path.startsWith('/api/')) return await api(req, res, path);
      return await serveStatic(req, res, path);
    } catch (e: any) {
      if (e instanceof HttpErr) return json(res, e.status, { error: e.message });
      log.error('http', e); json(res, 500, { error: 'Server error' });
    }
  });
}
void findPlayerByName; void isOwnerJid;
