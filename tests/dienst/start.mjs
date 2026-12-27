// Nachgebauter Supabase-Dienst für die Oberflächentests: Anmeldung, Data API und Realtime auf einem lokalen Port.
// Alle Daten, Rechte und Funktionen kommen aus der echten Migration in einem lokalen Postgres, nichts davon ist nachgestellt.
import http from 'node:http';import fs from 'node:fs';import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';import { starten } from '../db/cluster.mjs';
const PORT = +process.env.DIENST_PORT || 8124, KEY = 'sb_publishable_test', GEHEIM = randomBytes(16);
const cluster = starten(); process.env.TEST_DATABASE_URL = cluster.url;
const db = await import('../db/db.mjs'), { lit } = db;
let zu = false, zuRegistrierung = false;
const ende = async () => { if (zu) return; zu = true; await db.teardown().catch(() => {}); cluster.stop(); process.exit(0) };
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, ende);
try { await db.setup() } catch (e) { console.error(e); cluster.stop(); process.exit(1) }

/* Änderungen merken wie die Publikation: nur INSERT und UPDATE auf dokumente und haushalte */
await db.admin(`create schema test; create table test.strom (nr bigserial primary key, tabelle text, art text, neu jsonb);
  create function test.merken() returns trigger language plpgsql security definer as $$ begin insert into test.strom (tabelle, art, neu) values (tg_table_name, tg_op, to_jsonb(new)); return null; end $$;
  create trigger strom after insert or update on public.dokumente for each row execute function test.merken();
  create trigger strom after insert or update on public.haushalte for each row execute function test.merken();`);

/* ---- Anmeldung ---- */
const b64 = x => Buffer.from(x).toString('base64url'), sign = s => createHmac('sha256', GEHEIM).update(s).digest('base64url');
const token = (sub, sek, seit) => { const s = b64('{"alg":"HS256","typ":"JWT"}') + '.' + b64(JSON.stringify({ sub, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + sek, sid: b64(randomBytes(6)), amr: [{ method: 'password', timestamp: seit }] })); return s + '.' + sign(s) };
const pruefe = t => { const [a, b, c] = String(t || '').split('.'); if (!c || sign(a + '.' + b) !== c) return null; const p = JSON.parse(Buffer.from(b, 'base64url')); return p.exp * 1000 > Date.now() ? p.sub : null };
const konten = new Map, refresh = new Map;let gueltig = 3600;
const amr = t => ({ amr: JSON.parse(Buffer.from(t.split('.')[1], 'base64url')).amr });
const sitzung = u => { u = { seit: Math.floor(Date.now() / 1000), ...u };const r = b64(randomBytes(12)); refresh.set(r, u); return { access_token: token(u.id, gueltig, u.seit), token_type: 'bearer', expires_in: gueltig, expires_at: Math.floor(Date.now() / 1000) + gueltig, refresh_token: r, user: nutzer(u) } };
const nutzer = u => ({ id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: konten.get(u.id)?.meta || {}, created_at: '2026-01-01T00:00:00Z' });
const personId = async id => (await db.rows(`select id, email from auth.users where id = ${lit(id)}`))[0];
const person = async email => (await db.rows(`select id, email from auth.users where lower(email) = lower(${lit(email)})`))[0];
const nein = (status, error_code, msg) => ({ status, body: { code: status, error_code, msg } });
async function auth(pfad, q, b, uid) {
  if (pfad === 'token' && q.get('grant_type') === 'password') {
    const u = await person(b.email), k = u && konten.get(u.id);
    return k && k.passwort === b.password ? { body: sitzung(u) } : nein(400, 'invalid_credentials', 'Invalid login credentials');
  }
  if (pfad === 'signup') {
    if (zuRegistrierung) return nein(422, 'signup_disabled', 'Signups not allowed for this instance');if (await person(b.email)) return nein(422, 'user_already_exists', 'User already registered');
    const id = crypto.randomUUID();try { await db.admin(`set role supabase_auth_admin;insert into auth.users (id, email, raw_user_meta_data) values (${lit(id)}, ${lit(b.email)}, ${lit(b.data || {})})`) } catch { return nein(500, 'unexpected_failure', 'Database error saving new user') }
    const [m] = await db.rows(`select raw_user_meta_data as m from auth.users where id = ${lit(id)}`);konten.set(id, { passwort: b.password, meta: m.m });return { body: sitzung({ id, email: b.email }) };
  }
  if (pfad === 'user' && uid) {
    if (!konten.has(uid) || !await personId(uid)) return nein(403, 'user_not_found', 'User from sub claim in JWT does not exist');
    const k = konten.get(uid);if (b.password) { if (b.password === k.passwort) return nein(422, 'same_password', 'New password should be different from the old password.');k.passwort = b.password }
    Object.assign(k.meta, b.data);return { body: nutzer(await personId(uid)) };
  }
  if (pfad === 'token' && q.get('grant_type') === 'refresh_token') { const u = refresh.get(b.refresh_token); if (!u) return nein(400, 'refresh_token_not_found', 'Invalid Refresh Token'); refresh.delete(b.refresh_token); return { body: sitzung(u) } }
  if (pfad === 'logout') { if (uid && q.get('scope') === 'others') for (const [k, u] of refresh) if (u.id === uid && k !== [...refresh].filter(([, x]) => x.id === uid).at(-1)[0]) refresh.delete(k);return { status: 204 } }
  return nein(404, 'not_found', pfad);
}

/* ---- Data API ---- */
const fehler = (e, uid) => ({ status: e.state === '42501' ? (uid ? 403 : 401) : e.state === '42883' ? 404 : e.state ? 400 : 500, body: { code: e.state === '42883' ? 'PGRST202' : e.state || 'XX000', message: e.message, details: null, hint: null } });
const name = s => { if (!/^[a-z_]+$/.test(s)) throw Object.assign(new Error('ungültiger Name ' + s), { state: '42601' }); return s };
async function rest(req, pfad, q, b, uid) {
  try {
    if (pfad.startsWith('rpc/')) { const r = await db.rpc(uid, name(pfad.slice(4)), b, undefined, uid ? amr(req.headers.authorization.replace('Bearer ', '')) : {}); await verteilen(); return { body: r } }
    if (req.method !== 'GET') return fehler({ state: '42501', message: 'permission denied' }, uid);
    const spalten = (q.get('select') || '*').split(',').map(s => s === '*' ? s : name(s)).join(','), wo = [];let ordnung = '', ab = 0, max = 1000;
    for (const [k, v] of q) {
      if (k === 'select') continue;
      if (k === 'order') ordnung = ' order by ' + v.split(',').map(x => { const [s, r] = x.split('.'); return name(s) + (r === 'desc' ? ' desc' : '') }).join(',');
      else if (k === 'offset') ab = +v; else if (k === 'limit') max = Math.min(1000, +v);
      else if (/^(gte|lt)\./.test(v)) wo.push(`${name(k)} ${v[0] === 'g' ? '>=' : '<'} ${lit(v.slice(v.indexOf('.') + 1))}`);else if (v.startsWith('eq.')) wo.push(`${name(k)} = ${lit(v.slice(3))}`); else if (v === 'is.null') wo.push(`${name(k)} is null`);
      else throw Object.assign(new Error('nicht nachgebaut: ' + k + '=' + v), { state: '0A000' });
    }
    const sql = `select ${spalten} from public.${name(pfad)}${wo.length ? ' where ' + wo.join(' and ') : ''}`, l = await db.read(uid, `${sql}${ordnung} limit ${max} offset ${ab}`);
    const n = /count=exact/.test(req.headers.prefer || '') ? (await db.read(uid, `select count(*)::int as n from (${sql}) x`))[0].n : '*';
    return { status: n !== '*' && l.length < n ? 206 : 200, body: l, kopf: { 'content-range': `${l.length ? `${ab}-${ab + l.length - 1}` : '*'}/${n}` } };
  } catch (e) { return fehler(e, uid) }
}

/* ---- Realtime (Phoenix, Protokoll 2.0.0) ---- */
const abos = new Set, gesehen = new Set;let zuletzt = 0, kette = Promise.resolve(), stumm = false;
const verteilen = () => kette = kette.then(async () => {
  // Nummern werden vor dem Abschluss vergeben: Bei parallelen Schreibern kann eine kleinere später sichtbar werden
  const l = (await db.rows(`select * from test.strom where nr > ${zuletzt - 500} order by nr`)).filter(x => !gesehen.has(x.nr));
  for (const x of l) { gesehen.add(x.nr); zuletzt = Math.max(zuletzt, x.nr) } for (const n of gesehen) if (n <= zuletzt - 500) gesehen.delete(n);
  if (!stumm) for (const x of l) for (const a of abos) {
    const w = a.filter.map((f, i) => ({ f, i })).filter(({ f }) => f.table === x.tabelle && (f.event === '*' || f.event === x.art) && (!f.filter || (([s, v]) => String(x.neu[s]) === v)(f.filter.split('=eq.'))));
    if (!w.length) continue;
    // Zeilenrechte gelten auch hier, geprüft mit der echten Regel
    const uid = pruefe(a.token), ok = uid && (await db.read(uid, x.tabelle === 'dokumente' ? `select 1 as x from public.dokumente where haushalt_id = ${lit(x.neu.haushalt_id)} and pfad = ${lit(x.neu.pfad)}` : `select 1 as x from public.haushalte where id = ${lit(x.neu.id)}`)).length;
    if (ok) a.sende(null, 'postgres_changes', { ids: w.map(y => y.i + 1), data: { schema: 'public', table: x.tabelle, type: x.art, commit_timestamp: new Date().toISOString(), columns: Object.entries(x.neu).map(([k, v]) => ({ name: k, type: v && typeof v === 'object' || k === 'inhalt' ? 'jsonb' : typeof v === 'number' ? 'int8' : 'text' })), record: x.neu, errors: null } });
  }
}).catch(e => console.error('Realtime:', e.message));
function nachricht(sende, meine, text) {
  const [join, ref, topic, ev, p] = JSON.parse(text), antwort = r => sende([join, ref, topic, 'phx_reply', { status: 'ok', response: r }]);
  if (ev === 'phx_join') {
    const f = p.config.postgres_changes || [], a = { topic, filter: f, token: p.access_token, sende: (r, e, x) => sende([join, r, topic, e, x]) };meine.set(topic, a);
    antwort({ postgres_changes: f.map((x, i) => ({ id: i + 1, ...x })) });
    // Das echte Abo steht erst kurz nach der Antwort
    setTimeout(() => { if (meine.get(topic) !== a) return; abos.add(a); a.sende(null, 'system', { extension: 'postgres_changes', status: 'ok', channel: topic, message: 'Subscribed to PostgreSQL' }) }, 150);
  } else if (ev === 'phx_leave') { abos.delete(meine.get(topic)); meine.delete(topic); antwort({}) } else if (ev === 'access_token') { const a = meine.get(topic); if (a) a.token = p.access_token } else antwort({});
}
const leitungen = new Set;
function websocket(req, s) {
  s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`);
  const meine = new Map, rahmen = (op, d) => { const n = d.length, k = n < 126 ? Buffer.from([128 | op, n]) : n < 65536 ? Buffer.from([128 | op, 126, n >> 8, n & 255]) : (() => { const b = Buffer.alloc(10); b[0] = 128 | op; b[1] = 127; b.writeBigUInt64BE(BigInt(n), 2); return b })(); if (!s.destroyed) s.write(Buffer.concat([k, d])) };
  const weg = () => { for (const a of meine.values()) abos.delete(a); meine.clear(); leitungen.delete(s) };let puffer = Buffer.alloc(0);leitungen.add(s);
  s.on('data', d => {
    puffer = Buffer.concat([puffer, d]);
    for (;;) {
      if (puffer.length < 6) return;let n = puffer[1] & 127, i = 2;if (n === 126) { n = puffer.readUInt16BE(2); i = 4 } else if (n === 127) { n = Number(puffer.readBigUInt64BE(2)); i = 10 }
      if (puffer.length < i + 4 + n) return;const m = puffer.subarray(i, i + 4), t = Buffer.from(puffer.subarray(i + 4, i + 4 + n)), op = puffer[0] & 15;for (let j = 0; j < n; j++) t[j] ^= m[j & 3];puffer = puffer.subarray(i + 4 + n);
      if (op === 8) { rahmen(8, t.subarray(0, 2)); s.end(); return weg() } if (op === 9) rahmen(10, t); if (op === 1) try { nachricht(x => rahmen(1, Buffer.from(JSON.stringify(x))), meine, t.toString()) } catch (e) { console.error('WebSocket:', e.message) }
    }
  });
  s.on('close', weg);s.on('error', weg);
}

/* ---- Nur für Tests ---- */
const test = {
  person: async b => {
    const [da] = await db.rows(`select id from auth.users where email = ${lit(b.email)}`), id = da?.id || crypto.randomUUID();
    if (!da) await db.admin(`${db.ohnePruefung}insert into auth.users (id, email) values (${lit(id)}, ${lit(b.email)})`);
    if (!konten.has(id)) konten.set(id, { passwort: 'Testpasswort 1', meta: b.start ? {} : { eigenes_passwort: true } });return { id };
  },
  registrierung: b => { zuRegistrierung = !b.an; return {} }, betreiber: async b => { await db.admin(`insert into intern.betreiber values (${lit(b.uid)})`); return {} },
  sql: async b => ({ zeilen: await db.rows(b.sql) }), admin: async b => { await db.admin(b.sql); await verteilen(); return {} },
  rpc: async b => { const r = await db.rpc(b.uid, b.f, b.args); await verteilen(); return r },
  profil: async b => { const r = await db.profil(b.uid, b.args); await verteilen(); return r },
  trennen: b => { stumm = !!b.stumm; for (const s of leitungen) s.destroy(); return {} }, stumm: b => { stumm = !!b.stumm; return {} }
};

/* Die App selbst unter /app/, mit den Schutzregeln aus _headers wie bei Cloudflare Pages */
const wurzel = new URL('../../', import.meta.url), regeln = Object.fromEntries([...fs.readFileSync(new URL('_headers', wurzel), 'utf8').matchAll(/^ {2}([\w-]+): (.*)$/gm)].map(x => [x[1], x[2]]));
const ART = { html: 'text/html', js: 'text/javascript', json: 'application/json', woff2: 'font/woff2' };
function seite(pfad, res) {
  const f = pfad.slice(5) || 'index.html';if (!/^[\w/.-]+$/.test(f) || f.includes('..') || !ART[f.split('.').pop()]) { res.writeHead(404);return res.end() }
  try { const d = fs.readFileSync(new URL(f, wurzel));res.writeHead(200, { ...regeln, 'content-type': ART[f.split('.').pop()] + (f.endsWith('woff2') ? '' : ';charset=utf-8') });res.end(d) } catch { res.writeHead(404);res.end() }
}

const server = http.createServer(async (req, res) => {
  if (req.url.startsWith('/app/')) return seite(req.url.split('?')[0], res);
  const url = new URL(req.url, 'http://x'), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': req.headers['access-control-request-headers'] || '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
  let r;try {
    let t = '';for await (const d of req) t += d;const b = t ? JSON.parse(t) : {}, [, a, , ...p] = url.pathname.split('/'), pfad = p.join('/');
    if (url.pathname === '/bereit') r = { body: {} };
    else if (a === 'test') r = { body: await test[url.pathname.slice(6)](b) };
    else if (req.headers.apikey !== KEY) r = { status: 401, body: { message: 'Invalid API key' } };
    else { const t = (req.headers.authorization || '').replace('Bearer ', ''), uid = pruefe(t); r = a === 'auth' ? await auth(pfad, url.searchParams, b, uid) : t && t !== KEY && !uid ? { status: 401, body: { code: 'PGRST303', message: 'JWT expired' } } : await rest(req, pfad, url.searchParams, b, uid) }
  } catch (e) { console.error(e); r = { status: 500, body: { message: e.message } } }
  res.writeHead(r.status || 200, { ...cors, 'content-type': 'application/json', ...r.kopf });res.end(r.status === 204 ? '' : JSON.stringify(r.body));
});
server.on('upgrade', websocket);
server.listen(PORT, '127.0.0.1', () => console.log('Dienst bereit auf ' + PORT));
