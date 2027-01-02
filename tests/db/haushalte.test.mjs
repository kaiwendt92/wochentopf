import test, { before, after } from 'node:test';import assert from 'node:assert/strict';import { randomUUID } from 'node:crypto';
import { mitPasswort, ohnePruefung, admin, rows, read, write, rpc, lit, setup, teardown, person, profil, anlegen, einladen, beitreten, haushalt, speichern, version } from './db.mjs';
import { app } from '../helper.mjs';
before(() => setup().catch(e => { console.error(e.full);throw e }));after(teardown);
const fehler = (p, code) => assert.rejects(p, e => { assert.equal(e.message, code, e.full);return true });
const verboten = p => assert.rejects(p, e => { assert.equal(e.state, '42501', e.full);return true });
const plan = (o = {}) => ({ id: 'p1', at: 1, s: { budget: 50, portions: 2, markets: ['lidl'], goals: ['protein'] }, have: [], slots: [{ d: '2026-12-28', id: 'x', lock: true }], ...o });
const TABELLEN = ['profile', 'haushalte', 'mitglieder', 'einladungen', 'dokumente', 'kinder', 'kontoeinladungen'];

/* ---- Rechte allgemein ---- */
test('RLS ist auf allen Tabellen aktiv', async () => {
  const t = await rows(`select n.nspname || '.' || c.relname as t, c.relrowsecurity as an from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public', 'intern') and c.relkind in ('r', 'p')`);
  assert.equal(t.length, 12);assert.deepEqual(t.filter(x => !x.an), []);
  assert.deepEqual(await rows(`select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public', 'intern') and c.relkind in ('v', 'm', 'f')`), []);
});

test('Tabellenrechte: angemeldet nur Lesen, anonym nichts', async () => {
  const p = await rows(`select r.r || ' ' || n.nspname || '.' || c.relname || ' ' || p.p as x from pg_class c join pg_namespace n on n.oid = c.relnamespace,
    unnest(array['anon', 'authenticated']) r(r), unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p(p)
    where n.nspname in ('public', 'intern') and c.relkind = 'r' and has_table_privilege(r.r, c.oid, p.p) order by 1`);
  assert.deepEqual(p.map(x => x.x), ['dokumente', 'haushalte', 'kinder', 'mitglieder', 'profile'].map(t => `authenticated public.${t} SELECT`));
  const s = await rows(`select r.r, a.attname as s, p.p from pg_attribute a, unnest(array['anon', 'authenticated']) r(r), unnest(array['SELECT', 'INSERT', 'UPDATE']) p(p)
    where a.attrelid = 'public.einladungen'::regclass and a.attnum > 0 and has_column_privilege(r.r, a.attrelid, a.attnum, p.p)`);
  assert.deepEqual(s.map(x => `${x.r} ${x.s} ${x.p}`).sort(), ['eingeloest_am', 'erstellt_am', 'gueltig_bis', 'haushalt_id', 'id', 'konto_am', 'widerrufen_am'].map(x => `authenticated ${x} SELECT`));
});

test('Funktionsrechte: genau die vorgesehenen, alle mit festem search_path', async () => {
  const f = await rows(`select n.nspname as s, p.proname as f, prosecdef as d, proconfig as c, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as auth
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'intern')`);
  assert.deepEqual(f.filter(x => x.anon), []);
  assert.deepEqual(f.filter(x => x.auth).map(x => x.s + '.' + x.f).sort(), ['intern.mein_haushalt', 'intern.mein_verwalteter_haushalt', ...['dokument_speichern', 'einladung_ansehen', 'einladung_erstellen', 'einladung_widerrufen', 'haushalt_anlegen', 'haushalt_beitreten', 'haushalt_regeln', 'haushalt_verlassen', 'ist_betreiber', 'kind_loeschen', 'kind_speichern', 'konto_einladung_erstellen', 'konto_einladung_widerrufen', 'konto_loeschen', 'mitglied_entfernen', 'profil_loeschen', 'profil_speichern', 'rezept_ausblenden', 'rezept_holen', 'rezept_stand', 'rezept_veroeffentlichen', 'rezept_zurueckziehen', 'rezepte_stoebern'].map(x => 'public.' + x)]);
  assert.deepEqual(f.filter(x => !x.c?.includes('search_path=pg_catalog, pg_temp')), []);
  assert.deepEqual(f.filter(x => x.s === 'public' && !x.d), []);
});

test('anonym: weder lesen noch schreiben noch Funktionen', async () => {
  const { h } = await haushalt();
  for (const t of TABELLEN) { await verboten(read(null, `select 1 from public.${t}`));await verboten(write(null, `delete from public.${t}`)) }
  await verboten(rpc(null, 'haushalt_regeln', { p_haushalt: h }));
  await verboten(rpc(null, 'haushalt_beitreten', { p_code: 'x', p_anzeigename: 'x', p_einwilligung: true }));
  await verboten(speichern(null, h, 'items/chk-a', { k: 'chk' }));
});

test('Hilfsfunktionen in intern sind von außen nicht aufrufbar', async () => {
  const { a } = await haushalt();
  await verboten(read(a, 'select intern.mein_haushalt()'));await verboten(read(a, 'select * from intern.beitrittsversuche'));
});

test('direktes Schreiben an den Funktionen vorbei ist zu', async () => {
  const { a, b, h } = await haushalt();await speichern(a, h, 'app/plan', plan(), 0);
  await verboten(write(a, `insert into public.dokumente (haushalt_id, pfad, inhalt) values (${lit(h)}, 'items/x', '{}')`));
  await verboten(write(a, `update public.dokumente set version = 99`));
  await verboten(write(a, `delete from public.dokumente`));
  await verboten(write(b, `update public.mitglieder set rolle = 'verwaltung'`));
  await verboten(write(b, `insert into public.mitglieder (user_id, haushalt_id, anzeigename) values (${lit(await person())}, ${lit(h)}, 'x')`));
  await verboten(write(a, `update public.profile set einwilligung_am = '2000-01-01'`));
  await verboten(write(a, `update public.haushalte set regeln_version = 1`));
  await verboten(write(a, `update public.einladungen set gueltig_bis = 'infinity'`));
});

/* ---- Profil ---- */
test('Profil: nur die Person selbst liest es', async () => {
  const { a, b } = await haushalt({ p_allergien: ['nuss'] }, { p_allergien: ['milch'], p_ziele: { kcal: 2000 } });
  const pa = await read(a, 'select * from public.profile');
  assert.equal(pa.length, 1);assert.equal(pa[0].user_id, a);assert.deepEqual(pa[0].allergien, ['nuss']);
  assert.deepEqual(await read(a, `select 1 from public.profile where user_id = ${lit(b)}`), []);
  assert.deepEqual((await read(b, 'select ziele from public.profile'))[0].ziele, { kcal: 2000 });
});

test('Profil: Einwilligung und Antwort auf Allergien sind Pflicht, „keine“ ist erlaubt', async () => {
  const x = await person(null);
  await fehler(profil(x, { p_einwilligung: false }), 'einwilligung_fehlt');await fehler(profil(x, { p_einwilligung: null }), 'einwilligung_fehlt');
  await fehler(profil(x, { p_allergien: null }), 'angaben_fehlen');
  await fehler(profil(x, { p_ernaehrungsform: 'keto' }), 'angaben_ungueltig');await fehler(profil(x, { p_allergien: ['<b>'] }), 'angaben_ungueltig');
  await fehler(profil(x, { p_ziele: { x: 'x'.repeat(1024) } }), 'angaben_ungueltig');
  assert.deepEqual(await read(x, 'select 1 from public.profile'), []);
  await profil(x);assert.ok((await read(x, 'select einwilligung_am as e from public.profile'))[0].e);
});

test('Profil: ein Gerät mit altem Stand löscht keine Allergie', async () => {
  const x = await person(null), neu = await profil(x, { p_allergien: ['nuss'], p_version: 0 });assert.equal(neu.status, 'gespeichert');
  assert.deepEqual(await read(x, 'select version from public.profile'), [{ version: neu.version }]);
  const zwei = await profil(x, { p_allergien: ['nuss', 'milch'], p_version: neu.version });assert.ok(zwei.version > neu.version);
  const ist = { status: 'konflikt', version: zwei.version, profil: { allergien: ['milch', 'nuss'], abneigungen: [], ernaehrungsform: 'alles', kein_schwein: false, ziele: null } };
  for (const v of [neu.version, 0, zwei.version + 1]) assert.deepEqual(await profil(x, { p_version: v }), ist);
  assert.deepEqual((await read(x, 'select allergien from public.profile'))[0].allergien, ['milch', 'nuss']);
  assert.deepEqual(await profil(x, { p_allergien: ['milch', 'nuss'], p_version: neu.version }), { status: 'gespeichert', version: zwei.version }, 'Wiederholung ist kein Konflikt');
  await fehler(profil(x, { p_version: null }), 'version_fehlt');
  await rpc(x, 'profil_loeschen');assert.deepEqual(await profil(x, { p_version: zwei.version }), { status: 'konflikt', version: 0, profil: null });
});

test('Profil: gleichzeitig gespeichert gewinnt genau eines', async () => {
  const x = await person(null), alle = v => Promise.all(['ei', 'soja', 'senf'].map(a => rpc(x, 'profil_speichern', { p_allergien: [a], p_abneigungen: [], p_ernaehrungsform: 'alles', p_kein_schwein: !!v, p_ziele: null, p_einwilligung: true, p_version: v }, 'select pg_sleep(.2) \\g /dev/null')));
  const eins = await alle(0);assert.equal(eins.filter(r => r.status === 'gespeichert').length, 1);
  const zwei = await alle(eins[0].version);assert.equal(zwei.filter(r => r.status === 'gespeichert').length, 1);assert.equal(zwei.filter(r => r.status === 'konflikt').length, 2);
});

test('Profil nimmt alle Kennungen aus data.js an', async () => {
  const x = await person({ p_allergien: Object.keys(app.ALLERG), p_abneigungen: Object.keys(app.ING) });
  assert.equal((await read(x, 'select cardinality(allergien) as n from public.profile'))[0].n, Object.keys(app.ALLERG).length);
});

test('Profil löschen geht nur außerhalb eines Haushalts', async () => {
  const { a, h } = await haushalt({});await fehler(rpc(a, 'profil_loeschen'), 'bereits_im_haushalt');
  await rpc(a, 'haushalt_verlassen', { p_haushalt: h, p_loeschen_bestaetigt: true });await rpc(a, 'profil_loeschen');
  assert.deepEqual(await rows(`select 1 from public.profile where user_id = ${lit(a)}`), []);
});

/* ---- Haushalt, Einladung, Beitritt ---- */
test('Mitglieder sehen den eigenen Haushalt, Fremde nichts davon', async () => {
  const { a, b, h } = await haushalt(), f = await haushalt(), ohne = await person();
  await speichern(a, h, 'app/plan', plan(), 0);await einladen(a, h);
  for (const u of [a, b]) {
    assert.deepEqual((await read(u, 'select id from public.haushalte')).map(x => x.id), [h]);
    assert.deepEqual((await read(u, 'select user_id from public.mitglieder')).map(x => x.user_id).sort(), [a, b].sort());
    assert.equal((await read(u, 'select 1 from public.dokumente')).length, 1);
  }
  for (const u of [f.a, f.b, ohne]) {
    for (const t of ['mitglieder', 'einladungen', 'dokumente']) assert.deepEqual(await read(u, `select haushalt_id from public.${t} where haushalt_id = ${lit(h)}`), []);
    assert.deepEqual(await read(u, `select id from public.haushalte where id = ${lit(h)}`), []);
    await fehler(speichern(u, h, 'items/chk-a', { k: 'chk' }), 'nicht_mitglied');
    await fehler(speichern(u, h, 'app/plan', plan(), 1), 'nicht_mitglied');
    await fehler(rpc(u, 'haushalt_regeln', { p_haushalt: h }), 'nicht_mitglied');
    await fehler(einladen(u, h), 'nicht_mitglied');
    await fehler(rpc(u, 'mitglied_entfernen', { p_haushalt: h, p_user: b }), 'nicht_mitglied');
    await fehler(rpc(u, 'haushalt_verlassen', { p_haushalt: h }), 'nicht_mitglied');
  }
  await fehler(speichern(a, null, 'items/chk-a', { k: 'chk' }), 'nicht_mitglied');
});

test('ohne Profil weder anlegen noch beitreten', async () => {
  const { a, h } = await haushalt({}), x = await person(null), { code } = await einladen(a, h);
  await fehler(anlegen(x), 'profil_fehlt');await fehler(beitreten(x, code), 'profil_fehlt');
  await profil(x);await fehler(beitreten(x, code, { p_einwilligung: false }), 'einwilligung_fehlt');await fehler(beitreten(x, code, { p_anzeigename: '  ' }), 'name_ungueltig');
  assert.equal((await beitreten(x, code)).status, 'beigetreten');
});

test('Code: nur als Hash gespeichert, 7 Tage gültig, verzeiht Schreibweise', async () => {
  const { a, h } = await haushalt({}), e = await einladen(a, h);
  assert.match(e.code, /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){2}$/);
  const [r] = await rows(`select *, extract(epoch from gueltig_bis - erstellt_am) / 86400 as tage from public.einladungen where id = ${lit(e.id)}`);
  assert.equal(Number(r.tage), 7);assert.ok(!JSON.stringify(r).includes(e.code) && !JSON.stringify(r).includes(e.code.replaceAll('-', '')));
  await verboten(read(a, 'select code_hash from public.einladungen'));
  assert.equal((await beitreten(await person(), ' ' + e.code.toLowerCase().replaceAll('-', ' ').replaceAll('0', 'o').replaceAll('1', 'l'))).haushalt_id, h);
});

test('Codes wiederholen sich nicht und nutzen das ganze Alphabet', async () => {
  const c = (await rows('select intern.neuer_code() as c from generate_series(1, 2000)')).map(x => x.c);
  assert.equal(new Set(c).size, 2000);for (let i = 0; i < 12; i++) assert.equal(new Set(c.map(x => x[i])).size, 32, 'Stelle ' + i);
});

test('verbrauchter, abgelaufener, widerrufener und falscher Code sehen gleich aus', async () => {
  const { a, h } = await haushalt({}), x = await person(), nein = async c => assert.deepEqual(await beitreten(x, c), { status: 'code_ungueltig' });
  const e1 = await einladen(a, h);await beitreten(await person(), e1.code);await nein(e1.code);
  const e2 = await einladen(a, h);await admin(`update public.einladungen set gueltig_bis = now() - interval '1 second' where id = ${lit(e2.id)}`);await nein(e2.code);
  const e3 = await einladen(a, h);await rpc(a, 'einladung_widerrufen', { p_haushalt: h, p_id: e3.id });await nein(e3.code);
  await nein('AAAA-AAAA-AAAA');await nein(null);
  assert.deepEqual(await read(x, 'select 1 from public.haushalte'), []);
});

test('nach fünf Fehlversuchen ist eine Stunde Pause, auch für den richtigen Code', async () => {
  const { a, h } = await haushalt({}), x = await person(), { code } = await einladen(a, h);
  for (let i = 0; i < 5; i++) assert.equal((await beitreten(x, 'FALSCH' + i)).status, 'code_ungueltig');
  assert.equal((await beitreten(x, code)).status, 'zu_viele_versuche');
  assert.equal((await beitreten(await person(), (await einladen(a, h)).code)).status, 'beigetreten', 'andere sind nicht betroffen');
  await admin(`update intern.beitrittsversuche set beginn = now() - interval '61 minutes' where user_id = ${lit(x)}`);
  assert.equal((await beitreten(x, code)).status, 'beigetreten');
});

test('gleichzeitig eingelöst: ein Code lässt nur eine Person herein', async () => {
  const { a, h } = await haushalt({}), { code } = await einladen(a, h), l = await Promise.all([1, 2, 3, 4].map(() => person()));
  const r = await Promise.all(l.map(x => rpc(x, 'haushalt_beitreten', { p_code: code, p_anzeigename: 'G', p_einwilligung: true }, 'select pg_sleep(.2) \\g /dev/null')));
  assert.equal(r.filter(x => x.status === 'beigetreten').length, 1);assert.equal((await read(a, 'select 1 from public.mitglieder')).length, 2);
});

test('ein Haushalt je Person', async () => {
  const eins = await haushalt(), zwei = await haushalt({}), { code } = await einladen(zwei.a, zwei.h);
  await fehler(anlegen(eins.a), 'bereits_im_haushalt');await fehler(beitreten(eins.b, code), 'bereits_im_haushalt');
  const x = await person(), r = await Promise.allSettled([anlegen(x), anlegen(x), anlegen(x)]);
  assert.equal(r.filter(y => y.status === 'fulfilled').length, 1);
  assert.equal((await rows(`select 1 from public.mitglieder where user_id = ${lit(x)}`)).length, 1);
});

test('nur die Verwaltung lädt ein, widerruft und entfernt', async () => {
  const { a, b, c, h } = await haushalt({}, {}, {}), e = await einladen(a, h);
  await fehler(einladen(b, h), 'nur_verwaltung');await fehler(rpc(b, 'einladung_widerrufen', { p_haushalt: h, p_id: e.id }), 'nur_verwaltung');
  for (const u of [a, c]) await fehler(rpc(b, 'mitglied_entfernen', { p_haushalt: h, p_user: u }), 'nur_verwaltung');
  assert.deepEqual(await read(b, 'select id from public.einladungen'), []);assert.equal((await read(a, `select id from public.einladungen where id = ${lit(e.id)}`)).length, 1);
  const f = await haushalt();await fehler(rpc(a, 'mitglied_entfernen', { p_haushalt: h, p_user: f.b }), 'mitglied_unbekannt');
  await fehler(rpc(f.a, 'einladung_widerrufen', { p_haushalt: f.h, p_id: e.id }), 'einladung_unbekannt');
  await fehler(rpc(a, 'mitglied_entfernen', { p_haushalt: h, p_user: a }), 'eigene_mitgliedschaft');
});

test('Grenzen: offene Einladungen und Größe des Haushalts', async () => {
  const { a, h } = await haushalt({});for (let i = 0; i < 9; i++) await beitreten(await person(), (await einladen(a, h)).code);
  const { code } = await einladen(a, h);await fehler(beitreten(await person(), code), 'haushalt_voll');
  for (let i = 0; i < 4; i++) await einladen(a, h);await fehler(einladen(a, h), 'zu_viele_einladungen');
});

test('höchstens 20 Einladungen je Stunde, auch wenn sie widerrufen werden', async () => {
  const { a, h } = await haushalt({});for (let i = 0; i < 20; i++) await rpc(a, 'einladung_widerrufen', { p_haushalt: h, p_id: (await einladen(a, h)).id });
  await fehler(einladen(a, h), 'zu_viele_einladungen');await admin(`update public.einladungen set erstellt_am = now() - interval '61 minutes' where haushalt_id = ${lit(h)}`);await einladen(a, h);
});

test('nach Entfernen und nach Verlassen ist der Zugriff sofort weg, offene Codes auch', async () => {
  const { a, b, c, h } = await haushalt({}, {}, {});await speichern(b, h, 'items/chk-a', { k: 'chk', id: 'a', v: 'p1' });
  const offen = await einladen(a, h);
  await rpc(a, 'mitglied_entfernen', { p_haushalt: h, p_user: b });assert.equal((await beitreten(b, offen.code)).status, 'code_ungueltig');
  assert.deepEqual(await rpc(c, 'haushalt_verlassen', { p_haushalt: h }), { status: 'verlassen', haushalt_geloescht: false });
  for (const u of [b, c]) {
    for (const t of ['haushalte', 'mitglieder', 'einladungen', 'dokumente']) assert.deepEqual(await read(u, `select 1 as x from public.${t}`), []);
    await fehler(speichern(u, h, 'items/chk-a', { k: 'chk' }), 'nicht_mitglied');await fehler(rpc(u, 'haushalt_regeln', { p_haushalt: h }), 'nicht_mitglied');
    assert.equal((await read(u, 'select 1 from public.profile')).length, 1, 'das eigene Profil bleibt');
  }
  assert.equal((await read(a, 'select 1 from public.dokumente')).length, 1);
});

test('nach einem Wechsel landet nichts im neuen Haushalt, was für den alten gedacht war', async () => {
  const { a, b, h } = await haushalt(), neu = await haushalt({});
  await rpc(a, 'mitglied_entfernen', { p_haushalt: h, p_user: b });await beitreten(b, (await einladen(neu.a, neu.h)).code);
  await fehler(speichern(b, h, 'items/chk-a', { k: 'chk' }), 'nicht_mitglied');assert.deepEqual(await read(b, 'select 1 from public.dokumente'), []);
});

test('geht die Verwaltung, übernimmt das dienstälteste Mitglied', async () => {
  const { a, b, c, h } = await haushalt({}, {}, {});await rpc(a, 'haushalt_verlassen', { p_haushalt: h });
  assert.deepEqual(await read(c, 'select user_id from public.mitglieder where rolle = \'verwaltung\''), [{ user_id: b }]);await einladen(b, h);
});

test('letztes Mitglied: nur mit Bestätigung, dann ist alles gelöscht', async () => {
  const { a, h } = await haushalt({});await speichern(a, h, 'app/plan', plan(), 0);await einladen(a, h);
  await fehler(rpc(a, 'haushalt_verlassen', { p_haushalt: h }), 'letztes_mitglied');assert.equal((await read(a, 'select 1 from public.dokumente')).length, 1);
  assert.equal((await rpc(a, 'haushalt_verlassen', { p_haushalt: h, p_loeschen_bestaetigt: true })).haushalt_geloescht, true);
  for (const t of ['mitglieder', 'einladungen', 'dokumente']) assert.deepEqual(await rows(`select 1 from public.${t} where haushalt_id = ${lit(h)}`), []);
  assert.equal(await version(h), undefined);await anlegen(a);
});

test('gehen die letzten beiden gleichzeitig, bleibt kein verwaister Haushalt', async () => {
  const { a, b, h } = await haushalt(), eins = rpc(a, 'haushalt_verlassen', { p_haushalt: h }, 'select pg_sleep(.5) \\g /dev/null');
  await new Promise(r => setTimeout(r, 200));await fehler(rpc(b, 'haushalt_verlassen', { p_haushalt: h }), 'letztes_mitglied');await eins;
  await rpc(b, 'haushalt_verlassen', { p_haushalt: h, p_loeschen_bestaetigt: true });assert.equal(await version(h), undefined);
});

test('Konto im Dashboard gelöscht: Nachfolge bzw. Aufräumen greifen auch dann', async () => {
  const { a, b, h } = await haushalt({ p_allergien: ['nuss'] }, {}), weg = u => admin(`set role supabase_auth_admin; delete from auth.users where id = ${lit(u)}`);
  await speichern(a, h, 'items/chk-a', { k: 'chk' });const v = await version(h);await weg(a);
  assert.deepEqual(await read(b, 'select user_id, rolle from public.mitglieder'), [{ user_id: b, rolle: 'verwaltung' }]);
  assert.ok(await version(h) > v);assert.deepEqual((await rpc(b, 'haushalt_regeln', { p_haushalt: h })).allergies, []);
  await weg(b);assert.equal(await version(h), undefined);
});

/* ---- Gemeinsame Regeln ---- */
test('Regeln: Vereinigung aller Mitglieder, ohne Namen, Kennungen und Ziele', async () => {
  const { a, b, c, h } = await haushalt({ p_allergien: ['nuss', 'milch'], p_ernaehrungsform: 'fisch' }, { p_allergien: ['nuss', 'ei'], p_abneigungen: ['lauch'], p_ernaehrungsform: 'veggie', p_ziele: { kcal: 1999 } }, { p_kein_schwein: true });
  const r = await rpc(c, 'haushalt_regeln', { p_haushalt: h });
  assert.deepEqual(r, { version: await version(h), allergies: ['ei', 'milch', 'nuss'], dislikes: ['lauch'], diet: 'veggie', noPork: true, mengen: { n: 0, tag: 0 } });
  const s = JSON.stringify(r);for (const x of [a, b, c, 'Gast', 'Test', '1999']) assert.ok(!s.includes(x));
  await rpc(b, 'haushalt_verlassen', { p_haushalt: h });
  assert.deepEqual((({ version, ...x }) => x)(await rpc(a, 'haushalt_regeln', { p_haushalt: h })), { allergies: ['milch', 'nuss'], dislikes: [], diet: 'fisch', noPork: true, mengen: { n: 0, tag: 0 } });
});

test('Regeln ohne jede Angabe sind leer, nicht null', async () => {
  const { a, h } = await haushalt({});assert.deepEqual((({ version, ...x }) => x)(await rpc(a, 'haushalt_regeln', { p_haushalt: h })), { allergies: [], dislikes: [], diet: 'alles', noPork: false, mengen: { n: 0, tag: 0 } });
});

test('Änderung im privaten Profil erhöht nur den Zähler des Haushalts', async () => {
  const { a, b, h } = await haushalt(), fremd = await haushalt({}), v0 = await version(h), f0 = await version(fremd.h);
  await profil(b, { p_allergien: ['soja'] });const v1 = await version(h);assert.equal(v1, v0 + 1);
  for (const o of [{ p_abneigungen: ['lauch'] }, { p_ernaehrungsform: 'vegan' }, { p_kein_schwein: true }]) { const v = await version(h);await profil(b, o);assert.ok(await version(h) > v) }
  const v2 = await version(h);await profil(b, { p_kein_schwein: true, p_ziele: { kcal: 1800 } });assert.equal(await version(h), v2, 'Ziele verraten nichts');
  assert.equal(await version(fremd.h), f0);
  assert.deepEqual(Object.keys((await read(a, 'select * from public.haushalte'))[0]).sort(), ['erstellt_am', 'id', 'name', 'regeln_version']);
});

test('Mengen nach Zielen: nur mit eigenem Schalter, nur als Summe, unbrauchbare Werte zählen nicht', async () => {
  const { a, b, c, h } = await haushalt({}, {}, {}), z = (kcal, o = {}) => ({ p_ziele: { on: true, kcal, teilen: true, ...o } }), m = async () => (await rpc(c, 'haushalt_regeln', { p_haushalt: h })).mengen;
  await profil(a, z(1850, { teilen: false }));assert.deepEqual(await m(), { n: 0, tag: 0 });
  let v = await version(h);await profil(a, z(1850));assert.equal(await version(h), v + 1);assert.deepEqual(await m(), { n: 1, tag: 1850 });
  await profil(b, z(1400));assert.deepEqual(await m(), { n: 2, tag: 3250 });v = await version(h);await profil(b, z(1400, { p: 90 }));assert.equal(await version(h), v, 'Makros verraten nichts');
  for (const o of [z(900), z('1400'), z(99999), z(1400, { on: false }), z(1400, { teilen: 'true' }), { p_ziele: null }]) { await profil(b, o);assert.deepEqual(await m(), { n: 1, tag: 1850 }) }
  await rpc(a, 'haushalt_verlassen', { p_haushalt: h });assert.deepEqual(await m(), { n: 0, tag: 0 });
});

test('Profiländerung während des Beitritts geht dem Zähler nicht verloren', async () => {
  const { a, h } = await haushalt({}), x = await person(), { code } = await einladen(a, h), v = await version(h);
  const j = rpc(x, 'haushalt_beitreten', { p_code: code, p_anzeigename: 'G', p_einwilligung: true }, 'select pg_sleep(.6) \\g /dev/null');
  await new Promise(r => setTimeout(r, 250));await profil(x, { p_allergien: ['sesam'] });await j;
  assert.equal(await version(h), v + 2);assert.deepEqual((await rpc(a, 'haushalt_regeln', { p_haushalt: h })).allergies, ['sesam']);
});

/* ---- Dokumente ---- */
test('Dokumente: alle Pfade der App, letzte Änderung gilt, Löschen hinterlässt eine Markierung', async () => {
  const { a, b, h } = await haushalt();
  for (const [p, x] of [['app/settings', { budget: 50, goals: ['protein'], markets: ['lidl'] }], ['items/mp-aldisued.zwiebel', { k: 'mp', id: 'aldisued.zwiebel', v: 1.99 }], ['items/own-mabc12', { k: 'own', id: 'mabc12', v: { n: 'Müll\nbeutel "groß" \\', on: false } }], ['plans/mabc12xyz', plan()]]) {
    assert.deepEqual(await speichern(a, h, p, x), { status: 'gespeichert', version: 1 });
    assert.deepEqual((await read(b, `select inhalt from public.dokumente where pfad = ${lit(p)}`))[0].inhalt, x);
  }
  const p = 'items/chk-zwiebel';await speichern(a, h, p, { k: 'chk', id: 'zwiebel', v: 'p1' });assert.equal((await speichern(b, h, p, { k: 'chk', id: 'zwiebel', v: 'p2' })).version, 2);
  assert.equal((await speichern(a, h, p, null)).version, 3);
  const [d] = await read(b, `select inhalt, version, geaendert_von from public.dokumente where pfad = ${lit(p)}`);assert.deepEqual(d, { inhalt: null, version: 3, geaendert_von: a });
  assert.equal((await speichern(b, h, p, { k: 'chk', id: 'zwiebel', v: 'p3' })).version, 4);
  assert.deepEqual(await speichern(b, h, 'items/gibtsnicht', null), { status: 'gespeichert', version: 0 });
});

test('alle Kennungen aus data.js ergeben gültige Pfade', async () => {
  const p = [...Object.keys(app.ING).flatMap(i => ['chk-' + i, 'price-' + i, ...Object.keys(app.MARKETS).map(m => `mp-${m}.${i}`)]), ...app.REC.map(r => 'fav-' + r.i)];
  assert.deepEqual(await rows(`select x from unnest(${lit(p)}) x where not intern.pfad_ok('items/' || x)`), []);
  assert.ok(p.length < 3000 * .75, `${p.length} mögliche Einzelwerte kommen der Grenze von 3000 zu nahe`);
});

test('Plan: Konflikt wird gemeldet, nichts still überschrieben', async () => {
  const { a, b, h } = await haushalt(), P = 'app/plan', eins = plan(), zwei = plan({ id: 'p2' }), drei = plan({ id: 'p3' });
  await fehler(speichern(a, h, P, eins), 'version_fehlt');
  assert.deepEqual(await speichern(a, h, P, eins, 7), { status: 'konflikt', version: 0, inhalt: null });
  assert.equal((await speichern(a, h, P, eins, 0)).version, 1);
  assert.deepEqual(await speichern(b, h, P, zwei, 0), { status: 'konflikt', version: 1, inhalt: eins });
  assert.equal((await speichern(b, h, P, zwei, 1)).version, 2);
  assert.deepEqual(await speichern(a, h, P, drei, 1), { status: 'konflikt', version: 2, inhalt: zwei });
  assert.deepEqual((await read(a, `select inhalt from public.dokumente where pfad = '${P}'`))[0].inhalt, zwei);
  assert.deepEqual(await speichern(b, h, P, zwei, 1), { status: 'gespeichert', version: 2 }, 'Wiederholung nach verlorener Antwort');
  await fehler(speichern(a, h, P, null, 2), 'inhalt_ungueltig');
});

test('Plan: gleichzeitig gespeichert gewinnt genau einer, beim ersten Anlegen wie beim Ändern', async () => {
  const { a, b, c, h } = await haushalt({}, {}, {});
  for (const v of [0, 1]) {
    const r = await Promise.all([a, b, c].map((u, i) => speichern(u, h, 'app/plan', plan({ id: `v${v}-${i}` }), v, 'select pg_sleep(.2) \\g /dev/null')));
    const ok = r.findIndex(x => x.status === 'gespeichert');assert.equal(r.filter(x => x.status === 'gespeichert').length, 1);
    for (const x of r.filter(x => x.status !== 'gespeichert')) { assert.equal(x.status, 'konflikt');assert.equal(x.inhalt.id, `v${v}-${ok}`);assert.equal(x.version, v + 1) }
  }
});

test('Schreiben und Entfernen gleichzeitig: kein Deadlock, danach ist Schluss', async () => {
  const { a, b, h } = await haushalt(), s = speichern(b, h, 'items/chk-a', { k: 'chk' }, null, 'select pg_sleep(.5) \\g /dev/null');
  await new Promise(r => setTimeout(r, 200));await rpc(a, 'mitglied_entfernen', { p_haushalt: h, p_user: b });assert.equal((await s).status, 'gespeichert');
  await fehler(speichern(b, h, 'items/chk-b', { k: 'chk' }), 'nicht_mitglied');
});

test('Entfernen läuft, Schreiben kommt dazwischen: Schreiben wartet und wird abgelehnt', async () => {
  const { a, b, h } = await haushalt(), weg = rpc(a, 'mitglied_entfernen', { p_haushalt: h, p_user: b }, 'select pg_sleep(.8) \\g /dev/null');
  await new Promise(r => setTimeout(r, 300));await fehler(speichern(b, h, 'items/chk-a', { k: 'chk' }), 'nicht_mitglied');await weg;
  assert.deepEqual(await read(a, 'select 1 from public.dokumente'), []);
});

test('Schreiben läuft, Entfernen kommt dazwischen: danach wird nichts mehr geschrieben', async () => {
  const { a, b, h } = await haushalt();let fertig = false;
  const s = speichern(b, h, 'items/chk-a', { k: 'chk' }, null, 'select pg_sleep(.8) \\g /dev/null').then(() => fertig = true);
  await new Promise(r => setTimeout(r, 300));await rpc(a, 'mitglied_entfernen', { p_haushalt: h, p_user: b }, `select 1 / (select count(*) from public.dokumente) \\g /dev/null`);
  await s;assert.ok(fertig);
});

test('private Felder werden in jeder Tiefe und in jedem Dokument abgelehnt', async () => {
  const { a, h } = await haushalt({}), wert = { allergies: ['nuss'], dislikes: [], diet: 'alles', noPork: false, prof: null };
  for (const [k, v] of Object.entries(wert)) {
    await fehler(speichern(a, h, 'app/settings', { budget: 50, [k]: v }), 'private_felder');
    await fehler(speichern(a, h, 'app/plan', plan({ s: { budget: 50, [k]: v } }), 0), 'private_felder');
    await fehler(speichern(a, h, 'plans/p1', plan({ slots: [[{ tief: [{ [k]: v }] }]] })), 'private_felder');
    await fehler(speichern(a, h, 'items/own-x', { k: 'own', v: { [k]: v } }), 'private_felder');
  }
  for (const k of ['Allergies', 'NOPORK', 'allergien', 'ernaehrungsform', 'ziele', 'kcal']) await fehler(speichern(a, h, 'app/settings', { x: { [k]: 1 } }), 'private_felder');
  await assert.rejects(admin(`insert into public.dokumente (haushalt_id, pfad, inhalt) values (${lit(h)}, 'app/settings', '{"s":[{"diet":"vegan"}]}')`), e => e.state === '23514', 'zweite Sicherung in der Tabelle');
  assert.deepEqual(await rows(`select 1 from public.dokumente where haushalt_id = ${lit(h)}`), []);
  await speichern(a, h, 'items/own-diet', { k: 'own', id: 'diet', v: { n: 'allergies' } });
});

test('ungültige Pfade, Formen und Größen', async () => {
  const { a, h } = await haushalt({});
  for (const p of ['app/other', 'app/plan/x', 'items/', 'items/a/b', 'items/ä', 'items/a\nb', 'plans/' + 'x'.repeat(41), '../x', '', null]) await fehler(speichern(a, h, p, { x: 1 }), 'pfad_ungueltig');
  for (const x of ['[1]', '"x"', '1']) await fehler(write(a, `select public.dokument_speichern(${lit(h)}, 'items/a', '${x}')`), 'inhalt_ungueltig');
  await fehler(speichern(a, h, 'items/a', { v: 'x'.repeat(4096) }), 'zu_gross');await speichern(a, h, 'items/a', { v: 'x'.repeat(4000) });
  await fehler(speichern(a, h, 'app/plan', { v: 'x'.repeat(32768) }, 0), 'zu_gross');await speichern(a, h, 'app/plan', { v: 'x'.repeat(32000) }, 0);
});

test('riesig ausgeschriebene Zahlen und tiefe Verschachtelung werden billig abgelehnt', async () => {
  const { a, h } = await haushalt({}), ruf = (pfad, json) => write(a, `set local statement_timeout = '2s';select public.dokument_speichern(${lit(h)}, '${pfad}', '${json}', 0)`);
  const ziel = json => write(a, `set local statement_timeout = '2s';select public.profil_speichern('{}', '{}', 'alles', false, '${json}', true, 0)`);
  for (const z of ['1e131071', '-1e131071', '1e16', '1e-16383', '0e-16383', '[[1e100000]]']) {
    await fehler(ruf('items/a', `{"v":${z}}`), 'inhalt_ungueltig');await fehler(ruf('app/plan', `{"s":[{"x":${z}}]}`), 'inhalt_ungueltig');await fehler(ziel(`{"p":${z}}`), 'angaben_ungueltig');
  }
  await fehler(ruf('app/plan', `{"v":[${Array(2000).fill('1e131071')}]}`), 'inhalt_ungueltig');await fehler(ruf('app/plan', `{"v":[${Array(20000).fill('1e131071')}]}`), 'zu_gross');
  await fehler(ziel(`{"v":[${Array(20000).fill('1e131071')}]}`), 'angaben_ungueltig');
  await fehler(ruf('app/plan', `{"v":${'['.repeat(3000)}${']'.repeat(3000)}}`), 'inhalt_ungueltig');
  await fehler(ruf('app/plan', `{"v":${'['.repeat(10)}1${']'.repeat(10)}}`), 'inhalt_ungueltig');await ruf('items/tief', `{"v":${'['.repeat(9)}1${']'.repeat(9)}}`);
  const p = plan({ at: Date.now(), c: 0.1 + 0.2, rest: 5.551115123125783e-17, minus: -12.5, null: 0 });await speichern(a, h, 'app/plan', p, 0);
  assert.deepEqual((await read(a, `select inhalt from public.dokumente where pfad = 'app/plan'`))[0].inhalt, p);
  await assert.rejects(admin(`insert into public.dokumente (haushalt_id, pfad, inhalt) values (${lit(h)}, 'items/z', '{"v":1e131071}')`), e => e.state === '23514');
});

test('Mengengrenze hält auch bei gleichzeitigen Schreibern', async () => {
  const { a, b, h } = await haushalt();await admin(`insert into public.dokumente (haushalt_id, pfad, inhalt) select ${lit(h)}, 'plans/n' || i, '{}' from generate_series(1, 498) i`);
  const r = await Promise.allSettled([a, b, a, b, a].map((u, i) => speichern(u, h, 'plans/neu' + i, { x: 1 }, null, 'select pg_sleep(.1) \\g /dev/null')));
  assert.equal(r.filter(x => x.status === 'fulfilled').length, 2);assert.ok(r.filter(x => x.status === 'rejected').every(x => x.reason.message === 'zu_viele_dokumente'));
});

test('Anzahl je Haushalt ist begrenzt, Löschmarkierungen blockieren nichts', async () => {
  const { a, h } = await haushalt({});
  await admin(`insert into public.dokumente (haushalt_id, pfad, inhalt) select ${lit(h)}, 'plans/n' || i, '{}' from generate_series(1, 499) i`);
  await speichern(a, h, 'plans/letzter', { x: 1 });await fehler(speichern(a, h, 'plans/zuviel', { x: 1 }), 'zu_viele_dokumente');await speichern(a, h, 'plans/letzter', { x: 2 });
  await speichern(a, h, 'items/chk-a', { k: 'chk' });
  await speichern(a, h, 'plans/n1', null);await speichern(a, h, 'plans/dafuer', { x: 1 });
  await fehler(speichern(a, h, 'plans/n1', { x: 1 }), 'zu_viele_dokumente', 'auch Wiederbeleben zählt');
  await admin(`update public.dokumente set geaendert_am = now() - interval '31 days' where haushalt_id = ${lit(h)} and pfad in ('plans/n1', 'plans/n2')`);await speichern(a, h, 'items/chk-b', { k: 'chk' });
  assert.deepEqual((await rows(`select pfad from public.dokumente where haushalt_id = ${lit(h)} and pfad in ('plans/n1', 'plans/n2')`)).map(x => x.pfad), ['plans/n2']);
  await admin(`insert into public.dokumente (haushalt_id, pfad, geaendert_am) select ${lit(h)}, 'items/weg' || i, now() - i * interval '1 second' from generate_series(1, 3500) i`);
  await speichern(a, h, 'items/own-neu', { k: 'own' });const w = (await rows(`select pfad from public.dokumente where haushalt_id = ${lit(h)} and inhalt is null order by geaendert_am desc`)).map(x => x.pfad);
  assert.equal(w.length, 1000);assert.equal(w[0], 'items/weg1');assert.equal(w[999], 'items/weg1000');
});

/* ---- Realtime ---- */
test('Realtime: nur Haushalte und Dokumente, keine Löschereignisse, keine alten Werte', async () => {
  assert.deepEqual((await rows(`select tablename as t from pg_publication_tables where pubname = 'supabase_realtime' order by 1`)).map(x => x.t), ['dokumente', 'haushalte']);
  assert.deepEqual(await rows(`select pubinsert as i, pubupdate as u, pubdelete as d, pubtruncate as t from pg_publication where pubname = 'supabase_realtime'`), [{ i: true, u: true, d: false, t: false }]);
  assert.deepEqual(await rows(`select relreplident as r from pg_class where oid in ('public.dokumente'::regclass, 'public.haushalte'::regclass)`), [{ r: 'd' }, { r: 'd' }]);
});

test('unbekannte Person mit gültiger Anmeldung sieht nichts', async () => {
  const x = randomUUID();for (const t of TABELLEN) assert.deepEqual(await read(x, `select 1 as x from public.${t}`), []);
});

test('Startpasswort: nur für den Betreiber, meldet ab und verlangt ein eigenes', async () => {
  const [a, b] = [randomUUID(), randomUUID()], mail = a + '@Example.org';
  for (const [id, m] of [[a, mail], [b, b + '@example.org']]) await admin(`${ohnePruefung}insert into auth.users (id, email, encrypted_password, raw_user_meta_data) values (${lit(id)}, ${lit(m)}, 'alt', '{"eigenes_passwort":true,"x":1}');insert into auth.sessions (user_id) values (${lit(id)})`);
  const neu = (await admin(`set role postgres;select intern.passwort_zuruecksetzen(${lit(' ' + mail.toLowerCase())})`)).trim();assert.match(neu, /^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  assert.deepEqual(await rows(`select id = ${lit(a)} as ziel, encrypted_password = extensions.crypt(${lit(neu)}, encrypted_password) as neu, raw_user_meta_data as m, (select count(*)::int from auth.sessions s where s.user_id = u.id) as s from auth.users u where id in (${lit(a)}, ${lit(b)}) order by 1 desc`),
    [{ ziel: true, neu: true, m: { x: 1 }, s: 0 }, { ziel: false, neu: false, m: { eigenes_passwort: true, x: 1 }, s: 1 }]);
  await assert.rejects(admin(`set role postgres;select intern.passwort_zuruecksetzen('niemand@example.org')`), /Kein Konto/);
  for (const uid of [null, a]) await assert.rejects(read(uid, `select intern.passwort_zuruecksetzen('x') as x`), e => e.state === '42501');
});

/* ---- Kinder ---- */
const kind = (uid, h, o = {}) => rpc(uid, 'kind_speichern', { p_haushalt: h, p_id: randomUUID(), p_name: 'Mia', p_gruppe: 'klein', p_allergien: [], p_abneigungen: [], p_einwilligung: true, p_version: 0, ...o });
test('Kinder: alle im Haushalt sehen und ändern sie, ihre Angaben gelten in den Regeln', async () => {
  const { h, a } = await haushalt(), b = await person();await profil(b);await beitreten(b, (await einladen(a, h)).code);
  const id = randomUUID(), v0 = await version(h), r = await kind(a, h, { p_id: id, p_allergien: ['nuss', 'ei', 'nuss'], p_abneigungen: ['lauch'] });assert.equal(r.status, 'gespeichert');assert.equal(await version(h), v0 + 1);
  assert.deepEqual(await read(b, 'select name, gruppe, allergien from public.kinder'), [{ name: 'Mia', gruppe: 'klein', allergien: ['ei', 'nuss'] }]);
  const g = await rpc(b, 'haushalt_regeln', { p_haushalt: h });assert.deepEqual([g.allergies, g.dislikes, g.diet, g.noPork], [['ei', 'nuss'], ['lauch'], 'alles', false]);assert.ok(!JSON.stringify(g).includes('Mia'));
  const w = { p_id: id, p_name: 'Mia', p_gruppe: 'vorschule', p_allergien: ['ei'], p_abneigungen: [] }, x = await kind(b, h, { ...w, p_version: r.version });assert.equal(x.version, r.version + 1);
  assert.equal((await kind(b, h, { ...w, p_version: r.version })).status, 'gespeichert', 'Wiederholung ist kein Konflikt');
  const k = await kind(a, h, { p_id: id, p_version: r.version });assert.equal(k.status, 'konflikt');assert.deepEqual(k.kind.allergien, ['ei']);assert.deepEqual((await rpc(a, 'haushalt_regeln', { p_haushalt: h })).allergies, ['ei']);
  await rpc(b, 'kind_loeschen', { p_haushalt: h, p_id: id });assert.deepEqual((await rpc(a, 'haushalt_regeln', { p_haushalt: h })).allergies, []);
});
test('Kinder: Fremde und Entfernte kommen nicht heran', async () => {
  const { h, a } = await haushalt({}), { h: h2, a: c } = await haushalt({}), b = await person();await profil(b);await beitreten(b, (await einladen(a, h)).code);
  const id = randomUUID(), { version: v } = await kind(a, h, { p_id: id });
  assert.deepEqual(await read(c, 'select 1 as x from public.kinder'), []);await fehler(kind(c, h, { p_id: id, p_version: v }), 'nicht_mitglied');await fehler(rpc(c, 'kind_loeschen', { p_haushalt: h, p_id: id }), 'nicht_mitglied');
  await fehler(kind(c, h2, { p_id: id }), 'kind_unbekannt');await fehler(kind(c, h2, { p_id: id, p_version: v }), 'kind_unbekannt');await rpc(c, 'kind_loeschen', { p_haushalt: h2, p_id: id });assert.equal((await read(a, 'select 1 as x from public.kinder')).length, 1);
  await verboten(write(a, `update public.kinder set name = 'x'`));await verboten(rpc(null, 'kind_loeschen', { p_haushalt: h, p_id: id }));
  await rpc(a, 'mitglied_entfernen', { p_haushalt: h, p_user: b });assert.deepEqual(await read(b, 'select 1 as x from public.kinder'), []);await fehler(kind(b, h), 'nicht_mitglied');
  await rpc(a, 'haushalt_verlassen', { p_haushalt: h, p_loeschen_bestaetigt: true });assert.deepEqual(await rows(`select 1 from public.kinder where id = ${lit(id)}`), [], 'mit dem Haushalt gelöscht');
});
test('Kinder: ungültige Angaben und Obergrenze', async () => {
  const { h, a } = await haushalt();
  for (const [o, f] of [[{ p_einwilligung: false }, 'einwilligung_fehlt'], [{ p_name: ' ' }, 'name_ungueltig'], [{ p_gruppe: 'opa' }, 'angaben_ungueltig'], [{ p_allergien: ['<b>'] }, 'angaben_ungueltig'], [{ p_allergien: null }, 'angaben_fehlen'], [{ p_version: null }, 'version_fehlt'], [{ p_version: 5 }, 'kind_unbekannt']]) await fehler(kind(a, h, o), f);
  for (let i = 0; i < 10; i++) await kind(a, h, { p_name: 'K' + i });await fehler(kind(a, h), 'zu_viele_kinder');
});

test('Konto löschen: nur frisch angemeldet, räumt alles auf, andere behalten den Haushalt', async () => {
  const { a, b, h } = await haushalt({ p_allergien: ['nuss'] }, {}), weg = (u, p, c) => rpc(u, 'konto_loeschen', { p_ich: u, ...p }, undefined, c);
  await speichern(a, h, 'app/plan', { id: 'p1', slots: [], s: {} }, 0);
  for (const c of [{}, mitPasswort(400), { amr: [{ method: 'token_refresh', timestamp: Math.floor(Date.now() / 1000) }] }, { amr: 'password' }, { amr: [{ method: 'password', timestamp: 'x' }] }, { amr: [{ method: 'password' }] }]) await assert.rejects(weg(a, {}, c), /neu_anmelden/);
  await assert.rejects(weg(null, {}), e => e.state === '42501');
  const v = await version(h);assert.deepEqual(await weg(a, {}, mitPasswort(20)), { status: 'geloescht', haushalt_geloescht: false });
  assert.equal((await rows(`select 1 from auth.users where id = ${lit(a)}`)).length, 0);for (const t of ['profile', 'mitglieder']) assert.equal((await rows(`select 1 from public.${t} where user_id = ${lit(a)}`)).length, 0, t);
  assert.deepEqual(await rows(`select user_id, rolle from public.mitglieder where haushalt_id = ${lit(h)}`), [{ user_id: b, rolle: 'verwaltung' }]);assert.ok(await version(h) > v);assert.deepEqual((await rpc(b, 'haushalt_regeln', { p_haushalt: h })).allergies, []);
  assert.deepEqual(await rows(`select geaendert_von from public.dokumente where haushalt_id = ${lit(h)}`), [{ geaendert_von: null }]);
  await assert.rejects(weg(b, { p_ich: a }, mitPasswort()), /nicht_angemeldet/);await assert.rejects(weg(b, { p_ich: null }, mitPasswort()), /nicht_angemeldet/);
  // Allein: nur mit Bestätigung, dann ist auch der Haushalt weg
  await assert.rejects(weg(b, {}, mitPasswort()), /letztes_mitglied/);await assert.rejects(weg(b, { p_haushalt_loeschen: null }, mitPasswort()), /letztes_mitglied/);assert.equal((await rows(`select 1 from auth.users where id = ${lit(b)}`)).length, 1);
  assert.equal((await weg(b, { p_haushalt_loeschen: true }, mitPasswort())).haushalt_geloescht, true);for (const [t, s] of [['haushalte', 'id'], ['dokumente', 'haushalt_id'], ['kinder', 'haushalt_id'], ['einladungen', 'haushalt_id']]) assert.equal((await rows(`select 1 from public.${t} where ${s} = ${lit(h)}`)).length, 0, t);
  // Ohne Haushalt und ohne Profil. Das Token gilt noch eine Weile, damit entsteht aber nichts Neues.
  const c = await person(null);assert.equal((await weg(c, {}, mitPasswort())).status, 'geloescht');await assert.rejects(profil(c, { p_version: 0 }), e => e.state === '23503');
});

test('Registrierung: nur mit gültigem Code, jeder Code nur für ein Konto', async () => {
  const neu = async (m, id = randomUUID()) => { await admin(`set role supabase_auth_admin;insert into auth.users (id, email, raw_user_meta_data) values (${lit(id)}, ${lit(id + '@example.org')}, ${m === null ? 'null' : lit(m)})`);return id };
  await admin('delete from auth.users');const { a, b, h } = await haushalt(), nein = m => assert.rejects(neu(m), /einladung_ungueltig/);
  for (const m of [null, {}, { einladung: null }, { einladung: '' }, { einladung: 'AAAA-AAAA-AAAA' }, { einladung: ['x'] }, { einladung: { a: 1 } }]) await nein(m);
  // Einladung in den Haushalt: ein Konto, danach noch der Beitritt mit demselben Code
  const e = await einladen(a, h), x = await neu({ einladung: e.code.toLowerCase(), eigenes_passwort: true });await nein({ einladung: e.code });
  assert.deepEqual(await rows(`select raw_user_meta_data as m from auth.users where id = ${lit(x)}`), [{ m: { eigenes_passwort: true } }]);await profil(x);assert.equal((await beitreten(x, e.code)).status, 'beigetreten');
  const w = await einladen(a, h);await rpc(a, 'einladung_widerrufen', { p_haushalt: h, p_id: w.id });await nein({ einladung: w.code });
  const alt = await einladen(a, h);await admin(`update public.einladungen set gueltig_bis = now() - interval '1 second' where id = ${lit(alt.id)}`);await nein({ einladung: alt.code });
  // Scheitert das Anlegen, bleibt der Code gültig
  const f = await einladen(a, h);await assert.rejects(neu({ einladung: f.code }, a), e => e.state === '23505');await neu({ einladung: f.code });
  // Links des Betreibers
  assert.equal(await rpc(a, 'ist_betreiber'), false);await assert.rejects(rpc(a, 'konto_einladung_erstellen'), /nur_betreiber/);await admin(`insert into intern.betreiber values (${lit(a)})`);assert.equal(await rpc(a, 'ist_betreiber'), true);assert.equal(await rpc(b, 'ist_betreiber'), false);
  const k = await rpc(a, 'konto_einladung_erstellen'), y = await neu({ einladung: k.code });await nein({ einladung: k.code });await profil(y);assert.equal((await beitreten(y, k.code)).status, 'code_ungueltig');
  const k2 = await rpc(a, 'konto_einladung_erstellen');await assert.rejects(rpc(b, 'konto_einladung_widerrufen', { p_id: k2.id }), /einladung_unbekannt/);assert.deepEqual(await read(b, 'select id from public.kontoeinladungen'), []);assert.equal((await read(a, 'select id from public.kontoeinladungen')).length, 2);
  await verboten(read(a, 'select code_hash from public.kontoeinladungen'));await verboten(write(a, `insert into intern.betreiber values (${lit(b)})`));await verboten(read(a, 'select 1 from intern.betreiber'));
  await rpc(a, 'konto_einladung_widerrufen', { p_id: k2.id });await nein({ einladung: k2.code });
  for (let i = 0; i < 20; i++) await rpc(a, 'konto_einladung_erstellen');await assert.rejects(rpc(a, 'konto_einladung_erstellen'), /zu_viele_links/);
  // Zwei zugleich mit einem Code: genau eins entsteht
  const z = await einladen(a, h), l = await Promise.allSettled([1, 2, 3, 4].map(() => neu({ einladung: z.code })));assert.equal(l.filter(r => r.status === 'fulfilled').length, 1);
});
test('Registrierung: höchstens 10 Konten je einladender Person in 30 Tagen, auch über neue Haushalte', async () => {
  await admin('delete from auth.users');const neu = c => admin(`set role supabase_auth_admin;insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), gen_random_uuid()::text, ${lit({ einladung: c })})`), a = await person();
  for (let r = 0; r < 2; r++) { const h = await anlegen(a);for (let i = 0; i < 5; i++) await neu((await einladen(a, h)).code);await rpc(a, 'haushalt_verlassen', { p_haushalt: h, p_loeschen_bestaetigt: true }) }
  const h = await anlegen(a), e = await einladen(a, h);await assert.rejects(neu(e.code), /zu_viele_konten/);await admin(`update intern.registrierungen set am = now() - interval '31 days' where id = (select min(id) from intern.registrierungen where einlader = ${lit(a)})`);await neu(e.code);
});
test('Einladung ansehen: Name nur mit gültigem Code, Falsches zählt; Code bleibt nicht in den Anmeldedaten', async () => {
  const { a, h } = await haushalt(), e = await einladen(a, h), x = await person();for (let i = 0; i < 8; i++) assert.deepEqual(await rpc(x, 'einladung_ansehen', { p_code: e.code }), { status: 'gueltig', haushalt: 'Zuhause', von: 'Test' });
  for (let i = 0; i < 5; i++) assert.equal((await rpc(x, 'einladung_ansehen', { p_code: 'AAAA-AAAA-AAAA' })).status, 'code_ungueltig');assert.equal((await rpc(x, 'einladung_ansehen', { p_code: e.code })).status, 'zu_viele_versuche');assert.equal((await beitreten(x, e.code)).status, 'zu_viele_versuche');
  await admin(`set role supabase_auth_admin;insert into auth.identities (user_id, identity_data) values (${lit(x)}, '{"email":"x","einladung":"y"}')`);assert.deepEqual(await rows(`select identity_data as d from auth.identities where user_id = ${lit(x)}`), [{ d: { email: 'x' } }]);
});
test('Registrierung: Obergrenze von 100 Konten', async () => {
  await admin('delete from auth.users');const { a, h } = await haushalt(), e = await einladen(a, h), neu = () => admin(`set role supabase_auth_admin;insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'voll@example.org', ${lit({ einladung: e.code })})`);
  await admin(`${ohnePruefung}insert into auth.users (id, email) select gen_random_uuid(), 'voll-' || i from generate_series(1, 100) i`);await assert.rejects(neu(), /voll/);
  await admin(`${ohnePruefung}delete from auth.users where email like 'voll-%'`);await neu();
});

test('Eigene Rezepte und Zutaten: nur im Haushalt, nur mit passender Kennung, mit Höchstzahl', async () => {
  const { a, b, h } = await haushalt(), fremd = await haushalt({}), x = await person();
  for (const p of ['rezepte/e-abc123', 'zutaten/e-abc123']) { assert.equal((await speichern(a, h, p, { n: 'x' })).status, 'gespeichert');assert.equal((await speichern(b, h, p, { n: 'y' })).status, 'gespeichert');for (const y of [fremd.a, x]) await fehler(speichern(y, h, p, { n: 'z' }), 'nicht_mitglied') }
  for (const p of ['rezepte/dal', 'zutaten/kartoffeln', 'rezepte/e-kurz', 'rezepte/e-ABC123', 'zutaten/e-abc123/x', 'rezepte/e-' + 'a'.repeat(31), 'rezepte/e-abc123\n']) await fehler(speichern(a, h, p, { n: 1 }), 'pfad_ungueltig');
  await fehler(speichern(a, h, 'rezepte/e-abc123', { n: 1, allergies: ['ei'] }), 'private_felder');await fehler(speichern(a, h, 'zutaten/e-abc123', { n: Array.from({ length: 900 }, () => Math.random().toString(36)).join('') }), 'zu_gross');
  const sicht = async u => (await read(u, `select pfad from public.dokumente where pfad like 'rezepte/%' or pfad like 'zutaten/%'`)).length;assert.equal(await sicht(b), 2);assert.equal(await sicht(fremd.a), 0);assert.equal(await sicht(x), 0);
  await admin(`insert into public.dokumente (haushalt_id, pfad, inhalt) select ${lit(h)}, 'rezepte/e-' || lpad(i::text, 8, '0'), '{"n":1}' from generate_series(1, 299) i`);await fehler(speichern(a, h, 'rezepte/e-zuviel1', { n: 1 }), 'zu_viele_dokumente');await speichern(a, h, 'rezepte/e-abc123', { n: 'y', weg: true });assert.equal((await speichern(a, h, 'rezepte/e-zuviel1', { n: 1 })).status, 'gespeichert', 'Gelöschte zählen nicht');
  const k = await speichern(b, h, 'rezepte/e-zuviel1', { n: 2 }, 99);assert.equal(k.status, 'konflikt');assert.deepEqual(k.inhalt, { n: 1 });assert.equal((await speichern(a, h, 'zutaten/e-geht001', { n: 1 })).status, 'gespeichert');
});

test('Öffentliche Rezepte: veröffentlichen, stöbern, zurückziehen, ausblenden, nichts Privates', async () => {
  await admin('delete from auth.users');const { a, b, h } = await haushalt(), x = await person(), chef = await person();await admin(`insert into intern.betreiber values (${lit(chef)})`);
  const inhalt = (o = {}) => ({ rezept: { n: 'Omas Pfanne', s: ['Braten.'], ...o }, zutaten: {} }), neu = (u, q = 'e-abc123', i = inhalt(), ok = true, hh = h) => rpc(u, 'rezept_veroeffentlichen', { p_haushalt: hh, p_quelle: q, p_inhalt: i, p_selbst_verfasst: ok }), liste = async (u, o = {}) => (await rpc(u, 'rezepte_stoebern', o)).rezepte;
  await fehler(neu(a, 'e-abc123', inhalt(), false), 'bestaetigung_fehlt');await fehler(neu(a, 'e-abc123', inhalt(), null), 'bestaetigung_fehlt');await fehler(neu(x), 'nicht_mitglied');await fehler(neu(a, 'dal'), 'inhalt_ungueltig');
  for (const i of [null, {}, { rezept: {}, zutaten: {} }, { ...inhalt(), mehr: 1 }, { rezept: { n: 'x' }, zutaten: [] }, inhalt({ n: '<b>x' }), inhalt({ n: ' ' }), inhalt({ n: 'x'.repeat(81) }), inhalt({ n: 5 }), inhalt({ allergies: ['ei'] }), inhalt({ s: Array.from({ length: 6000 }, () => Math.random().toString(36)) }), { ...inhalt(), zutaten: { 'e-a': 5 } }, { ...inhalt(), zutaten: { 'e-a': { n: Array.from({ length: 900 }, () => Math.random().toString(36)).join('') } } }, { ...inhalt(), zutaten: Object.fromEntries(Array.from({ length: 41 }, (_, i) => ['e-' + i, {}])) }]) await fehler(neu(a, 'e-abc123', i), 'inhalt_ungueltig');
  const { id } = await neu(a);for (const u of [b, x, chef]) { const l = await liste(u);assert.equal(l.length, 1);assert.deepEqual(Object.keys(l[0]).sort(), ['aus', 'geaendert_am', 'id', 'inhalt', 'mein', 'von']);assert.equal(l[0].mein, false);assert.ok(!JSON.stringify(l).includes(a)) }assert.equal((await liste(a))[0].mein, true);
  assert.equal((await neu(a, 'e-abc123', inhalt({ n: 'Omas Pfanne 2' }))).id, id);assert.equal((await liste(x))[0].inhalt.rezept.n, 'Omas Pfanne 2');assert.equal((await rpc(a, 'rezept_stand', { p_quelle: 'e-abc123' })).id, id);assert.deepEqual(await rpc(b, 'rezept_stand', { p_quelle: 'e-abc123' }), { id: null, andere: 'Test' });assert.deepEqual(await rpc(x, 'rezept_stand', { p_quelle: 'e-abc123' }), { id: null, andere: null });
  for (const [s, n] of [['PFANNE', 1], ['suppe', 0], ['%', 0], ['_', 0], ["'", 0], ['  oma ', 1]]) assert.equal((await liste(x, { p_suche: s })).length, n, s);
  for (const u of [b, x, chef]) await fehler(rpc(u, 'rezept_zurueckziehen', { p_id: id }), 'rezept_unbekannt');for (const u of [a, x]) { await fehler(rpc(u, 'rezept_ausblenden', { p_id: id, p_aus: true }), 'nur_betreiber');await fehler(rpc(u, 'rezepte_stoebern', { p_art: 'aus' }), 'nur_betreiber') }
  await rpc(chef, 'rezept_ausblenden', { p_id: id, p_aus: true });assert.deepEqual(await liste(x), []);assert.equal((await liste(a, { p_art: 'mein' }))[0].aus, true);assert.equal((await liste(chef, { p_art: 'aus' })).length, 1);await fehler(neu(a), 'rezept_ausgeblendet');await fehler(neu(b), 'rezept_ausgeblendet', 'auch nicht über andere im Haushalt');await fehler(rpc(x, 'rezept_holen', { p_id: id }), 'rezept_unbekannt');assert.equal((await rpc(a, 'rezept_holen', { p_id: id })).rezept.n, 'Omas Pfanne 2');
  await rpc(chef, 'rezept_ausblenden', { p_id: id, p_aus: false });assert.equal((await liste(x)).length, 1);assert.equal((await rpc(x, 'rezept_holen', { p_id: id })).rezept.n, 'Omas Pfanne 2');await rpc(a, 'rezept_zurueckziehen', { p_id: id });assert.deepEqual(await liste(x), []);
  // Sperre je Person, und Zurückziehen nach dem Ausblenden löscht den Inhalt, nicht die Marke
  const zwei = (await neu(a, 'e-zwei01')).id;await rpc(chef, 'rezept_ausblenden', { p_id: zwei, p_aus: true, p_sperren: true });await fehler(neu(a, 'e-drei01'), 'rezepte_gesperrt');assert.equal((await neu(b, 'e-drei01')).status, 'veroeffentlicht');await rpc(chef, 'rezept_ausblenden', { p_id: zwei, p_aus: false });assert.equal((await neu(a, 'e-vier01')).status, 'veroeffentlicht');
  await rpc(chef, 'rezept_ausblenden', { p_id: zwei, p_aus: true });await rpc(a, 'rezept_zurueckziehen', { p_id: zwei });assert.deepEqual(await rows(`select inhalt, von_name from intern.rezepte where id = ${lit(zwei)}`), [{ inhalt: {}, von_name: '' }]);assert.deepEqual(await liste(chef, { p_art: 'aus' }), []);await fehler(neu(a, 'e-zwei01'), 'rezept_ausgeblendet');await fehler(rpc(chef, 'rezept_ausblenden', { p_id: zwei, p_aus: false }), 'rezept_unbekannt');
  for (const o of [{ p_art: 'alles' }, { p_art: null }, { p_vor: '2026-01-01T00:00:00Z' }]) await fehler(rpc(x, 'rezepte_stoebern', o), 'inhalt_ungueltig');await verboten(read(x, 'select 1 from intern.rezepte'));await verboten(rpc(null, 'rezepte_stoebern', {}));
});
test('Öffentliche Rezepte: Seiten, Höchstzahl, Austritt und Kontolöschung', async () => {
  await admin('delete from auth.users');const { a, h } = await haushalt(), x = await person();await admin(`insert into intern.rezepte (von, von_name, quelle, inhalt, geaendert_am) select ${lit(a)}, 'Test', 'e-seite' || lpad(i::text, 3, '0'), jsonb_build_object('rezept', jsonb_build_object('n', 'R' || i), 'zutaten', '{}'::jsonb), now() - i * interval '1 minute' from generate_series(1, 100) i`);
  const n = [];for (let l; ;) { const r = await rpc(x, 'rezepte_stoebern', l ? { p_vor: l.geaendert_am, p_vor_id: l.id } : {});l = r.rezepte.at(-1);n.push(...r.rezepte.map(y => y.inhalt.rezept.n));assert.ok(r.rezepte.length <= 20);if (!r.mehr) break }assert.deepEqual(n, Array.from({ length: 100 }, (_, i) => 'R' + (i + 1)));
  const neu = q => rpc(a, 'rezept_veroeffentlichen', { p_haushalt: h, p_quelle: q, p_inhalt: { rezept: { n: 'x' }, zutaten: {} }, p_selbst_verfasst: true });await fehler(neu('e-zuviel1'), 'zu_viele_rezepte');assert.equal((await neu('e-seite005')).status, 'veroeffentlicht');
  await rpc(a, 'konto_loeschen', { p_ich: a, p_haushalt_loeschen: true }, undefined, mitPasswort());assert.equal((await rows('select count(*)::int as n from intern.rezepte'))[0].n, 0);
});
