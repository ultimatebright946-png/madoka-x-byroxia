import puppeteer from '/opt/npm-tools/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js'; import { boot } from '../tests/helpers.ts'; import { createHttp } from '../src/server/http.ts';
const b = await boot(); const srv = createHttp(b.app, { webDir: new URL('../web', import.meta.url).pathname, assetsDir: new URL('../public/assets', import.meta.url).pathname });
await new Promise<void>(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${(srv.address() as any).port}`;
const br = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-gpu'], headless: true }); const pg = await br.newPage(); await pg.setViewport({ width: 1100, height: 800 });
const errs: string[] = []; pg.on('pageerror', e => errs.push('pageerror ' + e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push('console ' + m.text()); }); pg.on('requestfailed', r => errs.push('reqfail ' + r.url()));
const text = () => pg.evaluate(() => document.querySelector('#app')!.textContent || ''); const wait = (ms = 400) => new Promise(r => setTimeout(r, ms));
await pg.goto(base + '/'); await wait(); console.log('landing:', (await text()).slice(0, 120)); await pg.screenshot({ path: '/tmp/s-landing.png' });
await pg.goto(base + '/#/auth'); await wait();
await pg.evaluate(() => { const f = document.querySelectorAll('form')[1] as HTMLFormElement; (f.elements.namedItem('u') as any).value = 'webhunter'; (f.elements.namedItem('p') as any).value = 'longenough1'; (f.elements.namedItem('p2') as any).value = 'longenough1'; (f.elements.namedItem('t') as any).checked = true; f.requestSubmit(); });
await wait(900);
console.log('after register hash:', await pg.evaluate(() => location.hash), '| alert visible:', await pg.evaluate(() => !document.querySelector('#alert')!.classList.contains('hidden')), '| ARISE shown:', await pg.evaluate(() => document.querySelector('#alert')!.textContent!.includes('ARISE.')));
await pg.screenshot({ path: '/tmp/s-alert.png' }); await pg.click('#alert button'); await wait(200);
console.log('dashboard:', (await text()).slice(0, 160));
await pg.evaluate(() => { for (const x of document.querySelectorAll('button')) if (x.textContent === '.daily') (x as HTMLElement).click(); }); await wait(900);
console.log('daily output:', (await pg.evaluate(() => document.querySelector('pre.out')!.textContent))!.slice(0, 200).replace(/\n/g, ' | '));
const visit: Record<string, string> = {};
for (const r of ['/pathways', '/combat', '/stands', '/pokemon', '/cards', '/economy', '/guilds', '/kingdoms', '/leaderboards', '/commands', '/legal', '/owner', '/nope']) { await pg.goto(base + '/#' + r); await wait(500); visit[r] = (await text()).slice(0, 70).replace(/\n/g, ' '); }
console.log(visit);
// click every command button on cards + economy and make sure each prints output
for (const r of ['/cards', '/economy', '/combat', '/pathways']) { await pg.goto(base + '/#' + r); await wait(500); const n = await pg.evaluate(() => [...document.querySelectorAll('button')].filter(x => /^\./.test(x.textContent || '')).length);
  let ok = 0, tot = 0; for (let i = 0; i < Math.min(n, 12); i++) { await pg.evaluate((i) => { const bs = [...document.querySelectorAll('button')].filter(x => /^\./.test(x.textContent || '')); (bs[i] as HTMLElement).click(); }, i); await wait(250); const o = await pg.evaluate(() => document.querySelector('pre.out')?.textContent || ''); tot++; if (/^> \./.test(o) && o.length > 8) ok++; }
  console.log(r, 'buttons', n, 'clicked', tot, 'with output', ok); }
// form validation: bad amount refused client-side
await pg.goto(base + '/#/economy'); await wait(500); await pg.evaluate(() => { const f = document.querySelector('form.row') as HTMLFormElement; (f.elements.namedItem('a') as HTMLInputElement).value = 'abc'; f.requestSubmit(); }); await wait(200); console.log('validation msg:', await pg.evaluate(() => document.querySelector('.err')?.textContent));
await pg.screenshot({ path: '/tmp/s-econ.png' }); await pg.goto(base + '/#/commands'); await wait(600); await pg.screenshot({ path: '/tmp/s-cmds.png' });
console.log('ERRORS:', errs); await br.close(); srv.close(); srv.closeAllConnections(); process.exit(0);
