import { loadConfig } from '../src/core/config.ts'; import { openPg } from '../src/db/pg.ts';
const cfg = loadConfig(); if (!cfg.databaseUrl) { console.error('DATABASE_URL missing'); process.exit(1); }
const db = await openPg(cfg.databaseUrl); const r = await db.get('SELECT 1 AS ok'); const t = await db.get("SELECT COUNT(*) AS c FROM information_schema.tables WHERE table_schema='public'");
console.log('connected:', r?.ok === 1, '· tables:', t?.c); await db.close();
