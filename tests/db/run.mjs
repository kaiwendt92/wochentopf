// Startet die Datenbanktests. Mit TEST_DATABASE_URL gegen einen laufenden lokalen Server (Superuser),
// sonst gegen einen Wegwerf-Cluster, der danach wieder verschwindet.
import { spawnSync } from 'node:child_process';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), bin = process.env.PGBIN || '/usr/lib/postgresql/16/bin';
const root = process.getuid?.() === 0, user = process.env.PGTESTUSER || 'postgres';
const run = (cmd, args) => {
  const [c, a] = root ? ['runuser', ['-u', user, '--', cmd, ...args]] : [cmd, args], r = spawnSync(c, a, { encoding: 'utf8', cwd: '/', stdio: ['ignore', 'pipe', 'pipe'] });
  if (r.error || r.status !== 0) throw new Error(`${path.basename(cmd)}: ${r.error?.message || r.stderr || r.stdout}`);
  return r.stdout.trim();
};
let url = process.env.TEST_DATABASE_URL, dir = null, started = false, code = 1;
const stop = () => {
  if (started) { started = false; try { run(path.join(bin, 'pg_ctl'), ['-D', path.join(dir, 'daten'), '-m', 'immediate', '-w', 'stop']) } catch (e) { console.error(e.message) } }
  if (dir) { fs.rmSync(dir, { recursive: true, force: true }); dir = null }
};
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { stop(); process.exit(1) });
try {
  if (!url) {
    if (!fs.existsSync(path.join(bin, 'initdb'))) throw new Error(`Kein Postgres unter ${bin}. PGBIN oder TEST_DATABASE_URL setzen.`);
    dir = root ? run('mktemp', ['-d', '/tmp/wochentopf-db-XXXXXX']) : fs.mkdtempSync(path.join(os.tmpdir(), 'wochentopf-db-'));
    const data = path.join(dir, 'daten');
    run(path.join(bin, 'initdb'), ['-D', data, '-U', 'supabase_admin', '-A', 'trust', '-E', 'UTF8', '--locale=C.UTF-8', '--no-sync']);
    // Nur über einen Socket im eigenen Verzeichnis (0700), kein offener Port
    started = true;
    run(path.join(bin, 'pg_ctl'), ['-D', data, '-w', '-l', path.join(dir, 'log'), '-o', `-c listen_addresses='' -c unix_socket_directories='${dir}' -c fsync=off`, 'start']);
    url = `postgresql://supabase_admin@/postgres?host=${encodeURIComponent(dir)}`;
  }
  const files = fs.readdirSync(here).filter(f => f.endsWith('.test.mjs')).map(f => path.join(here, f));
  code = spawnSync(process.execPath, ['--test', '--test-reporter=spec', ...files], { stdio: 'inherit', env: { ...process.env, TEST_DATABASE_URL: url } }).status ?? 1;
} catch (e) { console.error(e.message) } finally { stop() }
process.exit(code);
