import { boot, OWNER } from '../tests/helpers.ts';
import { createHttp } from '../src/server/http.ts';
const b = await boot(); const srv = createHttp(b.app, { webDir: new URL('../web', import.meta.url).pathname, assetsDir: new URL('../public/assets', import.meta.url).pathname });
await new Promise<void>(r => srv.listen(0, '127.0.0.1', r)); const port = (srv.address() as any).port; let cookie = '', csrf = '';
const call = async (p: string, m = 'GET', body?: any) => { const r = await fetch(`http://127.0.0.1:${port}${p}`, { method: m, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...(csrf && m !== 'GET' ? { 'x-csrf-token': csrf } : {}) }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j: any = null; try { j = JSON.parse(t); } catch { } if (j?.csrf) csrf = j.csrf; return { s: r.status, ct: r.headers.get('content-type'), j, len: t.length }; };
const shape = (v: any, d = 0): any => Array.isArray(v) ? [v.length ? shape(v[0], d + 1) : 'empty'] : v && typeof v === 'object' ? (d > 2 ? '{…}' : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x, d + 1)]))) : typeof v;
for (const p of ['/', '/app.js', '/style.css', '/assets/banner-arise.jpg', '/assets/default-avatar.png', '/health']) { const r = await call(p); console.log(p, r.s, r.ct, r.len); }
for (const p of ['/api/public/info', '/api/public/leaderboards', '/api/public/policies']) console.log(p, JSON.stringify(shape((await call(p)).j)).slice(0, 600));
const reg = await call('/api/auth/register', 'POST', { username: 'tester', password: 'longenough1', gender: 'male', acceptTerms: true }); console.log('register', reg.s, JSON.stringify(shape(reg.j)));
for (const p of ['/api/me', '/api/shop', '/api/orders']) console.log(p, JSON.stringify(shape((await call(p)).j)).slice(0, 900));
console.log('cmd', JSON.stringify(shape((await call('/api/cmd', 'POST', { command: '.daily' })).j)));
console.log('link', JSON.stringify((await call('/api/me/link-code', 'POST', {})).j));
const cat = (await call('/api/public/catalog')).j; console.log('catalog', Object.keys(cat), JSON.stringify(shape(cat.stands)), JSON.stringify(shape(cat.pokemon)), JSON.stringify(shape(cat.cards)).slice(0,300));
srv.close(); srv.closeAllConnections(); process.exit(0);
