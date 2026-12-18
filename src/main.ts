import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadConfig } from './core/config.ts';
import { openPg } from './db/pg.ts';
import { migrate } from './db/migrate.ts';
import { seedCatalog } from './engine/seed.ts';
import { makeAi } from './ai/providers.ts';
import { createHttp } from './server/http.ts';
import { startWhatsApp } from './bot/whatsapp.ts';
import { log } from './core/log.ts';
import { cryptoRng as rng } from './core/util.ts';
import type { App } from './engine/core.ts';
import { makeEnv } from './engine/core.ts';
import { expireStale } from './engine/battles.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cfg = loadConfig();
if (!cfg.databaseUrl) { log.error('DATABASE_URL is not set. See .env.example'); process.exit(1); }
if (cfg.nodeEnv === 'production' && cfg.sessionSecret.length < 16) { log.error('SESSION_SECRET must be set (16+ chars) in production'); process.exit(1); }
const db = await openPg(cfg.databaseUrl || cfg.directUrl);
await migrate(db); await seedCatalog(db);
const app: App = { db, cfg, rng, clock: () => Date.now() };
app.ai = makeAi(cfg);
let wa: ReturnType<typeof startWhatsApp> | undefined;
if (cfg.botEnabled) wa = startWhatsApp(app, join(root, 'public', 'assets'));
const server = createHttp(app, { webDir: join(root, 'web'), assetsDir: join(root, 'public', 'assets'), qr: () => wa?.qr() ?? null });
server.listen(cfg.port, '0.0.0.0', () => log.info(`Madoka v${cfg.version} listening on :${cfg.port} (bot ${cfg.botEnabled ? 'on' : 'off'}, owners ${cfg.owners.length})`));
setInterval(() => { expireStale(makeEnv(app)).catch(e => log.warn('expireStale', e)); app.db.run('DELETE FROM seen_messages WHERE created_at<?', [Date.now() - 86400e3]).catch(() => {}); }, 60e3);
const stop = async () => { await wa?.stop(); server.close(); await db.close().catch(() => {}); process.exit(0); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
process.on('unhandledRejection', e => log.error('unhandledRejection (ignored, bot stays up)', e));
process.on('uncaughtException', e => log.error('uncaughtException (ignored, bot stays up)', e));
// keep a free-tier host from putting the service to sleep: ping our own public URL
if (cfg.publicUrl) setInterval(() => { fetch(cfg.publicUrl.replace(/\/$/, '') + '/health').catch(() => {}); }, 4 * 60e3);
