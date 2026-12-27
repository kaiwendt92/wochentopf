// Kleiner Zugang über psql, damit kein Datenbanktreiber als Abhängigkeit nötig ist
import { spawn } from 'node:child_process';import fs from 'node:fs';import path from 'node:path';import { randomUUID } from 'node:crypto';
const base = process.env.TEST_DATABASE_URL;
if (!base) throw new Error('TEST_DATABASE_URL fehlt, bitte mit "npm run test:db" starten.');
const m = /^postgres(?:ql)?:\/\/(?:[^@/]*@)?([^/?]*)\/([^?]*)(?:\?(.*))?$/.exec(base);
if (!m) throw new Error('TEST_DATABASE_URL: erwartet wird postgresql://nutzer@host:port/datenbank');
const hosts = [m[1].replace(/:\d+$/, ''), new URLSearchParams(m[3]).get('host') || '', new URLSearchParams(m[3]).get('hostaddr') || ''];
// Schutz vor Versehen: nie gegen ein echtes Projekt laufen
if (!hosts.every(h => !h || h.startsWith('/') || ['localhost', '127.0.0.1', '[::1]'].includes(h))) throw new Error('Die Tests laufen nur gegen eine lokale Datenbank.');
const name = 'wochentopf_test_' + randomUUID().slice(0, 8), own = path.join(process.env.PGBIN || '/usr/lib/postgresql/16/bin', 'psql'), psql = fs.existsSync(own) ? own : 'psql';
const target = base.replace(/^(postgres(?:ql)?:\/\/[^/]*\/)[^?]*/, `$1${name}`);

export const lit = v => v == null ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? String(v)
  : Array.isArray(v) ? `array[${v.map(lit)}]::text[]` : typeof v === 'object' ? lit(JSON.stringify(v)) + '::jsonb' : `'${String(v).replaceAll("'", "''")}'`;
function exec(url, sql) {
  return new Promise((ok, fail) => {
    const p = spawn(psql, ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-d', url], { env: { ...process.env, PGCLIENTENCODING: 'UTF8', PGOPTIONS: '-c client_min_messages=warning' } });
    let out = '', err = '';p.stdout.on('data', d => out += d);p.stderr.on('data', d => err += d);p.on('error', fail);p.stdin.on('error', () => {});
    p.on('close', c => {
      if (!c) return ok(out.trim());
      const x = /ERROR:\s+(\w{5}): (.*)/.exec(err);fail(Object.assign(new Error(x ? x[2] : err), { state: x?.[1], full: err }));
    });
    p.stdin.end(sql);
  });
}
export const admin = sql => exec(target, sql);
export const rows = async sql => JSON.parse(await admin(`select coalesce(json_agg(zeile), '[]') from (${sql}) zeile`));
/* Als angemeldete Person (uid) oder anonym (null), wie PostgREST es tut: Rolle und Claims je Transaktion.
   nach: läuft vor dem Commit, um Überschneidungen zu erzwingen */
const as = (uid, sql, nach = '', claims = {}) => admin(`begin;set local role ${uid ? 'authenticated' : 'anon'};set local "request.jwt.claims" = ${lit(JSON.stringify(uid ? { sub: uid, role: 'authenticated', ...claims } : { role: 'anon' }))};\n${sql};\n${nach}\ncommit;`);
export const read = async (uid, sql) => JSON.parse(await as(uid, `select coalesce(json_agg(zeile), '[]') from (${sql}) zeile`));
export const write = (uid, sql) => as(uid, sql);
export const rpc = async (uid, fn, args = {}, nach, claims) => JSON.parse(await as(uid, `select to_jsonb(public.${fn}(${Object.entries(args).map(([k, v]) => `${k} => ${lit(v)}`)}))`, nach, claims));
/* Anmeldung mit Passwort vor so vielen Sekunden, wie sie im Token steht */
export const mitPasswort = (vor = 0) => ({ amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) - vor }] });

export async function setup() {
  await exec(base, `create database ${name}`);
  await admin(fs.readFileSync(new URL('supabase-nachbau.sql', import.meta.url), 'utf8'));
  const dir = new URL('../../supabase/migrations/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await admin('set role postgres;\n' + fs.readFileSync(new URL(f, dir), 'utf8'));
}
export const teardown = () => exec(base, `drop database if exists ${name} with (force)`);

/* Konten für Tests entstehen ohne Einladung, dafür ruht der Trigger auf auth.users */
export const ohnePruefung = 'set session_replication_role = replica;';
/* Bausteine */
export async function person(o = {}) {
  const id = randomUUID();await admin(`${ohnePruefung}insert into auth.users values (${lit(id)}, ${lit(id + '@example.org')})`);
  if (o !== null) await profil(id, o);
  return id;
}
/* Ohne p_version wird wie in der App auf dem aktuellen Stand aufgebaut */
export const profil = async (id, o = {}) => rpc(id, 'profil_speichern', { p_allergien: [], p_abneigungen: [], p_ernaehrungsform: 'alles', p_kein_schwein: false, p_ziele: null, p_einwilligung: true,
  p_version: 'p_version' in o ? o.p_version : (await read(id, 'select version from public.profile'))[0]?.version ?? 0, ...o });
export const anlegen = async uid => (await rpc(uid, 'haushalt_anlegen', { p_name: 'Zuhause', p_anzeigename: 'Test' })).haushalt_id;
export const einladen = (uid, h) => rpc(uid, 'einladung_erstellen', { p_haushalt: h });
export const beitreten = (uid, code, o = {}) => rpc(uid, 'haushalt_beitreten', { p_code: code, p_anzeigename: 'Gast', p_einwilligung: true, ...o });
export async function haushalt(...profile) {
  const [a, ...rest] = await Promise.all((profile.length ? profile : [{}, {}]).map(p => person(p))), h = await anlegen(a);
  for (const b of rest) await beitreten(b, (await einladen(a, h)).code);
  return { h, a, b: rest[0], c: rest[1] };
}
export const speichern = (uid, h, pfad, inhalt, version = null, nach) => rpc(uid, 'dokument_speichern', { p_haushalt: h, p_pfad: pfad, p_inhalt: inhalt, p_version: version }, nach);
export const version = async h => (await rows(`select regeln_version v from public.haushalte where id = ${lit(h)}`))[0]?.v;
