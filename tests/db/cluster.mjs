// Lokales Postgres für Tests: mit TEST_DATABASE_URL ein laufender Server (Superuser),
// sonst ein Wegwerf-Cluster, der danach wieder verschwindet.
import { spawnSync } from 'node:child_process';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
export function starten() {
  if (process.env.TEST_DATABASE_URL) return { url: process.env.TEST_DATABASE_URL, stop() {} };
  const bin = process.env.PGBIN || '/usr/lib/postgresql/16/bin', root = process.getuid?.() === 0, user = process.env.PGTESTUSER || 'postgres';
  const run = (cmd, args) => {
    const [c, a] = root ? ['runuser', ['-u', user, '--', cmd, ...args]] : [cmd, args], r = spawnSync(c, a, { encoding: 'utf8', cwd: '/', stdio: ['ignore', 'pipe', 'pipe'] });
    if (r.error || r.status !== 0) throw new Error(`${path.basename(cmd)}: ${r.error?.message || r.stderr || r.stdout}`);
    return r.stdout.trim();
  };
  if (!fs.existsSync(path.join(bin, 'initdb'))) throw new Error(`Kein Postgres unter ${bin}. PGBIN oder TEST_DATABASE_URL setzen.`);
  let dir = root ? run('mktemp', ['-d', '/tmp/wochentopf-db-XXXXXX']) : fs.mkdtempSync(path.join(os.tmpdir(), 'wochentopf-db-')), started = false;
  const data = path.join(dir, 'daten'), stop = () => {
    if (started) { started = false; try { run(path.join(bin, 'pg_ctl'), ['-D', data, '-m', 'immediate', '-w', 'stop']) } catch (e) { console.error(e.message) } }
    if (dir) { fs.rmSync(dir, { recursive: true, force: true }); dir = null }
  };
  try {
    run(path.join(bin, 'initdb'), ['-D', data, '-U', 'supabase_admin', '-A', 'trust', '-E', 'UTF8', '--locale=C.UTF-8', '--no-sync']);
    // Nur über einen Socket im eigenen Verzeichnis (0700), kein offener Port
    started = true;
    run(path.join(bin, 'pg_ctl'), ['-D', data, '-w', '-l', path.join(dir, 'log'), '-o', `-c listen_addresses='' -c unix_socket_directories='${dir}' -c fsync=off`, 'start']);
  } catch (e) { stop(); throw e }
  return { url: `postgresql://supabase_admin@/postgres?host=${encodeURIComponent(dir)}`, stop };
}
