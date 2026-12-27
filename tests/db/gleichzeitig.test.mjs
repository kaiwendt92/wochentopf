import test, { before, after } from 'node:test';import assert from 'node:assert/strict';
import { admin, rows, lit, setup, teardown, person, profil, einladen, beitreten, haushalt, version } from './db.mjs';
before(() => setup().catch(e => { console.error(e.full);throw e }));after(teardown);
/* Wartet, bis die Verbindung mit dieser Abfrage an einer Sperre hängt, statt auf feste Zeiten zu vertrauen */
async function haengt(text) {
  for (let i = 0; i < 100; i++) { if ((await rows(`select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock' and query like ${lit('%' + text + '%')} and pid <> pg_backend_pid()`)).length) return true;await new Promise(r => setTimeout(r, 30)) }
  return false;
}

test('Beitritt sperrt das Profil von Anfang an: eine Änderung mittendrin wartet und zählt danach', async () => {
  const { a, h } = await haushalt({}), x = await person(), { code } = await einladen(a, h), v = await version(h);
  // Eine dritte Verbindung hält den Haushalt fest, damit der Beitritt nach der Profilsperre stehen bleibt
  const halt = admin(`begin; select 1 from public.haushalte where id = ${lit(h)} for update; select pg_sleep(60) /* halt */; commit;`).catch(() => {});
  try {
    for (let i = 0; i < 100 && !(await rows(`select 1 from pg_stat_activity where datname = current_database() and wait_event = 'PgSleep'`)).length; i++) await new Promise(r => setTimeout(r, 30));
    const join = beitreten(x, code);assert.ok(await haengt('haushalt_beitreten'), 'Beitritt wartet auf den Haushalt');
    let fertig = false;const p = profil(x, { p_allergien: ['sesam'] }).then(() => fertig = true);
    assert.ok(await haengt('profil_speichern'), 'Profiländerung wartet auf den Beitritt');assert.equal(fertig, false);
    await admin(`select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and wait_event = 'PgSleep'`);
    assert.equal((await join).status, 'beigetreten');await p;assert.equal(await version(h), v + 2);
  } finally { await admin(`select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and wait_event = 'PgSleep'`);await halt }
});
