// Startet die Datenbanktests gegen ein lokales Postgres, siehe cluster.mjs
import { spawnSync } from 'node:child_process';import fs from 'node:fs';import path from 'node:path';import { fileURLToPath } from 'node:url';import { starten } from './cluster.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
let db, code = 1;
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { db?.stop(); process.exit(1) });
try {
  db = starten();
  const files = fs.readdirSync(here).filter(f => f.endsWith('.test.mjs')).map(f => path.join(here, f));
  code = spawnSync(process.execPath, ['--test', '--test-reporter=spec', '--test-concurrency=1', ...files], { stdio: 'inherit', env: { ...process.env, TEST_DATABASE_URL: db.url } }).status ?? 1;
} catch (e) { console.error(e.message) } finally { db?.stop() }
process.exit(code);
