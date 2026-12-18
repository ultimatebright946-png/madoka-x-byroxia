import { loadConfig } from '../src/core/config.ts'; import { openPg } from '../src/db/pg.ts'; import { migrate } from '../src/db/migrate.ts'; import { seedCatalog } from '../src/engine/seed.ts';
const cfg = loadConfig(); if (!cfg.databaseUrl) { console.error('DATABASE_URL missing'); process.exit(1); }
const db = await openPg(cfg.directUrl || cfg.databaseUrl); const a = await migrate(db); await seedCatalog(db); console.log('applied:', a.length ? a.join(', ') : 'nothing (up to date)'); await db.close();
