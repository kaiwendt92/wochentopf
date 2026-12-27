const { test, expect } = require('@playwright/test');const fs = require('fs'), path = require('path'), vm = require('vm');
const { PASS, absenden, DIENST, dienst, sql, geraet, aufraeumen, konto, titel, anmelden, zu, person, profil, haushalt, plan, setze, dok, nav, neuerPlan, trennen, verbinden, speicher, adresse, verbunden } = require('./konto-helfer');
const quelle = f => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
const { RBY, ALLERG } = vm.runInNewContext(quelle('data.js') + ';({RBY,ALLERG})', {});
test.afterEach(aufraeumen);
const gerichte = async h => (await dok(h, 'app/plan')).inhalt.slots.map(x => x.id);
const ohne = (ids, a) => ids.filter(i => i && RBY[i].al.includes(a));
const haken = p => p.locator('[data-a=chk]').first();
const ok = p => p.locator('dialog');

/* ---- A1 ---- */
test('A1 ohne Konfiguration: nichts Neues sichtbar, kein Abruf', async ({ page }) => {
  const abrufe = [];page.on('request', r => abrufe.push(r.url()));
  await page.route('**/konfig.js', r => r.fulfill({ contentType: 'text/javascript', body: `const KONFIG={url:'',schluessel:''};` }));await page.goto('/');await page.waitForLoadState('networkidle');
  await expect(page.locator('#kopf')).toHaveCount(0);await expect(page.locator('text=Anmelden')).toHaveCount(0);
  expect(abrufe.filter(u => /supabase|vendor|8124/.test(u))).toEqual([]);
  expect(Object.keys(await speicher(page)).filter(k => k !== 'wochentopf')).toEqual([]);
});
test('A1 mit window.claude bleibt der bisherige Speicherweg, auch wenn eine Konfiguration da ist', async ({ page }) => {
  await page.route('**/konfig.js', r => r.fulfill({ contentType: 'text/javascript', body: `const KONFIG={url:'${DIENST}',schluessel:'sb_publishable_test'};` }));
  await page.addInitScript(() => {
    window.ablage = {};
    window.claude = { use: async () => ({ doc: p => ({ set: async v => { window.ablage[p] = structuredClone(v) }, delete: async () => { delete window.ablage[p] } }), collection: () => ({ onSnapshot: f => setTimeout(() => f({ docs: [] })) }) }) };
  });
  await page.goto('/');await page.click('[data-a=next]');await page.click('text=Nächste Woche');for (let i = 0; i < 3; i++) await page.click('[data-a=next]');await page.click('[data-a=make]');
  await expect(page.locator('.big').first()).toBeVisible();await expect(page.locator('#kopf')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => Object.keys(window.ablage).sort())).toEqual(['app/plan', 'app/settings']);
  expect(await page.evaluate(() => 'allergies' in window.ablage['app/settings'])).toBe(true);
});
test('mit Konfiguration, aber ohne Konto: App wie bisher, supabase-js erst beim Anmelden', async ({ browser }) => {
  const p = await geraet(browser), abrufe = [];p.on('request', r => abrufe.push(r.url()));await p.reload();await p.waitForLoadState('networkidle');
  await expect(p.locator('#kopf button')).toHaveText('Anmelden');expect(abrufe.filter(u => /vendor|8124/.test(u))).toEqual([]);
});

/* ---- A2, A3 ---- */
test('A2 Anmeldung: falsche Eingaben, richtiges Passwort, Neuladen', async ({ browser }) => {
  const mail = adresse('a2');await dienst('person', { email: mail });const p = await geraet(browser), m = p.locator('.kmeld'), pw = p.locator('#kpass');
  await konto(p);await absenden(p, 'unsinn', PASS);await expect(m).toContainText('nicht nach einer E-Mail-Adresse');
  await absenden(p, mail, '');await expect(m).toContainText('Gib dein Passwort ein');await expect(pw).toHaveAttribute('type', 'password');await expect(pw).toHaveAttribute('autocomplete', 'current-password');
  await absenden(p, mail, 'falsch falsch');await expect(m).toHaveText('E-Mail-Adresse oder Passwort stimmt nicht.');await expect(pw).toHaveAttribute('aria-invalid', 'true');await expect(pw).toBeFocused();await expect(p.locator('#kmail')).toHaveValue(mail);
  await pw.fill(PASS);await pw.press('Enter');await titel(p, 'Konto und Haushalt');await expect(ok(p)).toContainText(mail);await expect(ok(p)).not.toContainText('Startpasswort');
  await p.reload();await expect(p.locator('#kopf button')).toHaveText('Konto');await konto(p);await expect(ok(p)).toContainText(mail);
  expect(JSON.stringify(await speicher(p))).not.toContain(PASS);
});
test('Startpasswort: eigenes vergeben, altes gilt nicht mehr, andere Geräte werden abgemeldet', async ({ browser }) => {
  const mail = adresse('s');await dienst('person', { email: mail, start: true });const p = await geraet(browser), m = p.locator('.kmeld'), neu = 'drei Wörter und mehr ', ändern = async (a, b) => { await p.fill('#kneu', a);await p.fill('#kneu2', b);await p.click('#kf-pass .go') };
  await konto(p);await absenden(p, mail, PASS);await titel(p, 'Eigenes Passwort vergeben');await p.click('text=Später');await expect(ok(p)).toContainText('Du nutzt noch dein Startpasswort');await p.click('text=Passwort ändern');
  await titel(p, 'Eigenes Passwort vergeben');await ändern('kurz', 'kurz');await expect(m).toContainText('mindestens 10 Zeichen');await ändern(neu, neu + 'x');await expect(m).toContainText('verschieden');await ändern(PASS, PASS);await expect(m).toContainText('anders sein');
  await ändern(neu, neu);await titel(p, 'Konto und Haushalt');await expect(m).toContainText('Dein neues Passwort gilt ab jetzt');await expect(ok(p)).not.toContainText('Startpasswort');expect(JSON.stringify(await speicher(p))).not.toContain(neu);
  await p.click('text=Abmelden');await expect(ok(p)).toBeHidden();await konto(p);await absenden(p, mail, PASS);await expect(m).toContainText('stimmt nicht');await absenden(p, mail, neu);await titel(p, 'Konto und Haushalt');
});
test('Startpasswort: meldet ein anderes Fenster eine andere Person an, wird deren Passwort nicht geändert', async ({ browser }) => {
  const [ma, mb] = [adresse('a'), adresse('b')];await dienst('person', { email: ma, start: true });await dienst('person', { email: mb, start: true });
  const p = await geraet(browser), q = await p.context().newPage();await q.goto('/');await konto(q);await q.fill('#kmail', mb);await q.fill('#kpass', PASS);
  await konto(p);await absenden(p, ma, PASS);await titel(p, 'Eigenes Passwort vergeben');await p.fill('#kneu', 'neues Passwort von A');await p.fill('#kneu2', 'neues Passwort von A');
  await q.click('#kf-mail .go');await titel(q, 'Eigenes Passwort vergeben');await p.waitForTimeout(500);if (await p.locator('#kf-pass').isVisible()) await p.click('#kf-pass .go');await p.waitForTimeout(700);
  const x = await geraet(browser);await konto(x);await absenden(x, mb, PASS);await titel(x, 'Eigenes Passwort vergeben');await q.close();
});
test('nach Esc steht kein Passwort mehr im geschlossenen Dialog', async ({ browser }) => {
  const p = await geraet(browser);await konto(p);await p.fill('#kpass', 'geheim');await p.keyboard.press('Escape');await expect(ok(p)).toBeHidden();await expect.poll(() => p.evaluate(() => document.querySelector('#kpass')?.value || ''), { timeout: 2000 }).toBe('');
});
test('Passwort ändern verlangt das bisherige Passwort', async ({ browser }) => {
  const p = await person(browser, 'p'), m = p.locator('.kmeld');await konto(p);await p.click('text=Passwort ändern');await titel(p, 'Passwort ändern');
  await p.fill('#kneu', 'ganz neues Passwort');await p.fill('#kneu2', 'ganz neues Passwort');await p.click('#kf-pass .go');await expect(m).toContainText('Gib dein bisheriges Passwort ein');
  await p.fill('#kalt', 'geraten geraten');await p.fill('#kneu', 'ganz neues Passwort');await p.fill('#kneu2', 'ganz neues Passwort');await p.click('#kf-pass .go');await expect(m).toContainText('bisherige Passwort stimmt nicht');
  await p.fill('#kalt', PASS);await p.fill('#kneu', 'ganz neues Passwort');await p.fill('#kneu2', 'ganz neues Passwort');await p.click('#kf-pass .go');await expect(m).toContainText('Dein neues Passwort gilt ab jetzt');
});
test('A3 unbekannte Adresse: gleiche Meldung wie bei falschem Passwort, kein Konto', async ({ browser }) => {
  const mail = adresse('fremd'), p = await geraet(browser);await konto(p);await absenden(p, mail, PASS);await expect(p.locator('.kmeld')).toHaveText('E-Mail-Adresse oder Passwort stimmt nicht.');
  expect(await sql(`select 1 from auth.users where email = '${mail}'`)).toEqual([]);
});

/* ---- A4 ---- */
test('A4 anlegen, einladen, beitreten: erst Angaben und Hinweis, Code gilt nur einmal', async ({ browser }) => {
  const a = await person(browser, 'a', { profil: null });await konto(a);await a.click('text=Haushalt anlegen');
  await titel(a, 'Mein Profil');await a.click('text=Profil speichern');await expect(a.locator('.kmeld')).toContainText('Hast du Allergien');
  await a.click('[data-a=k-keine]');await a.click('text=Profil speichern');await expect(a.locator('.kmeld')).toContainText('Einwilligung');
  await a.check('#kok');await a.click('text=Profil speichern');await titel(a, 'Haushalt anlegen');
  await a.fill('#khn', 'Bei <b>uns</b>');await a.fill('#kan', '<i>Anna</i>');await a.locator('#kf-anlegen .go').click();await titel(a, 'Konto und Haushalt');
  await expect(ok(a)).toContainText('Bei <b>uns</b>');await expect(ok(a)).toContainText('<i>Anna</i>');await expect(ok(a)).toContainText('verwaltet den Haushalt');
  await a.click('[data-a=k-code]');const code = await a.locator('#kcode').textContent();expect(code).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  await expect(a.locator('[data-a=k-widerruf]')).toHaveCount(1);

  const b = await person(browser, 'b', { profil: { p_allergien: ['nuss'] } });await konto(b);await b.click('text=Mit Code beitreten');
  await expect(ok(b)).toContainText('zu zweit direkt, und auch zu dritt oder mehr');await expect(ok(b)).toContainText('Schalenfrüchte');
  await b.fill('#kec', code.toLowerCase().replaceAll('-', ' '));await b.fill('#kan', 'Ben');await b.locator('#kf-beitreten .go').click();await expect(b.locator('.kmeld')).toContainText('Einwilligung');
  await b.check('#kok');await b.fill('#kec', 'FALSCH');await b.locator('#kf-beitreten .go').click();await expect(b.locator('.kmeld')).toContainText('Dieser Code gilt nicht');
  await b.fill('#kec', code);await b.locator('#kf-beitreten .go').click();await expect(b.locator('.kmeld')).toContainText('Willkommen');await expect(b.locator('.kl')).toContainText('Anna');
  await expect(b.locator('[data-a=k-code]')).toHaveCount(0);await expect(b.locator('[data-a=k-entf]')).toHaveCount(0);
  await expect(a.locator('.kl').first()).toContainText('Ben');

  const c = await person(browser, 'c');await konto(c);await c.click('text=Mit Code beitreten');await c.fill('#kec', code);await c.fill('#kan', 'Cem');await c.check('#kok');await c.locator('#kf-beitreten .go').click();
  await expect(c.locator('.kmeld')).toContainText('Dieser Code gilt nicht');
});
test('A4 Einladung widerrufen', async ({ browser }) => {
  const a = await person(browser, 'a');await haushalt(a);await konto(a);await a.click('[data-a=k-code]');await a.locator('[data-a=k-widerruf]').click();
  await expect(a.locator('.kmeld')).toContainText('gilt nicht mehr');await expect(a.locator('[data-a=k-widerruf]')).toHaveCount(0);await expect(a.locator('#kcode')).toHaveCount(0);
});

/* ---- A5 ---- */
test('A5 entfernt: Haushaltsdaten verschwinden beim Zurückkehren vom Gerät', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b', { lokal: { S: {}, P: plan(['dal']), I: {}, H: {} } }), h = await haushalt(a, b);
  await setze(a, h, 'app/plan', plan(['bolognese', 'gulasch']), 0);await expect(b.locator('.meal')).toHaveCount(2);
  await konto(a);await a.click('[data-a=k-entf]');await titel(a, 'Ben entfernen?');await a.click('[data-a=k-entfernen]');await expect(a.locator('.kmeld')).toContainText('nicht mehr im Haushalt');
  await b.waitForTimeout(2100);await b.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await titel(b, 'Du bist nicht mehr dabei');await zu(b);await expect(b.locator('.meal')).toHaveCount(1);await expect(b.locator('.meal')).toContainText('Dal');
  expect(Object.keys(await speicher(b)).filter(k => /haushalt|offen/.test(k))).toEqual([]);
});
test('A5 entfernt: auch ein abgelehnter Schreibversuch räumt auf und landet nirgends', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b'), h = await haushalt(a, b);await setze(a, h, 'app/plan', plan(['bolognese']), 0);
  await nav(b, 'Einkauf');await dienst('rpc', { uid: a.uid, f: 'mitglied_entfernen', args: { p_haushalt: h, p_user: b.uid } });
  await haken(b).click();await titel(b, 'Du bist nicht mehr dabei');expect(await sql(`select 1 from public.dokumente where haushalt_id = '${h}' and pfad like 'items/%'`)).toEqual([]);
});
test('verlassen: allein erst nach deutlicher Rückfrage, dann ist der Haushalt gelöscht', async ({ browser }) => {
  const a = await person(browser, 'a'), h = await haushalt(a);await konto(a);await a.click('text=Haushalt verlassen');await titel(a, 'Haushalt endgültig löschen?');
  await a.click('text=Bleiben');expect((await sql(`select 1 from public.haushalte where id = '${h}'`)).length).toBe(1);
  await a.click('text=Haushalt verlassen');await a.click('text=Verlassen und alles löschen');await expect(a.locator('.kmeld')).toContainText('gelöscht');
  expect(await sql(`select 1 from public.haushalte where id = '${h}'`)).toEqual([]);await expect(a.locator('#kopf button')).toHaveText('Konto');
});

/* ---- A7, A8, A9, A10 ---- */
test('A7 nichts Privates in gemeinsamen Dokumenten, auch nicht in früheren Plänen', async ({ browser }) => {
  const a = await person(browser, 'a', { profil: { p_allergien: ['nuss'], p_abneigungen: ['lauch'], p_kein_schwein: true, p_ziele: { on: true, kcal: 2100, p: 120, c: 200, f: 70, share: 40 } } }), h = await haushalt(a);
  await neuerPlan(a);await expect(a.locator('.big').first()).toBeVisible();await neuerPlan(a);await expect(a.locator('.big').first()).toBeVisible();
  await expect.poll(async () => (await sql(`select pfad from public.dokumente where haushalt_id = '${h}' order by 1`)).map(x => x.pfad.split('/').slice(0, x.pfad.startsWith('app') ? 2 : 1).join('/'))).toEqual(['app/plan', 'app/settings', 'plans']);
  const t = JSON.stringify(await sql(`select inhalt from public.dokumente where haushalt_id = '${h}'`));expect(t).not.toMatch(/allergies|dislikes|diet|noPork|prof|kcal|2100/);
  const gesendet = JSON.stringify(await speicher(a));expect(JSON.parse(gesendet)['wochentopf']).toBeUndefined();
});
test('A8 Allergie von B gilt, wenn A plant, mischt, tauscht und übernimmt', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b', { profil: { p_allergien: ['gluten'] } }), h = await haushalt(a, b);
  await neuerPlan(a);await expect(a.locator('.big').first()).toBeVisible();await expect.poll(() => dok(h, 'app/plan')).toBeTruthy();expect(ohne(await gerichte(h), 'gluten')).toEqual([]);
  // B bekommt eine weitere Allergie. A soll davon ohne Live-Ereignis erst beim Planen erfahren.
  await dienst('stumm', { stumm: true });
  try {
    await profil(b, { p_allergien: ['gluten', 'milch'] });const v = (await dok(h, 'app/plan')).version;
    await a.click('text=Neu mischen');await expect.poll(async () => (await dok(h, 'app/plan')).version).toBe(v + 1);expect([...ohne(await gerichte(h), 'gluten'), ...ohne(await gerichte(h), 'milch')]).toEqual([]);
    await profil(b, { p_allergien: ['gluten', 'milch', 'soja'] });await a.locator('[data-a=swap]').first().click();await expect(a.locator('dialog .alt').first()).toBeVisible();
    const wahl = await a.locator('dialog .alt').evaluateAll(l => l.map(x => x.dataset.p));for (const x of ['gluten', 'milch', 'soja']) expect(ohne(wahl, x)).toEqual([]);
    // Zwischen Auswahl und Antippen kommt noch eine Allergie dazu
    const al = RBY[wahl[0]].al[0], kandidat = wahl.find(i => RBY[i].al.length);
    if (kandidat) { const vor = await gerichte(h);await profil(b, { p_allergien: ['gluten', 'milch', 'soja', RBY[kandidat].al[0]] });await a.locator(`dialog .alt[data-p=${kandidat}]`).click();await expect(ok(a)).toBeHidden();expect(await gerichte(h)).toEqual(vor) }
  } finally { await dienst('stumm', { stumm: false }) }
});
test('A8 festgehaltene und frühere Gerichte weichen der Allergie von B', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b'), h = await haushalt(a, b);
  const alt = plan(['bolognese', 'dal'], { at: 1 }), p = plan(['bolognese', 'dal', 'chana']);p.slots[0].lock = true;
  await setze(a, h, 'plans/' + alt.id, { ...alt, s: { ...alt.s, portions: 3 } });await setze(a, h, 'app/plan', p, 0);await expect(a.locator('.meal')).toHaveCount(3);
  await dienst('stumm', { stumm: true });
  try {
    await profil(b, { p_allergien: ['gluten'] });await a.click('text=Neu mischen');await expect.poll(async () => (await dok(h, 'app/plan')).version).toBe(2);expect(ohne(await gerichte(h), 'gluten')).toEqual([]);
    await profil(b, { p_allergien: ['gluten', 'soja'] });await a.click('[data-a=arch]');await a.click('[data-a=aw][data-v="1"]');await a.locator('.old').first().click();await a.click('text=Plan übernehmen');await expect(ok(a)).toBeHidden();
    await expect.poll(async () => (await dok(h, 'app/plan')).version).toBe(3);const ids = await gerichte(h);expect([...ohne(ids, 'gluten'), ...ohne(ids, 'soja')]).toEqual([]);
  } finally { await dienst('stumm', { stumm: false }) }
});
test('A9 Regeln nicht abrufbar: kein neuer Plan, der alte bleibt lesbar', async ({ browser }) => {
  const a = await person(browser, 'a'), h = await haushalt(a);await setze(a, h, 'app/plan', plan(['bolognese', 'dal']), 0);await expect(a.locator('.meal')).toHaveCount(2);
  await a.context().route('**/rpc/haushalt_regeln', r => r.abort());const vor = await dok(h, 'app/plan');
  for (const knopf of ['text=Neu mischen', '[data-a=swap]', '[data-a=rest]', '[data-a=dealmix]']) {
    if (!await a.locator(knopf).count()) continue;
    await a.locator(knopf).first().click();await expect(ok(a)).toContainText('Gerade geht kein neuer Plan');await zu(a);
  }
  await neuerPlan(a);await expect(ok(a)).toContainText('Gerade geht kein neuer Plan');await zu(a);await nav(a, 'Plan');
  await expect(a.locator('.meal')).toHaveCount(2);expect(await dok(h, 'app/plan')).toEqual(vor);
  // Auch nach dem Neuladen lesbar
  await a.reload();await expect(a.locator('.meal')).toHaveCount(2);
});
test('A9 unbekannte Allergie aus einer neueren Version: kein neuer Plan', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b', { profil: { p_allergien: ['lupine'] } }), h = await haushalt(a, b);
  await setze(a, h, 'app/plan', plan(['dal']), 0);await expect(a.locator('.meal')).toHaveCount(1);await expect(a.locator('main')).toContainText('Allergien nicht geprüft');
  await a.click('text=Neu mischen');await expect(ok(a)).toContainText('nicht kennt');
});
test('A10 neue Allergie von B markiert Gerichte bei A, Ersetzen lässt den Rest stehen', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b'), h = await haushalt(a, b);await setze(a, h, 'app/plan', plan(['bolognese', 'dal']), 0);
  await expect(a.locator('.meal')).toHaveCount(2);await expect(a.locator('.wn')).toHaveCount(0);
  await konto(b);await b.click('text=Profil ändern');await b.click('[data-a=k-alg][data-v=gluten]');await b.click('text=Profil speichern');await expect(b.locator('.kmeld')).toContainText('gespeichert');
  await expect(a.locator('.meal', { hasText: RBY.bolognese.n })).toContainText('Passt nicht');await expect(a.locator('.wn')).toHaveCount(1);
  await nav(a, 'Einkauf');await expect(a.locator('main')).toContainText('Ein Gericht passt nicht mehr');
  await a.click('text=Gericht ersetzen');await expect(a.locator('main')).not.toContainText('passt nicht mehr');
  await expect.poll(async () => (await gerichte(h))[0]).not.toBe('bolognese');const ids = await gerichte(h);expect(ids[1]).toBe('dal');expect(ohne(ids, 'gluten')).toEqual([]);
});

/* ---- A11, A12, A13 ---- */
test('A11 Haken erscheinen beim anderen binnen 3 Sekunden', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b'), h = await haushalt(a, b);await setze(a, h, 'app/plan', plan(['bolognese', 'dal']), 0);
  for (const p of [a, b]) await nav(p, 'Einkauf');const id = await haken(a).getAttribute('data-v'), bei = b.locator(`[data-a=chk][data-v=${id}]`);
  await haken(a).click();await expect(bei).toHaveAttribute('aria-checked', 'true', { timeout: 3000 });
  await bei.click();await expect(a.locator(`[data-a=chk][data-v=${id}]`)).toHaveAttribute('aria-checked', 'false', { timeout: 3000 });
  await a.fill('#ownn', '<img src=x onerror=alert(1)>');await a.click('text=Dazu');await expect(b.locator('.nm', { hasText: '<img src=x' })).toBeVisible({ timeout: 3000 });
});
test('Live-Verbindung bricht ab: Verpasstes kommt nach', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b'), h = await haushalt(a, b);await setze(a, h, 'app/plan', plan(['dal']), 0);await nav(b, 'Einkauf');
  await dienst('trennen', { stumm: true });await setze(a, h, 'items/own-x1', { k: 'own', id: 'x1', v: { n: 'Kaffee', on: false } });await dienst('stumm', { stumm: false });
  await expect(b.locator('.nm', { hasText: 'Kaffee' })).toBeVisible({ timeout: 25000 });
});
test('A12 ohne Verbindung gesetzte Haken überstehen Neuladen und werden dann gesendet', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b'), h = await haushalt(a, b);await setze(a, h, 'app/plan', plan(['bolognese', 'dal']), 0);
  for (const p of [a, b]) await nav(p, 'Einkauf');await trennen(a);const id = await haken(a).getAttribute('data-v');await haken(a).click();
  await expect(a.locator('#kopf')).toContainText('Eine Änderung wartet auf Verbindung');await a.reload();await nav(a, 'Einkauf');
  await expect(a.locator(`[data-a=chk][data-v=${id}]`)).toHaveAttribute('aria-checked', 'true');expect(await dok(h, 'items/chk-' + id)).toBeUndefined();
  await verbinden(a);await a.evaluate(() => dispatchEvent(new Event('online')));
  await expect(b.locator(`[data-a=chk][data-v=${id}]`)).toHaveAttribute('aria-checked', 'true', { timeout: 20000 });await expect(a.locator('#kopf span')).toBeEmpty();
});
test('A12 abgelehnte Änderung wird gemeldet und nicht als gespeichert gezeigt', async ({ browser }) => {
  const a = await person(browser, 'a'), h = await haushalt(a);await setze(a, h, 'app/plan', plan(['dal']), 0);await nav(a, 'Einkauf');
  await a.context().route('**/rpc/dokument_speichern', r => r.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, json: { code: 'P0001', message: 'zu_viele_dokumente', details: null, hint: null } }));
  await a.fill('#ownn', 'Kaffee');await a.click('text=Dazu');await expect(ok(a)).toContainText('Speicher eures Haushalts ist voll');await zu(a);await expect(a.locator('.nm', { hasText: 'Kaffee' })).toHaveCount(0);
});
test('A13 gleichzeitige Planänderung: neuer Stand, Hinweis, eigene Fassung bleibt greifbar', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b'), h = await haushalt(a, b);await setze(a, h, 'app/plan', plan(['bolognese', 'dal', 'chana']), 0);
  await expect(b.locator('.meal')).toHaveCount(3);await expect(a.locator('.meal')).toHaveCount(3);await trennen(a);
  await a.locator('[data-a=drop]').nth(0).click();await expect(a.locator('#kopf')).toContainText('wartet');
  await b.locator('[data-a=drop]').nth(1).click();await expect.poll(async () => (await dok(h, 'app/plan')).version).toBe(2);
  await verbinden(a);await a.evaluate(() => dispatchEvent(new Event('online')));
  await expect(a.locator('main')).toContainText('gleichzeitig geändert', { timeout: 20000 });expect(await gerichte(h)).toEqual(['bolognese', null, 'chana']);
  await expect(a.locator('.meal').nth(0)).toContainText(RBY.bolognese.n);await a.reload();await expect(a.locator('main')).toContainText('gleichzeitig geändert');
  await a.click('text=Meine Fassung nehmen');await expect(a.locator('main')).not.toContainText('gleichzeitig geändert');await expect.poll(() => gerichte(h)).toEqual([null, 'dal', 'chana']);
  await expect(b.locator('.meal').nth(0)).toContainText('Kein Kochen geplant');
});
test('A13 verlorene Antwort ist kein Konflikt', async ({ browser }) => {
  const a = await person(browser, 'a'), h = await haushalt(a);await setze(a, h, 'app/plan', plan(['bolognese', 'dal', 'chana']), 0);await expect(a.locator('.meal')).toHaveCount(3);
  // Die Änderung kommt an, die Antwort geht verloren, dann folgt gleich die nächste Änderung
  await a.context().route('**/rpc/dokument_speichern', async r => { await r.fetch();await r.abort() });
  await a.locator('[data-a=drop]').nth(0).click();await expect.poll(async () => (await dok(h, 'app/plan')).version).toBe(2);await a.locator('[data-a=drop]').nth(0).click();
  await a.context().unroute('**/rpc/dokument_speichern');await expect.poll(() => gerichte(h), { timeout: 15000 }).toEqual([null, null, 'chana']);await expect(a.locator('main')).not.toContainText('gleichzeitig geändert');
});

/* ---- A14, A15, A16 ---- */
test('A14 Übernahme nur nach Zustimmung, ohne Privates und ohne Duplikate', async ({ browser }) => {
  const P = plan(['bolognese', 'dal']), alt = plan(['gulasch'], { at: 1 }), priv = { allergies: ['nuss'], dislikes: ['lauch'], diet: 'alles', noPork: true, prof: { on: true, kcal: 2000, share: 40 } };
  P.s = { ...P.s, ...priv };const lokal = { S: { ...P.s, budget: 77 }, P, I: { 'own-k1': { k: 'own', id: 'k1', v: { n: 'Kaffee', on: false } }, 'chk-reis': { k: 'chk', id: 'reis', v: P.id } }, H: { [alt.id]: alt } };
  const a = await person(browser, 'a', { lokal });await konto(a);await a.click('text=Haushalt anlegen');await a.fill('#kan', 'Anna');await a.locator('#kf-anlegen .go').click();
  await titel(a, 'Daten von diesem Gerät übernehmen?');const [{ haushalt_id: h }] = await sql(`select haushalt_id from public.mitglieder where user_id = '${a.uid}'`), zahl = () => sql(`select pfad, version from public.dokumente where haushalt_id = '${h}' order by 1`);
  await a.click('text=Nicht übernehmen');await a.waitForTimeout(300);expect(await zahl()).toEqual([]);
  await a.click('text=In den Haushalt übernehmen');await a.locator('dialog .go').click();await expect(a.locator('.kmeld')).toContainText('Dein Stand ist jetzt im Haushalt');
  await expect.poll(async () => (await zahl()).length).toBe(5);const vor = await zahl();expect(JSON.stringify(await sql(`select inhalt from public.dokumente where haushalt_id = '${h}'`))).not.toMatch(/allergies|dislikes|diet|noPork|prof|kcal/);
  await setze(a, h, 'app/settings', { budget: 33 });
  await a.click('text=In den Haushalt übernehmen');await a.locator('dialog .go').click();await expect(a.locator('.kmeld')).toContainText('Es war schon alles');
  expect((await zahl()).map(x => x.pfad)).toEqual(vor.map(x => x.pfad));expect((await dok(h, 'app/settings')).inhalt.budget).toBe(33);
  expect(JSON.parse((await speicher(a)).wochentopf)).toEqual(lokal);
});
test('A14 beim Beitritt gilt der Stand des Haushalts, der lokale bleibt liegen', async ({ browser }) => {
  const lokal = { S: { budget: 77 }, P: plan(['dal']), I: {}, H: {} }, a = await person(browser, 'a'), b = await person(browser, 'b', { lokal }), h = await haushalt(a, b);
  await setze(a, h, 'app/plan', plan(['bolognese', 'gulasch']), 0);await expect(b.locator('.meal')).toHaveCount(2);await konto(b);await expect(b.locator('text=In den Haushalt übernehmen')).toHaveCount(0);
  await b.click('text=Haushalt verlassen');await b.click('[data-a=k-verlassen]');await expect(b.locator('.kmeld')).toContainText('verlassen');await zu(b);await expect(b.locator('.meal')).toHaveCount(1);
  expect(JSON.parse((await speicher(b)).wochentopf)).toEqual(lokal);
});
test('A15 Abmelden entfernt alles vom Gerät und warnt bei Ausstehendem', async ({ browser }) => {
  const a = await person(browser, 'a', { profil: { p_allergien: ['nuss'] }, lokal: { S: {}, P: plan(['dal']), I: {}, H: {} } }), h = await haushalt(a);await setze(a, h, 'app/plan', plan(['bolognese', 'chana']), 0);await nav(a, 'Einkauf');
  await expect(haken(a)).toBeVisible();await trennen(a);await haken(a).click();await expect(a.locator('#kopf')).toContainText('wartet');
  await konto(a);await a.click('text=Abmelden');await titel(a, 'Trotzdem abmelden?');expect(Object.keys(await speicher(a)).some(k => k.startsWith('wochentopf-offen'))).toBe(true);
  await a.click('text=Abmelden und verwerfen');await expect(ok(a)).toBeHidden();await expect(a.locator('#kopf button')).toHaveText('Anmelden');
  await expect(a.locator('.meal')).toHaveCount(1);expect(Object.keys(await speicher(a))).toEqual(['wochentopf']);
  await verbinden(a);await a.reload();await expect(a.locator('#kopf button')).toHaveText('Anmelden');await a.waitForTimeout(600);expect(await sql(`select 1 from public.dokumente where haushalt_id = '${h}' and pfad like 'items/%'`)).toEqual([]);
});
test('A15 zweites Fenster schreibt nach dem Abmelden nichts zurück', async ({ browser }) => {
  const a = await person(browser, 'a'), h = await haushalt(a);await setze(a, h, 'app/plan', plan(['bolognese']), 0);const zwei = await a.context().newPage();await zwei.goto('/');await expect(zwei.locator('.meal')).toHaveCount(1);
  await konto(a);await a.click('text=Abmelden');await expect(a.locator('#kopf button')).toHaveText('Anmelden');await expect(zwei.locator('#ktitel')).toHaveText('Du bist abgemeldet');
  await zwei.waitForTimeout(500);await zwei.close();expect(Object.keys(await speicher(a)).filter(k => k !== 'wochentopf')).toEqual([]);
});
test('A16 Mengen und Summen sind trotz eigener Kalorienziele gleich', async ({ browser }) => {
  const a = await person(browser, 'a', { profil: { p_ziele: { on: true, kcal: 3200, p: 0, c: 0, f: 0, share: 60 } } }), b = await person(browser, 'b'), h = await haushalt(a, b);await setze(a, h, 'app/plan', plan(['bolognese', 'dal', 'gulasch']), 0);
  await expect(a.locator('.meal').first()).toContainText('Deine Portion');await expect(b.locator('.meal')).toHaveCount(3);await expect(b.locator('.meal').first()).not.toContainText('Deine Portion');
  expect(await a.locator('.big').first().textContent()).toBe(await b.locator('.big').first().textContent());
  for (const p of [a, b]) await nav(p, 'Einkauf');expect(await a.locator('.lists').innerText()).toBe(await b.locator('.lists').innerText());
  for (const p of [a, b]) { await nav(p, 'Plan');await p.locator('[data-a=rec]').first().click() }
  expect(await a.locator('dialog .zt').innerText()).toBe(await b.locator('dialog .zt').innerText());
});

/* ---- Befunde aus QA und Security ---- */
test('Tippen und Live-Änderungen: Haken und Warnung erscheinen, Eingabe, Cursor und Fokus bleiben', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b'), h = await haushalt(a, b);await setze(a, h, 'app/plan', plan(['bolognese', 'dal']), 0);
  for (const p of [a, b]) await nav(p, 'Einkauf');await a.locator('#ownn').pressSequentially('Kaffee');await a.keyboard.press('ArrowLeft');await a.keyboard.press('ArrowLeft');
  const id = await haken(b).getAttribute('data-v'), bei = a.locator(`[data-a=chk][data-v=${id}]`);await haken(b).click();await expect(bei).toHaveAttribute('aria-checked', 'true', { timeout: 3000 });
  await profil(b, { p_allergien: ['gluten'] });await expect(a.locator('main')).toContainText('Ein Gericht passt nicht mehr', { timeout: 3000 });
  await expect(a.locator('#ownn')).toBeFocused();await expect(a.locator('#ownn')).toHaveValue('Kaffee');await a.keyboard.type('X');await expect(a.locator('#ownn')).toHaveValue('KaffXee');
  // Ohne Fokus bleibt der Text ebenfalls stehen, und nach dem Hinzufügen ist das Feld leer
  await a.locator('#ownn').blur();await b.locator(`[data-a=chk][data-v=${id}]`).click();await expect(bei).toHaveAttribute('aria-checked', 'false', { timeout: 3000 });await expect(a.locator('#ownn')).toHaveValue('KaffXee');
  await a.click('text=Dazu');await expect(a.locator('.nm', { hasText: 'KaffXee' })).toBeVisible();await expect(a.locator('#ownn')).toHaveValue('');
});
test('ohne Haushalt gelten die eigenen Allergien weiter, auch gleich nach dem Entfernen', async ({ browser }) => {
  const lokal = { S: {}, P: plan(['bolognese', 'dal', 'chana']), I: {}, H: {} };lokal.P.slots[0].lock = true;
  const a = await person(browser, 'a'), b = await person(browser, 'b', { lokal, profil: { p_allergien: ['gluten'], p_ernaehrungsform: 'veggie' } }), h = await haushalt(a, b);
  await dienst('rpc', { uid: a.uid, f: 'mitglied_entfernen', args: { p_haushalt: h, p_user: b.uid } });await b.reload();await titel(b, 'Du bist nicht mehr dabei');await zu(b);
  await expect(b.locator('.meal', { hasText: RBY.bolognese.n })).toContainText('Passt nicht zu deinen Angaben');
  const ids = async () => JSON.parse((await speicher(b)).wochentopf).P.slots.map(x => x.id), sicher = l => { expect(ohne(l, 'gluten')).toEqual([]);expect(l.every(i => RBY[i].veg)).toBe(true) };
  await b.click('text=Neu mischen');await expect(b.locator('.wn')).toHaveCount(0);sicher(await ids());
  await b.locator('[data-a=swap]').first().click();await expect(b.locator('dialog .alt').first()).toBeVisible();sicher(await b.locator('dialog .alt').evaluateAll(l => l.map(x => x.dataset.p)));await zu(b);
  await neuerPlan(b);await expect(b.locator('.big').first()).toBeVisible();sicher(await ids());
  // Profilangaben landen nicht im lokalen Stand
  expect((await speicher(b)).wochentopf).not.toContain('gluten');expect(JSON.parse((await speicher(b)).wochentopf).P.s.diet).toBe('alles');
  await b.context().route('**/rest/v1/profile*', r => r.abort());const vor = await ids();await b.click('text=Neu mischen');await expect(ok(b)).toContainText('aus deinem Profil nicht prüfen', { timeout: 15000 });await zu(b);expect(await ids()).toEqual(vor);
  await b.reload();await b.click('text=Neu mischen');await expect(ok(b)).toContainText('aus deinem Profil nicht prüfen', { timeout: 15000 });
});
test('auf github.io bleiben Konten aus, mit Meldung in der Konsole', async ({ browser }) => {
  const k = await browser.newContext(), p = await k.newPage(), log = [];p.on('console', m => log.push(m.text()));
  await k.route('**/*', async r => { const u = new URL(r.request().url());if (u.pathname.endsWith('konfig.js')) return r.fulfill({ contentType: 'text/javascript', body: `const KONFIG={url:'${DIENST}',schluessel:'sb_publishable_test'};` });const x = await r.fetch({ url: 'http://127.0.0.1:8123' + u.pathname });return r.fulfill({ response: x }) });
  await p.goto('http://name.github.io/');await expect(p.locator('main h1')).toBeVisible();await expect(p.locator('#kopf')).toHaveCount(0);expect(log.join()).toContain('github.io');await k.close();
});
test('viele kaputte Pläne blockieren „Frühere Pläne“ nicht', async ({ browser }) => {
  const a = await person(browser, 'a', { profil: { p_allergien: ['gluten'] } }), h = await haushalt(a), s = plan(['dal']).s, unpassend = Object.values(RBY).filter(r => r.al.includes('gluten')).map(r => r.i);
  const slots = `(select jsonb_agg(jsonb_build_object('d', '2026-12-0' || (1 + k % 7), 'id', (array[${unpassend.map(x => `'${x}'`)}])[1 + (n * 7 + k * (1 + n % 5)) % ${unpassend.length}])) from generate_series(1, 62) k)`;
  await dienst('admin', { sql: `insert into public.dokumente (haushalt_id, pfad, inhalt) select '${h}', 'plans/p' || n, jsonb_build_object('id', 'p' || n, 'at', n, 's', '${JSON.stringify(s)}'::jsonb || jsonb_build_object('portions', 1 + n % 6), 'have', '[]'::jsonb, 'slots', ${slots}) from generate_series(1, 60) n` });
  await setze(a, h, 'app/plan', plan(['dal']), 0);await a.reload();await expect(a.locator('[data-a=arch]')).toBeVisible();
  const dauer = w => a.evaluate(s => { const t = performance.now();document.querySelector(s).click();return performance.now() - t }, w);
  expect(await dauer('[data-a=arch]')).toBeLessThan(2500);await expect(a.locator('.old')).toHaveCount(10);expect(await a.locator('.old').first().locator('.mini svg').count()).toBeLessThanOrEqual(7);
  expect(await dauer('[data-a=as][data-v=preis]')).toBeLessThan(2500);await a.click('text=Weitere anzeigen');await expect(a.locator('.old')).toHaveCount(20);
});
test('Abneigung „constructor“ sperrt die Planung nicht', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b', { profil: { p_abneigungen: ['constructor', 'gibtsnicht'] } }), h = await haushalt(a, b);
  await nav(a, 'Start');await a.click('[data-a=next]');await expect(a.locator('main')).toContainText('Mag jemand nicht: nichts angegeben');await expect(a.locator('#fit')).toContainText('72 von 72');
  for (let i = 0; i < 2; i++) await a.click('[data-a=next]');await a.click('[data-a=make]');await expect.poll(() => dok(h, 'app/plan')).toBeTruthy();
});
test('entfernt bei offener, unberührter App: nach etwa einer Minute ist der Plan weg', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b'), h = await haushalt(a, b);await setze(a, h, 'app/plan', plan(['dal']), 0);await expect(b.locator('.meal')).toHaveCount(1);
  await b.clock.install();await b.reload();await expect(b.locator('.meal')).toHaveCount(1);await b.clock.runFor(4000);await verbunden(b);
  // Gezählt wird nur die kleine Minutenabfrage: Die vorgestellte Uhr lässt nebenbei auch Verbindungen ablaufen
  const abfragen = [];b.on('request', r => { if (r.url().includes('select=haushalt_id&user_id=')) abfragen.push(r.url()) });await b.clock.runFor(61000);await b.waitForTimeout(300);expect(abfragen.length).toBeLessThanOrEqual(2);expect(abfragen.length).toBeGreaterThan(0);
  await dienst('rpc', { uid: a.uid, f: 'mitglied_entfernen', args: { p_haushalt: h, p_user: b.uid } });await b.clock.runFor(61000);await titel(b, 'Du bist nicht mehr dabei');await expect(b.locator('.meal')).toHaveCount(0);
});
test('nach dem Abmelden bleibt nichts für die nächste Person: weder Adresse noch Angaben', async ({ browser }) => {
  const lokal = { S: { allergies: ['nuss'], dislikes: ['lauch'], diet: 'vegan', noPork: true, markets: ['lidl'] }, P: null, I: {}, H: {} }, a = await person(browser, 'a', { lokal });
  await konto(a);await a.click('text=Abmelden');await expect(ok(a)).toBeHidden();await konto(a);await expect(a.locator('#kmail')).toHaveValue('');await zu(a);
  const mail = adresse('b');await dienst('person', { email: mail });await anmelden(a, mail);await a.click('text=Profil ausfüllen');const an = a.locator('dialog [aria-pressed=true]');
  await expect(an).toHaveText(['Ich esse alles', 'Ohne Ziele']);await a.click('text=Angaben von diesem Gerät übernehmen');await expect(an).toHaveText(['Schalenfrüchte', 'Vegan', 'Kein Schwein', 'Lauch', 'Ohne Ziele']);
});
test('Schutzregeln aus _headers: Anmeldung, Haushalt und Live-Abgleich laufen ohne Verstoß', async ({ browser }) => {
  // Der Dienst liefert die App hier selbst aus, mit den Regeln als echtem Header
  expect(quelle('_headers')).toContain('connect-src \'self\' https://*.supabase.co wss://*.supabase.co;');
  const a = await person(browser, 'a'), h = await haushalt(a), mail = adresse('csp'), { id } = await dienst('person', { email: mail });await dienst('profil', { uid: id, args: {} });
  const { code } = await dienst('rpc', { uid: a.uid, f: 'einladung_erstellen', args: { p_haushalt: h } });await dienst('rpc', { uid: id, f: 'haushalt_beitreten', args: { p_code: code, p_anzeigename: 'Ben', p_einwilligung: true } });
  const b = await geraet(browser), verstoss = [];b.on('console', m => { if (/Content Security Policy/i.test(m.text())) verstoss.push(m.text()) });const r = await b.goto(DIENST + '/app/');expect(r.headers()['content-security-policy']).toContain("default-src 'none'");
  await anmelden(b, mail);await zu(b);await verbunden(b);await setze(a, h, 'app/plan', plan(['dal']), 0);await expect(b.locator('.meal')).toHaveCount(1, { timeout: 3000 });
  await nav(b, 'Angebote');await expect(b.locator('#or')).not.toContainText('nicht geladen');await konto(b);await b.click('text=Profil ändern');await b.click('text=Zurück');expect(verstoss).toEqual([]);
});
test('Anmeldung: zu viele Versuche und fehlende Verbindung werden verständlich gemeldet', async ({ browser }) => {
  const p = await geraet(browser), m = p.locator('.kmeld'), url = '**/auth/v1/token*';await konto(p);
  await p.route(url, r => r.fulfill({ status: 429, headers: { 'access-control-allow-origin': '*' }, json: { code: 429, error_code: 'over_request_rate_limit', msg: 'x' } }));await absenden(p, 'x@example.org', PASS);await expect(m).toContainText('zu viele Versuche');
  await p.unroute(url);await p.route(url, r => r.abort());await absenden(p, 'x@example.org', PASS);await expect(m).toContainText('keine Verbindung');
});
test('Anmelden: Warten ist sichtbar, nach Esc geht der Dialog nicht wieder auf', async ({ browser }) => {
  const p = await geraet(browser);let n = 0;await p.route('**/auth/v1/token*', async r => { n++;await new Promise(w => setTimeout(w, 800));await r.continue().catch(() => {}) });
  await konto(p);await absenden(p, 'x@example.org', PASS);const knopf = p.locator('#kf-mail .go');await expect(knopf).toHaveText('Wird geprüft …');await expect(knopf).toHaveAttribute('aria-disabled', 'true');
  await knopf.click({ force: true });await p.keyboard.press('Escape');await expect(ok(p)).toBeHidden();await p.waitForTimeout(1300);await expect(ok(p)).toBeHidden();expect(n).toBe(1);
  await konto(p);await titel(p, 'Anmelden');
});
test('eingelöster Einladungscode verschwindet bei offenem Dialog', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b');await haushalt(a);await konto(a);await a.click('[data-a=k-code]');const code = await a.locator('#kcode').textContent();
  await dienst('rpc', { uid: b.uid, f: 'haushalt_beitreten', args: { p_code: code, p_anzeigename: 'Ben', p_einwilligung: true } });
  await expect(a.locator('.kl').first()).toContainText('Ben');await expect(a.locator('#kcode')).toHaveCount(0);await expect(a.locator('[data-a=k-widerruf]')).toHaveCount(0);
});
test('Abbrechen schließt die Anmeldung, „Start“ führt im Haushalt nie auf die ausgeblendete Profilseite', async ({ browser }) => {
  const p = await geraet(browser);await konto(p);await p.click('text=Abbrechen');await p.waitForTimeout(300);await expect(ok(p)).toBeHidden();
  const a = await person(browser, 'a'), h = await haushalt(a);await setze(a, h, 'app/plan', plan(['dal']), 0);await expect(a.locator('.meal')).toHaveCount(1);for (let i = 0; i < 2; i++) await nav(a, 'Start');await expect(a.locator('#budget')).toBeVisible();
});
test('lange Wörter brechen um', async ({ browser }) => {
  const a = await person(browser, 'a'), h = await haushalt(a), lang = 'W'.repeat(60);await dienst('admin', { sql: `update public.haushalte set name = '${lang}' where id = '${h}'` });
  await setze(a, h, 'app/plan', plan(['dal']), 0);await setze(a, h, 'items/own-a', { k: 'own', id: 'a', v: { n: lang, on: false } });await a.reload();await nav(a, 'Einkauf');const zeile = a.locator('.it', { hasText: lang });await expect(zeile).toBeVisible();
  expect(await zeile.evaluate(e => [...e.children].every(c => c.scrollWidth <= c.clientWidth + 1 && c.getBoundingClientRect().right <= e.getBoundingClientRect().right + 1))).toBe(true);
  const dialog = () => a.locator('dialog').evaluate(e => e.scrollWidth - e.clientWidth);
  await konto(a);expect(await dialog()).toBeLessThanOrEqual(0);await a.click('text=Haushalt verlassen');expect(await dialog()).toBeLessThanOrEqual(0);
});
test('Pflichtprofil: Hinweis steht oben im Blick', async ({ browser }) => {
  const a = await person(browser, 'a', { profil: null });await konto(a);await a.click('text=Mit Code beitreten');const m = a.locator('.khin');await expect(m).toContainText('Fülle zuerst dein Profil aus');await expect(m).toBeInViewport();
});
test('Fokus nach Widerrufen', async ({ browser }) => {
  const a = await person(browser, 'a');await haushalt(a);await konto(a);await a.click('[data-a=k-code]');await a.locator('[data-a=k-widerruf]').click();await expect(a.locator('[data-a=k-code]')).toBeFocused();
});
test('zu strenge gemeinsame Angaben: verständlicher Text und ein Ausweg', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b'), h = await haushalt(a, b);await setze(a, h, 'app/plan', plan(['bolognese', 'dal']), 0);await expect(a.locator('.meal')).toHaveCount(2);
  await profil(b, { p_allergien: Object.keys(ALLERG), p_abneigungen: ['zwiebel', 'knoblauch', 'tomatendose', 'kartoffeln', 'reis', 'oel', 'olivenoel', 'salzpfeffer'] });
  await a.click('[data-a=ersetz]');await expect(ok(a)).toContainText('zusammen zu streng');await a.click('[data-a=unpassend]');await expect(ok(a)).toBeHidden();await expect(a.locator('.wn')).toHaveCount(0);await expect.poll(async () => (await gerichte(h))[0]).toBe(null);
  await nav(a, 'Start');await expect(a.locator('#fit')).toContainText('passt kein Rezept');await expect(a.locator('#fit')).not.toContainText('Lockere einen Filter');
});
test('Hinweis bleibt, solange die Regeln geprüft werden, auch über einem offenen Dialog', async ({ browser }) => {
  const a = await person(browser, 'a'), h = await haushalt(a);await setze(a, h, 'app/plan', plan(['bolognese', 'dal']), 0);await a.locator('[data-a=swap]').first().click();await expect(a.locator('dialog .alt').first()).toBeVisible();
  await a.context().route('**/rpc/haushalt_regeln', async r => { await new Promise(w => setTimeout(w, 5000));await r.continue() });await a.locator('dialog .alt').first().click();
  await a.waitForTimeout(4300);await expect(a.locator('dialog #toast')).toContainText('werden geprüft');await expect(ok(a)).toBeHidden({ timeout: 5000 });await expect(a.locator('#toast')).toBeEmpty();
});
test('Offline-Hinweis bleibt beim Scrollen sichtbar', async ({ browser }) => {
  const a = await person(browser, 'a'), h = await haushalt(a);await setze(a, h, 'app/plan', plan(['bolognese', 'dal', 'gulasch', 'chana']), 0);await nav(a, 'Einkauf');await trennen(a);await haken(a).click();
  await expect(a.locator('#kopf')).toContainText('wartet');await a.evaluate(() => scrollTo(0, document.body.scrollHeight));await expect(a.locator('#kopf span')).toBeInViewport();
});
test('„Meine Fassung nehmen“ prüft neue Allergien', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b'), h = await haushalt(a, b);await setze(a, h, 'app/plan', plan(['bolognese', 'dal', 'chana']), 0);await expect(a.locator('.meal')).toHaveCount(3);await expect(b.locator('.meal')).toHaveCount(3);
  await trennen(a);await a.locator('[data-a=drop]').nth(2).click();await b.locator('[data-a=drop]').nth(0).click();await expect.poll(async () => (await dok(h, 'app/plan')).version).toBe(2);
  await verbinden(a);await a.evaluate(() => dispatchEvent(new Event('online')));await expect(a.locator('main')).toContainText('gleichzeitig geändert', { timeout: 20000 });
  await dienst('stumm', { stumm: true });try { await profil(b, { p_allergien: ['gluten'] });await a.click('text=Meine Fassung nehmen');await expect.poll(async () => (await dok(h, 'app/plan')).version).toBe(3) } finally { await dienst('stumm', { stumm: false }) }
  const ids = await gerichte(h);expect(ids[0]).toBeTruthy();expect(ids[1]).toBe('dal');expect(ids[2]).toBe(null);expect(ohne(ids, 'gluten')).toEqual([]);
});

/* ---- Verschiedenes ---- */
test('Profil auf zwei Geräten geändert oder gelöscht: nichts wird still überschrieben', async ({ browser }) => {
  const a = await person(browser, 'a', { profil: { p_allergien: ['nuss'] } }), an = x => expect(a.locator(`[data-a=k-alg][data-v=${x}]`)).toHaveAttribute('aria-pressed', 'true');
  const stand = async () => (await sql(`select allergien from public.profile where user_id = '${a.uid}'`))[0]?.allergien;
  await konto(a);await a.click('text=Profil ändern');await a.click('[data-a=k-keine]');await profil(a, { p_allergien: ['nuss', 'ei'] });
  await a.click('text=Profil speichern');await expect(a.locator('.kmeld')).toContainText('auf einem anderen Gerät geändert');await titel(a, 'Mein Profil');await an('nuss');await an('ei');expect(await stand()).toEqual(['ei', 'nuss']);
  await a.click('[data-a=k-alg][data-v=soja]');await a.click('text=Profil speichern');await expect(a.locator('.kmeld')).toContainText('ist gespeichert');expect(await stand()).toEqual(['ei', 'nuss', 'soja']);
  await a.click('text=Profil ändern');await dienst('rpc', { uid: a.uid, f: 'profil_loeschen', args: {} });await a.click('[data-a=k-alg][data-v=milch]');await a.click('text=Profil speichern');
  await expect(a.locator('.kmeld')).toContainText('gelöscht');await expect(a.locator('#kok')).not.toBeChecked();expect(await stand()).toBeUndefined();
});
test('Abbruch durch gleichzeitige Änderung (40P01) wird von selbst wiederholt', async ({ browser }) => {
  const a = await person(browser, 'a', { profil: { p_allergien: ['nuss'] } });let n = 0;
  await a.context().route('**/rpc/profil_speichern', r => n++ ? r.continue() : r.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, json: { code: '40P01', message: 'deadlock detected', details: null, hint: null } }));
  await konto(a);await a.click('text=Profil ändern');await a.click('[data-a=k-alg][data-v=ei]');await a.click('text=Profil speichern');await expect(a.locator('.kmeld')).toContainText('ist gespeichert');expect(n).toBe(2);
});
test('gelöschte Einträge ohne Markierung verschwinden nach dem Verbinden, neu angelegte erscheinen', async ({ browser }) => {
  const a = await person(browser, 'a'), h = await haushalt(a), art = (n, v) => setze(a, h, 'items/own-' + n, v && { k: 'own', id: n, v: { n: v, on: false } }), zeile = t => a.locator('.nm', { hasText: t });
  const weg = () => dienst('admin', { sql: `delete from public.dokumente where haushalt_id = '${h}' and inhalt is null` });
  await setze(a, h, 'app/plan', plan(['dal']), 0);await art('x', 'Kaffee');await art('y', 'Honig');await nav(a, 'Einkauf');await expect(zeile('Kaffee')).toBeVisible();
  await a.close({ runBeforeUnload: false });const p = await a.context().newPage();await art('x', null);await weg();await p.goto('/');await p.click('nav >> text=Einkauf');
  await expect(p.locator('.nm', { hasText: 'Honig' })).toBeVisible();await expect(p.locator('.nm', { hasText: 'Kaffee' })).toHaveCount(0);await verbunden(p);
  // Verbunden: Löschung gesehen, Markierung aufgeräumt, dann beginnt die Zählung wieder bei 1
  await art('y', 'Honig 2');await art('y', null);await expect(p.locator('.nm', { hasText: 'Honig' })).toHaveCount(0);await weg();await art('y', 'Tee');await expect(p.locator('.nm', { hasText: 'Tee' })).toBeVisible({ timeout: 3000 });
});
test('manipulierte gemeinsame Daten landen nicht als HTML in der Seite', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b'), h = await haushalt(a, b), boese = '<img src=x onerror="window.boese=1">', p = plan(['dal']), alt = plan(['chana', 'gulasch'], { at: 1 });
  for (const x of [p, alt]) x.s = { ...x.s, portions: boese, budget: boese, markets: [boese, 'constructor', 'lidl'], apps: ['constructor'] };p.slots.push({ d: boese, id: 'dal' }, { d: '2026-12-28', id: 'constructor' });
  await setze(b, h, 'plans/' + alt.id, alt);await setze(b, h, 'items/own-z', { k: 'own', id: 'z', v: { n: { x: 1 }, on: true } });await setze(b, h, 'app/plan', p, 0);
  await expect(a.locator('.meal')).toHaveCount(1);await nav(a, 'Einkauf');await nav(a, 'Plan');await a.click('[data-a=arch]');await a.locator('.old').first().click();
  expect(await a.evaluate(() => window.boese)).toBeUndefined();expect(await a.locator('img').count()).toBe(0);
});
test('Sitzung am Server beendet: App meldet ab und räumt auf', async ({ browser }) => {
  const a = await person(browser, 'a'), h = await haushalt(a);await setze(a, h, 'app/plan', plan(['dal']), 0);await expect(a.locator('.meal')).toHaveCount(1);
  await a.evaluate(() => { const k = 'wochentopf-anmeldung', s = JSON.parse(localStorage[k]);s.expires_at = 1;s.refresh_token = 'ungueltig';localStorage[k] = JSON.stringify(s) });
  await a.reload();await titel(a, 'Du bist abgemeldet');expect(Object.keys(await speicher(a)).filter(k => k !== 'wochentopf')).toEqual([]);
});
test('Anmeldung nur mit der Tastatur, Dialog ist beschriftet', async ({ browser }) => {
  const mail = adresse('taste');await dienst('person', { email: mail });const p = await geraet(browser);await p.locator('#kopf button').focus();await p.keyboard.press('Enter');
  await expect(p.getByRole('dialog', { name: 'Anmelden' })).toBeVisible();await expect(p.locator('#ktitel')).toBeFocused();await p.keyboard.press('Tab');await expect(p.getByLabel('E-Mail-Adresse')).toBeFocused();
  await p.keyboard.type(mail);await p.keyboard.press('Tab');await expect(p.getByLabel('Passwort')).toBeFocused();await p.keyboard.type(PASS);await p.keyboard.press('Enter');
  await titel(p, 'Konto und Haushalt');await p.getByRole('button', { name: 'Profil ausfüllen' }).focus();await p.keyboard.press('Enter');await p.getByRole('button', { name: 'Gluten' }).focus();await p.keyboard.press('Space');
  await expect(p.getByRole('button', { name: 'Gluten' })).toBeFocused();await expect(p.getByRole('button', { name: 'Gluten' })).toHaveAttribute('aria-pressed', 'true');
});

test('Ziele im Konto rechnen Kalorien und Makros um; Bewertungen gelten für den Haushalt', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b');await konto(a);await a.click('[data-a=k-profil]');await a.click('dialog >> text=Mit Zielen');await a.click('dialog >> text=Eiweißreich');await a.fill('#kz_kcal', '2000');
  expect([await a.inputValue('#kz_p'), await a.inputValue('#kz_c'), await a.inputValue('#kz_f')]).toEqual(['150', '200', '67']);await a.fill('#kz_f', '80');await expect(a.locator('#kz_kcal')).toHaveValue(String(150 * 4 + 200 * 4 + 80 * 9));
  await a.click('#kf-profil .go');await titel(a, 'Konto und Haushalt');const [z] = await sql(`select ziele from public.profile where user_id = '${a.uid}'`);expect(z.ziele).toMatchObject({ on: true, kcal: 2120, p: 150, c: 200, f: 80, v: 'eig' });await zu(a);
  const h = await haushalt(a, b);await setze(a, h, 'app/plan', plan(['dal', 'bolognese']), 0);await a.locator('.meal [data-a=rec]').first().click();await a.click('dialog [data-a=bew][data-v="1"]');await expect(a.locator('dialog')).toContainText('gilt für euren Haushalt');
  await expect.poll(async () => (await dok(h, 'items/bew-dal'))?.inhalt.v).toBe(1);await nav(b, 'Rezepte');await expect(b.locator('[data-a=rf]', { hasText: 'Gern wieder' })).toBeVisible();
});

test('Kinder im Haushalt: anlegen, Allergie gilt für alle, abwählen, ändern, löschen', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b'), h = await haushalt(a, b), m = a.locator('.kmeld');await setze(a, h, 'app/plan', plan(['bolognese', 'dal']), 0);await expect(b.locator('.meal')).toHaveCount(2);
  await konto(a);await a.click('text=Kind anlegen');await titel(a, 'Kind anlegen');await a.click('#kf-kind .go');await expect(m).toContainText('Wie heißt das Kind');await a.fill('#kkn', 'Mia <b>');await a.click('#kf-kind .go');await expect(m).toContainText('Wähle das Alter');
  await a.click('dialog >> text=Unter 1 Jahr');await expect(ok(a)).toContainText('nichts für Babys');await a.click('dialog >> text=1 bis 3 Jahre');await a.click('#kf-kind .go');await expect(m).toContainText('Hat das Kind Allergien');await a.click('dialog >> text=Gluten');await a.click('#kf-kind .go');await expect(m).toContainText('Einwilligung');await expect(a.locator('#kkn')).toHaveValue('Mia <b>');
  await a.check('#kok');await a.click('#kf-kind .go');await titel(a, 'Konto und Haushalt');await expect(ok(a)).toContainText('Mia <b>');await expect(ok(a)).toContainText('1 bis 3 Jahre, Allergien: Gluten');await zu(a);
  await expect(b.locator('main')).toContainText('Passt nicht zu euren Angaben', { timeout: 5000 });
  await nav(b, 'Start');await expect(b.locator('[data-a=kid]')).toHaveText('Mia <b>');await expect(b.locator('main')).toContainText('Zusammen etwa 2,5 normale Portionen');await b.click('text=Nächste Woche');while (await b.locator('[data-a=next]').count()) await b.click('[data-a=next]');await b.click('[data-a=make]');
  await expect(b.locator('main')).toContainText('für 2 Erwachsene und 1 Kind');await expect.poll(async () => (await dok(h, 'app/plan')).inhalt.s.kinder).toEqual({ klein: 1 });const p = (await dok(h, 'app/plan')).inhalt;expect(JSON.stringify(p)).not.toContain('Mia');expect(ohne(p.slots.map(x => x.id), 'gluten')).toEqual([]);
  await nav(b, 'Start');await b.click('[data-a=kid]');await expect(b.locator('main')).not.toContainText('Zusammen etwa');
  await konto(b);await b.click('[aria-label="Mia <b> ändern"]');await b.click('dialog >> text=Keine');await b.click('dialog >> text=4 bis 6 Jahre');await b.click('#kf-kind .go');await expect(ok(b)).toContainText('4 bis 6 Jahre, keine Allergien');
  await konto(a);await expect(ok(a)).toContainText('4 bis 6 Jahre, keine Allergien');await a.click('[aria-label="Mia <b> ändern"]');await a.click('dialog >> text=Löschen');await a.click('[data-a=k-kindweg]');await expect(ok(a)).toContainText('Kinder brauchen kein Konto');expect(await sql(`select 1 from public.kinder where haushalt_id = '${h}'`)).toEqual([]);
});

test('Kind kommt dazu: laufender Plan bietet neue Mengen an; nach dem Abmelden steht nichts mehr im Dialog', async ({ browser }) => {
  const a = await person(browser, 'a'), h = await haushalt(a);await setze(a, h, 'app/plan', plan(['dal', 'bolognese'], { s: { ...plan(['dal']).s, portions: 1 } }), 0);await expect(a.locator('.meal')).toHaveCount(2);await expect(a.locator('[data-a=esserneu]')).toHaveCount(0);
  const id = crypto.randomUUID();await dienst('rpc', { uid: a.uid, f: 'kind_speichern', args: { p_haushalt: h, p_id: id, p_name: 'Mia', p_gruppe: 'schule', p_allergien: [], p_abneigungen: [], p_einwilligung: true, p_version: 0 } });
  await expect(a.locator('main')).toContainText('Jetzt müsste er für 1 Erwachsenen und 1 Kind reichen', { timeout: 5000 });await a.click('[data-a=esserneu]');await expect(a.locator('[data-a=esserneu]')).toHaveCount(0);await expect.poll(async () => (await dok(h, 'app/plan')).inhalt.s.kinder).toEqual({ schule: 1 });
  await konto(a);await expect(ok(a)).toContainText('Mia');await a.click('text=Abmelden');await expect(ok(a)).toBeHidden();await expect(a.locator('#toast')).toHaveText('Du bist abgemeldet.');expect(await a.evaluate(() => document.documentElement.outerHTML.includes('Mia'))).toBe(false);
});
test('Zutaten-Allergie: B wählt Aubergine und Tomaten im Profil, A plant ohne sie', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b'), h = await haushalt(a, b);
  await konto(b);await b.click('text=Profil ändern');await b.fill('#kqa', 'auberg');await b.click('#kqal >> text=Aubergine');await b.fill('#kqa', 'tomat');await b.click('#kqal >> text=Tomaten');await b.click('text=Profil speichern');await expect(b.locator('.kmeld')).toContainText('gespeichert');
  expect((await sql(`select allergien from public.profile where user_id = '${b.uid}'`))[0].allergien.length).toBe(2);
  await neuerPlan(a);await expect(a.locator('.big').first()).toBeVisible();await expect.poll(() => dok(h, 'app/plan')).toBeTruthy();
  await nav(a, 'Einkauf');await expect(a.locator('main')).not.toContainText(/Aubergine|omaten(?!suppe)|Passata/);
});
test('Mengen nach Zielen: erst mit Schalter im Profil, dann für alle gleich und live', async ({ browser }) => {
  const a = await person(browser, 'a', { profil: { p_ziele: { on: true, kcal: 1850, p: 0, c: 0, f: 0, share: 40 } } }), b = await person(browser, 'b', { profil: { p_ziele: { on: true, kcal: 1400, p: 0, c: 0, f: 0, share: 40, teilen: true } } }), h = await haushalt(a, b);await setze(a, h, 'app/plan', plan(['dal']), 0);
  await expect(a.locator('.meal')).toHaveCount(1);await expect(a.locator('main')).toContainText('nach euren Tageszielen');await a.locator('[data-a=rec]').first().click();const vor = await a.locator('dialog .zt').innerText();await a.keyboard.press('Escape');
  await konto(a);await a.click('text=Profil ändern');await a.click('text=Nach meinem Ziel');await expect(a.locator('dialog')).toContainText('Kalorienziel lässt sich daraus oft ausrechnen');await a.click('text=Profil speichern');await expect(a.locator('.kmeld')).toContainText('gespeichert');await a.keyboard.press('Escape');
  for (const p of [a, b]) await p.locator('[data-a=rec]').first().click();await expect(a.locator('dialog .zt')).not.toHaveText(vor, { useInnerText: true });expect(await a.locator('dialog .zt').innerText()).toBe(await b.locator('dialog .zt').innerText());
  await expect(a.locator('#topfg')).toContainText('59 %');await expect(b.locator('#topfg')).toContainText('41 %');
  expect(JSON.stringify(await sql(`select inhalt from public.dokumente where haushalt_id = '${h}'`))).not.toMatch(/mengen|kcal|1850/);
});
test('Datenschutzhinweis: ohne Konto, beim Anmelden und im Formular, Eingaben bleiben', async ({ browser }) => {
  const p = await geraet(browser);await p.click('.fuss button');await titel(p, 'Datenschutz');await expect(p.locator('dialog')).toContainText('Frankfurt');await zu(p);
  await konto(p);await p.click('dialog [data-a=k-ds]');await p.click('dialog button:text-is("Zurück")');await titel(p, 'Anmelden');await zu(p);
  const a = await person(browser, 'a', { profil: null });await konto(a);await a.click('text=Profil ausfüllen');await a.click('[data-a=k-alg][data-v=nuss]');await a.click('dialog [data-a=k-ds]');await a.click('dialog button:text-is("Zurück")');await expect(a.locator('[data-a=k-alg][data-v=nuss]')).toHaveAttribute('aria-pressed', 'true');
});
test('Daten herunterladen: eigene Angaben und Haushalt, keine fremden Profile', async ({ browser }) => {
  const a = await person(browser, 'a', { profil: { p_allergien: ['nuss'] } }), b = await person(browser, 'b', { profil: { p_allergien: ['ei'] } }), h = await haushalt(a, b);await setze(a, h, 'app/plan', plan(['dal']), 0);
  await konto(a);const [d] = await Promise.all([a.waitForEvent('download'), a.click('text=Daten herunterladen')]);expect(d.suggestedFilename()).toMatch(/^wochentopf-daten-[\d-]+\.json$/);const t = require('fs').readFileSync(await d.path(), 'utf8'), x = JSON.parse(t);
  expect(x.konto.email).toBe(a.mail);expect(x.profil.allergien).toEqual(['nuss']);expect(x.haushalt.mitglieder.map(m => m.anzeigename)).toEqual(['Anna', 'Ben']);expect(x.haushalt.dokumente[0].inhalt.slots[0].id).toBe('dal');expect(t).not.toContain('"ei"');expect(t).not.toContain(b.mail);expect(t).not.toContain(b.uid);await expect(a.locator('.kmeld')).toContainText('heruntergeladen');
});
test('Konto löschen: Passwort nötig, danach ist alles weg, die anderen machen weiter', async ({ browser }) => {
  const lokal = { S: { budget: 77 }, P: null, I: {}, H: {} }, a = await person(browser, 'a', { lokal }), b = await person(browser, 'b'), h = await haushalt(a, b);await setze(a, h, 'app/plan', plan(['dal']), 0);
  await konto(a);await a.click('text=Konto löschen');await expect(a.locator('dialog')).toContainText('bleiben für die anderen');await a.click('#kf-weg .go');await expect(a.locator('.kmeld')).toContainText('Gib dein Passwort ein');
  await a.fill('#kalt', 'falsch');await a.click('#kf-weg .go');await expect(a.locator('.kmeld')).toContainText('stimmt nicht');expect(await sql(`select 1 from auth.users where id = '${a.uid}'`)).toHaveLength(1);
  await a.fill('#kalt', PASS);await a.click('#kf-weg .go');await expect(a.locator('dialog')).toBeHidden();await expect(a.locator('#toast')).toContainText('gelöscht');await expect(a.locator('#kopf button')).toHaveText('Anmelden');
  expect(await sql(`select 1 from auth.users where id = '${a.uid}'`)).toHaveLength(0);expect(Object.keys(await speicher(a))).toEqual(['wochentopf']);await a.reload();await expect(a.locator('#kopf button')).toHaveText('Anmelden');
  await expect(b.locator('.meal')).toHaveCount(1);await konto(b);await expect(b.locator('dialog')).toContainText('verwaltet den Haushalt');
  await b.click('text=Konto löschen');await expect(b.locator('dialog')).toContainText('allein in deinem Haushalt');await b.fill('#kalt', PASS);await b.check('#klok');await b.click('#kf-weg .go');await expect(b.locator('#kopf button')).toHaveText('Anmelden');expect(await sql(`select 1 from public.haushalte where id = '${h}'`)).toHaveLength(0);expect(Object.keys(await speicher(b))).toEqual([]);
});
test('Löschen und Verlassen: tritt inzwischen jemand aus, wird der Haushalt nicht ohne passende Warnung gelöscht', async ({ browser }) => {
  for (const [knopf, los, text] of [['Konto löschen', '#kf-weg .go', 'allein in deinem Haushalt'], ['Haushalt verlassen', '[data-a=k-verlassen]', 'allein in diesem Haushalt']]) {
    const a = await person(browser, 'a'), b = await person(browser, 'b'), h = await haushalt(a, b);await konto(a);await a.click(`dialog >> text=${knopf}`);await expect(a.locator('dialog')).toContainText(/für die anderen/i);
    await dienst('rpc', { uid: b.uid, f: 'haushalt_verlassen', args: { p_haushalt: h } });await a.waitForTimeout(800);if (knopf === 'Konto löschen') await a.fill('#kalt', PASS);await a.click(los);
    await expect(a.locator('.kmeld')).toContainText('Inzwischen bist du allein');await expect(a.locator('dialog')).toContainText(text);expect(await sql(`select 1 from public.haushalte where id = '${h}'`)).toHaveLength(1);expect(await sql(`select 1 from auth.users where id = '${a.uid}'`)).toHaveLength(1);
  }
});
test('Konto löschen: geht nur die Antwort verloren, wird das Gerät trotzdem geleert', async ({ browser }) => {
  const a = await person(browser, 'a'), h = await haushalt(a);await a.context().route('**/rpc/konto_loeschen', async r => { await r.fetch();await r.abort() });
  await konto(a);await a.click('text=Konto löschen');await a.fill('#kalt', PASS);await a.click('#kf-weg .go');await expect(a.locator('#kopf button')).toHaveText('Anmelden');expect(await sql(`select 1 from public.haushalte where id = '${h}'`)).toHaveLength(0);expect(JSON.stringify(await speicher(a))).not.toContain(a.mail);
});
const registriere = async (p, mail, pass = PASS) => { await p.fill('#kmail', mail);await p.fill('#kneu', pass);await p.fill('#kneu2', pass);await p.click('#kf-neu .go') };
test('Einladungslink in den Haushalt: registrieren, Profil, beitreten; zweites Mal gilt er nicht', async ({ browser }) => {
  const a = await person(browser, 'a'), h = await haushalt(a);await setze(a, h, 'app/plan', plan(['dal']), 0);await konto(a);await a.click('text=Einladungslink erstellen');const link = await a.locator('#hauslink').textContent();expect(link).toMatch(/^http:\/\/[^#]+\/#einladung=[0-9A-Z-]{14}$/);await expect(a.locator('[data-a=k-kontolink]')).toHaveCount(0);
  const p = await geraet(browser), mail = adresse('neu');await p.evaluate(l => { location.hash = new URL(l).hash }, link);await titel(p, 'Konto anlegen');expect(await p.evaluate(() => location.hash)).toBe('');await expect(p.locator('dialog')).toContainText('in einen Haushalt eingeladen');
  await registriere(p, 'quatsch');await expect(p.locator('.kmeld')).toContainText('nicht nach einer E-Mail');await registriere(p, mail, 'kurz');await expect(p.locator('.kmeld')).toContainText('mindestens 10');await registriere(p, a.mail);await expect(p.locator('.kmeld')).toContainText('schon ein Konto');
  await p.click('dialog [data-a=k-ds]');await p.click('dialog button:text-is("Zurück")');await registriere(p, mail);await titel(p, 'Mein Profil');await expect(p.locator('dialog')).toContainText('dem Haushalt beitreten');await p.click('[data-a=k-alg][data-v=nuss]');await p.check('#kok');await p.click('#kf-profil .go');
  await titel(p, 'Einem Haushalt beitreten');await expect(p.locator('dialog')).toContainText('Anna lädt dich in den Haushalt „Zuhause“ ein');expect(link).toContain(await p.inputValue('#kec'));await p.fill('#kan', 'Neu');await p.check('#kok');await p.click('#kf-beitreten .go');await expect(p.locator('.kmeld')).toContainText('Willkommen');await zu(p);await expect(p.locator('.meal')).toHaveCount(1);expect(Object.keys(await speicher(p))).not.toContain('wochentopf-einladung');
  const q = await geraet(browser);await q.evaluate(l => { location.hash = new URL(l).hash }, link);await registriere(q, adresse('zweit'));await expect(q.locator('.kmeld')).toContainText('gilt nicht mehr');
});
test('Betreiber: Link für Freunde, eigener Haushalt, eigene Leute einladen', async ({ browser }) => {
  const a = await person(browser, 'a');await dienst('betreiber', { uid: a.uid });await konto(a);await a.click('text=Link für Freunde erstellen');const link = await a.locator('#kontolink').textContent();await expect(a.locator('[data-a=k-kontoweg]')).toHaveCount(1);
  const p = await geraet(browser);await p.goto('/' + new URL(link).hash);await p.reload();await konto(p);await expect(p.locator('dialog')).toContainText('Anmelden');await zu(p);await p.evaluate(l => { location.hash = new URL(l).hash }, link);await titel(p, 'Konto anlegen');await expect(p.locator('dialog')).toContainText('eigenen Haushalt');
  await dienst('registrierung', { an: false });try { await registriere(p, adresse('f'));await expect(p.locator('.kmeld')).toContainText('noch nicht freigeschaltet') } finally { await dienst('registrierung', { an: true }) }
  await registriere(p, adresse('f'));await titel(p, 'Mein Profil');await p.click('[data-a=k-keine]');await p.check('#kok');await p.click('#kf-profil .go');await titel(p, 'Haushalt anlegen');await p.fill('#kan', 'Freund');await p.click('#kf-anlegen .go');await expect(p.locator('dialog')).toContainText('verwaltet den Haushalt');
  await expect(p.locator('[data-a=k-kontolink]')).toHaveCount(0);await p.click('text=Einladungslink erstellen');await expect(p.locator('#hauslink')).toContainText('#einladung=');expect(await sql(`select 1 from public.haushalte h join public.mitglieder m on m.haushalt_id = h.id where m.anzeigename = 'Freund' and m.user_id = '${a.uid}'`)).toHaveLength(0);
});
test('Einladungslink mit bestehendem Konto: führt zum Beitritt, im Haushalt nur ein Hinweis', async ({ browser }) => {
  const a = await person(browser, 'a'), h = await haushalt(a), { code } = await dienst('rpc', { uid: a.uid, f: 'einladung_erstellen', args: { p_haushalt: h } });
  const b = await person(browser, 'b');await b.evaluate(c => { location.hash = 'einladung=' + c }, code);await titel(b, 'Einem Haushalt beitreten');expect(await b.inputValue('#kec')).toBe(code);await b.keyboard.press('Escape');await konto(b);await expect(b.locator('dialog')).toContainText('Du hast eine Einladung');await b.keyboard.press('Escape');
  await a.evaluate(c => { location.hash = 'einladung=' + c }, code);await titel(a, 'Du bist schon in einem Haushalt');await zu(a);
  const { id } = await dienst('person', { email: adresse('c') }), m = (await sql(`select email from auth.users where id = '${id}'`))[0].email;await dienst('profil', { uid: id, args: {} });const c = await geraet(browser);await c.evaluate(x => { location.hash = 'einladung=' + x }, code);await c.click('text=Ich habe schon eins');await absenden(c, m, PASS);await titel(c, 'Einem Haushalt beitreten');
    const g = await person(browser, 'g', { profil: null });await konto(g);await g.click('text=Profil ausfüllen');await g.click('[data-a=k-alg][data-v=nuss]');await g.evaluate(x => { location.hash = 'einladung=' + x }, code);await expect(g.locator('#toast')).toContainText('Einladung gemerkt');await expect(g.locator('[data-a=k-alg][data-v=nuss]')).toHaveAttribute('aria-pressed', 'true');await g.click('dialog button:text-is("Zurück")');await expect(g.locator('dialog')).toContainText('Du hast eine Einladung');await g.click('text=Abmelden');await expect(g.locator('dialog')).toBeHidden();expect(Object.keys(await speicher(g))).not.toContain('wochentopf-einladung');
  const d = await geraet(browser);await d.evaluate(() => { location.hash = 'einladung=<img src=x>' });await d.waitForTimeout(200);await expect(d.locator('dialog')).toBeHidden();
});

/* ---- Eigene Rezepte und Zutaten ---- */
const zutatAnlegen = async (p, name, { al, mit, tabelle } = {}) => { const d = p.locator('dialog');await p.fill('#rq', name);await p.click('[data-a=znew]');await expect(d.locator('h2')).toHaveText('Eigene Zutat');await expect(p.locator('#zn')).toHaveValue(name);
  if (al) await p.click(`[data-a=zal][data-v=${al}]`);else await p.click('[data-a=zkeine]');await p.click('[data-a=zart][data-v=""]');
  if (mit) { await p.fill('#zq', mit[0]);await p.click(`[data-a=zmit][data-v=${mit[1]}]`) } else await p.click('[data-a=znix]');
  if (tabelle) { await p.fill('#zb', tabelle);await p.locator('[data-a=zbls]').first().click();await expect(p.locator('#zk')).not.toHaveValue('') } else for (const [f, v] of [['zk', '40'], ['zp', '4,5'], ['zc', '3'], ['zf', '0,3']]) await p.fill('#' + f, v);
  await p.fill('#zpa', '500');await p.fill('#zpr', '1,99');await p.click('[data-a=zre][data-v="0"]');await p.click('[data-a=zspeich]') };
test('Eigenes Rezept mit eigener Zutat: anlegen, im Haushalt sehen, planen, ändern, löschen', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b', { profil: { p_allergien: ['z_paprika'] } }), h = await haushalt(a, b), d = a.locator('dialog');await nav(a, 'Rezepte');await a.click('[data-a=rneu]');
  await a.click('[data-a=rspeich]');await expect(a.locator('#efm')).toContainText('Gib dem Rezept einen Namen');await a.fill('#rn', 'Omas <b>Rosenkohl</b>');await a.click('[data-a=rart][data-v=wa]');await a.click('[data-a=rart][data-v=de]');await a.fill('#rt', '35');await a.fill('#rp', '4');
  await a.fill('#rq', 'kartoffeln');await a.click('[data-a=rzu][data-v=kartoffeln]');await a.fill('#rm0', '600');await zutatAnlegen(a, 'Rosenkohl', { tabelle: 'rosenkohl roh' });await expect(d.locator('h2')).toHaveText('Eigenes Rezept');await expect(a.locator('#rn')).toHaveValue('Omas <b>Rosenkohl</b>');await expect(a.locator('#rm0')).toHaveValue('600');await a.fill('#rm1', '500');
  // Aus Versehen geschlossen: Der Entwurf bleibt
  await a.keyboard.press('Escape');await a.click('text=Entwurf weiterschreiben');await expect(a.locator('#rm1')).toHaveValue('500');await a.fill('#rs', '1. Alles putzen.\n\n2. 20 Minuten <i>braten</i>.');await a.click('[data-a=rspeich]');
  await expect(d).toContainText('Omas ‹b›Rosenkohl‹/b›');await expect(d).toContainText('für 4 Portionen geschrieben');await expect(d.locator('ol li')).toHaveText(['Alles putzen.', '20 Minuten ‹i›braten‹/i›.']);await expect(d).toContainText('Rosenkohl250 g');await zu(a);
  await nav(b, 'Rezepte');await b.click('[data-a=rf][data-v=eigen]');await expect(b.locator('.meal')).toHaveCount(1, { timeout: 10000 });await expect(b.locator('.meal')).toContainText('Euer Rezept');
  const pfad = (await sql(`select pfad, inhalt from public.dokumente where haushalt_id = '${h}' and pfad like 'rezepte/%'`))[0], id = pfad.pfad.slice(8);expect(pfad.inhalt.z.kartoffeln).toBe(300);
  // Im Plan, auch nach dem Neuladen und für die andere Person
  await setze(a, h, 'app/plan', { ...plan([id, 'dal', id]), id: 'eigen1' }, (await dok(h, 'app/plan'))?.version || 0);for (const p of [a, b]) { await p.reload();await verbunden(p);await nav(p, 'Plan');await expect(p.locator('.meal h3').first()).toHaveText('Omas ‹b›Rosenkohl‹/b›') }await nav(b, 'Einkauf');await expect(b.locator('main')).toContainText('Rosenkohl');
  // b fügt eine Zutat hinzu, die Paprika enthält. Das passt nicht mehr zu b.
  await nav(b, 'Rezepte');await b.click(`[data-a=rec][data-v="${id}"]`);await b.click('[data-a=rbearb]');await zutatAnlegen(b, 'Würzmischung', { mit: ['paprikap', 'paprikapulver'] });await b.fill('#rm2', '4');await b.click('[data-a=rspeich]');await expect(b.locator('dialog')).toContainText('Passt nicht zu den Allergien');await zu(b);
  await nav(a, 'Plan');await expect(a.locator('main')).toContainText('3 Gerichte passen nicht mehr', { timeout: 10000 });await nav(a, 'Rezepte');await a.click('[data-a=rf][data-v=fit]');await expect(a.locator(`[data-v="${id}"]`)).toHaveCount(0);
  // Löschen: weg aus der Liste, im Plan noch lesbar
  await a.click('[data-a=rf][data-v=eigen]');await a.click(`[data-a=rec][data-v="${id}"]`);await a.click('[data-a=rbearb]');await a.click('[data-a=rloe]');await a.click('text=Wirklich löschen?');await expect(d).toBeHidden();await expect(a.locator('.meal')).toHaveCount(0);await nav(a, 'Plan');await expect(a.locator('.meal h3').first()).toContainText('Omas');
  await nav(a, 'Rezepte');await a.click('[data-a=zliste]');await expect(d).toContainText('in keinem Rezept');await a.locator('[data-a=zloe]').first().click();await expect(d.locator('.of')).toHaveCount(1);
});
test('Zutat fragt nach, wenn der Name nach einem Allergen klingt, und verlangt alle Antworten', async ({ browser }) => {
  const a = await person(browser, 'a');await haushalt(a);await nav(a, 'Rezepte');await a.click('[data-a=zliste]');await a.click('[data-a=znew]');const m = a.locator('#efm');
  await a.fill('#zn', 'Erdnusssauce');await a.click('[data-a=zspeich]');await expect(m).toContainText('Allergene');await a.click('[data-a=zkeine]');await a.click('[data-a=zspeich]');await expect(m).toContainText('pflanzlich oder tierisch');await a.click('[data-a=zart][data-v=""]');await a.click('[data-a=zspeich]');await expect(m).toContainText('enthaltene Zutaten');await a.click('[data-a=znix]');
  for (const [f, v] of [['zk', '300'], ['zp', '10'], ['zc', '60'], ['zf', '40'], ['zpa', '250'], ['zpr', '2,49']]) await a.fill('#' + f, v);await a.click('[data-a=zre][data-v="3"]');await a.click('[data-a=zspeich]');await expect(m).toContainText('mehr als 100 g');await a.fill('#zf', '20');await a.click('[data-a=zspeich]');await expect(m).toContainText('klingt nach Erdnuss');
  await a.click('[data-a=zal][data-v=erdnuss]');await a.click('[data-a=zspeich]');await expect(a.locator('dialog')).toContainText('enthält Erdnuss');
});
test('Weißwein: Regal Getränke, Rückfrage zu Alkohol, passt dann nicht bei Unverträglichkeit', async ({ browser }) => {
  const a = await person(browser, 'a', { profil: { p_allergien: ['alkohol'] } }), h = await haushalt(a), d = a.locator('dialog');await nav(a, 'Rezepte');await a.click('[data-a=zliste]');await a.click('[data-a=znew]');await a.fill('#zn', 'Weißwein');await a.fill('#zb', 'weißwein');await a.locator('[data-a=zbls]').first().click();await a.click('[data-a=zkeine]');await a.click('[data-a=zart][data-v=""]');await a.click('[data-a=znix]');await a.click('[data-a=zu][data-v=ml]');await a.fill('#zpa', '750');await a.fill('#zpr', '2,99');await a.click('[data-a=zre][data-v="7"]');
  await a.click('[data-a=zspeich]');await expect(a.locator('#efm')).toContainText('klingt nach Alkohol');await a.click('[data-a=zal][data-v=alkohol]');await a.click('[data-a=zspeich]');await expect(d).toContainText('enthält Alkohol');const w = (await sql(`select pfad, inhalt from public.dokumente where haushalt_id = '${h}' and pfad like 'zutaten/%'`))[0];expect(w.inhalt.a).toBe(7);
  await setze(a, h, 'rezepte/e-risotto', { n: 'Weißweinrisotto', k: 'it', t: 30, p: 2, z: { risotto: 200, [w.pfad.slice(8)]: 100 }, s: ['Rühren.'] }, 0);await zu(a);await a.click('[data-a=rec][data-v=e-risotto]');await expect(d).toContainText('Passt nicht zu den Allergien');await expect(d).toContainText('Enthält typischerweise: Alkohol');
});
test('Rezept der App abwandeln, das Original bleibt', async ({ browser }) => {
  const a = await person(browser, 'a'), h = await haushalt(a);await nav(a, 'Rezepte');await a.fill('#q', 'Linseneintopf');await a.click('[data-a=rec][data-v=linsensuppe]');await a.click('[data-a=rkopie]');await expect(a.locator('#rn')).toHaveValue('Linseneintopf mit Würstchen, unsere Art');await a.click('[data-a=rzweg][data-v=wiener]');await a.click('[data-a=rspeich]');
  await expect(a.locator('dialog')).toContainText('Euer eigenes Rezept');await expect(a.locator('dialog .zt')).not.toContainText('Wiener');expect((await sql(`select count(*)::int as n from public.dokumente where haushalt_id = '${h}' and pfad like 'rezepte/%'`))[0].n).toBe(1);await zu(a);await a.click('[data-a=rec][data-v=linsensuppe]');await expect(a.locator('dialog .zt')).toContainText('Wiener');
});
test('Ohne Haushalt gibt es einen Hinweis statt des Formulars', async ({ browser }) => {
  const p = await geraet(browser);await p.click('[data-a=next]').catch(() => {});await p.evaluate(() => {});const a = await person(browser, 'a');if (await a.locator('nav').isVisible()) { await nav(a, 'Rezepte');await expect(a.locator('main')).toContainText('legst du in einem Haushalt an');await expect(a.locator('[data-a=rneu]')).toHaveCount(0) }
});

const Z = (o = {}) => ({ n: 'Rosenkohl', u: 'g', pack: 500, price: 1.99, a: 0, al: [], kind: '', g: 1, nw: [39, 4.5, 2.3, 0.3], mit: [], ...o }), REZ = (o = {}) => ({ n: 'Rosenkohlpfanne', k: 'de', t: 25, p: 2, z: { 'e-rosen1': 400 }, s: ['Schneiden.', 'Braten.'], ...o });
test('Trägt jemand ein Allergen nach, überschreibt ein offenes Formular es nicht', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b'), h = await haushalt(a, b);await setze(b, h, 'zutaten/e-rosen1', Z(), 0);await setze(b, h, 'rezepte/e-pfanne', REZ(), 0);await a.reload();await verbunden(a);await nav(a, 'Rezepte');await a.click('[data-a=zliste]');await a.click('[data-a=zbearb]');await a.fill('#zpr', '2,49');
  await setze(b, h, 'zutaten/e-rosen1', Z({ al: ['milch'] }), 1);await a.waitForTimeout(1500);await a.click('[data-a=zspeich]');await expect(a.locator('#efm')).toContainText('inzwischen geändert');await expect(a.locator('[data-a=zal][data-v=milch]')).toHaveAttribute('aria-pressed', 'true');expect((await dok(h, 'zutaten/e-rosen1')).inhalt.al).toEqual(['milch']);
  await a.fill('#zpr', '2,49');await a.click('[data-a=zspeich]');await expect(a.locator('dialog')).toContainText('enthält Milch');await expect.poll(async () => (await dok(h, 'zutaten/e-rosen1')).inhalt).toMatchObject({ al: ['milch'], price: 2.49 });await zu(a);
  // Rezepttext geht dabei nicht verloren
  await a.click('[data-a=rec][data-v=e-pfanne]');await a.click('[data-a=rbearb]');await a.fill('#rs', 'Mein langer Text.');await setze(b, h, 'rezepte/e-pfanne', REZ({ t: 40 }), 1);await a.waitForTimeout(1500);await a.click('[data-a=rspeich]');await expect(a.locator('#efm')).toContainText('inzwischen geändert');await expect(a.locator('#rs')).toHaveValue('Mein langer Text.');await a.click('[data-a=rspeich]');await expect(a.locator('dialog')).toContainText('deine Fassung');expect((await dok(h, 'rezepte/e-pfanne')).inhalt.t).toBe(40);
});
test('Ohne Verbindung geänderte Zutat verdrängt kein neues Allergen, ein Rezept bleibt als eigene Fassung', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b'), h = await haushalt(a, b);await setze(b, h, 'zutaten/e-rosen1', Z(), 0);await setze(b, h, 'rezepte/e-pfanne', REZ(), 0);await a.reload();await verbunden(a);await nav(a, 'Rezepte');await trennen(a);
  await a.click('[data-a=zliste]');await a.click('[data-a=zbearb]');await a.fill('#zpr', '2,49');await a.click('[data-a=zspeich]');await zu(a);await a.click('[data-a=rec][data-v=e-pfanne]');await a.click('[data-a=rbearb]');await a.fill('#rs', 'Offline geschrieben.');await a.click('[data-a=rspeich]');await zu(a);
  await setze(b, h, 'zutaten/e-rosen1', Z({ al: ['ei'] }), 1);await setze(b, h, 'rezepte/e-pfanne', REZ({ t: 50 }), 1);await a.context().unroute(DIENST + '/**');await a.reload();await verbunden(a);
  await expect.poll(async () => (await sql(`select count(*)::int as n from public.dokumente where haushalt_id = '${h}' and pfad like 'rezepte/%'`))[0].n, { timeout: 20000 }).toBe(2);expect((await dok(h, 'zutaten/e-rosen1')).inhalt).toMatchObject({ al: ['ei'], price: 1.99 });expect((await dok(h, 'rezepte/e-pfanne')).inhalt.t).toBe(50);
});
test('Neuer Plan prüft frische Zutaten, auch ohne Live-Verbindung', async ({ browser }) => {
  const a = await person(browser, 'a', { profil: { p_allergien: ['milch'] } }), h = await haushalt(a);await setze(a, h, 'zutaten/e-rosen1', Z(), 0);for (let i = 0; i < 9; i++) await setze(a, h, 'rezepte/e-pfanne' + i, REZ({ n: 'Pfanne ' + i }), 0);
  await a.routeWebSocket(/realtime/, () => {});await a.reload();await expect(a.locator('nav')).toBeVisible();await a.waitForTimeout(3500);await setze(a, h, 'zutaten/e-rosen1', Z({ al: ['milch'] }), 1);
  await neuerPlan(a);await expect(a.locator('.big').first()).toBeVisible();const s = (await sql(`select inhalt from public.dokumente where haushalt_id = '${h}' and pfad = 'app/plan'`))[0].inhalt.slots;expect(s).toHaveLength(7);expect(s.filter(x => x.id.startsWith('e-'))).toEqual([]);
});
test('Ein Entwurf wird nur nach Rückfrage ersetzt und nicht mit anderen Zutaten vermischt', async ({ browser }) => {
  const a = await person(browser, 'a'), h = await haushalt(a), d = a.locator('dialog');await setze(a, h, 'zutaten/e-rosen1', Z(), 0);await a.reload();await verbunden(a);await nav(a, 'Rezepte');await a.click('[data-a=rneu]');await a.fill('#rn', 'Mein Entwurf');await a.keyboard.press('Escape');
  await a.click('[data-a=zliste]');await a.click('[data-a=zbearb]');await a.click('[data-a=zspeich]');await expect(d.locator('h2')).toHaveText('Eigene Zutaten');await zu(a);await a.click('text=Entwurf weiterschreiben');await expect(d.locator('.ezt')).toHaveCount(0);await a.keyboard.press('Escape');
  await a.click('[data-a=rec][data-v=dal]');await a.click('[data-a=rkopie]');await expect(d).toContainText('„Mein Entwurf“ ist noch nicht gespeichert');await d.locator('[data-a=rneu]').click();await expect(a.locator('#rn')).toHaveValue('Mein Entwurf');await a.keyboard.press('Escape');await a.click('[data-a=rec][data-v=dal]');await a.click('[data-a=rkopie]');await a.click('[data-a=rfrei]');await expect(a.locator('#rn')).toHaveValue(/unsere Art/);
});

test('Öffentliches Rezept: veröffentlichen, bei anderen stöbern, mit Zutat übernehmen, ausblenden, zurückziehen', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b', { profil: { p_allergien: ['nuss'] } }), h = await haushalt(a), da = a.locator('dialog'), db = b.locator('dialog');const { haushalt_id: h2 } = await dienst('rpc', { uid: b.uid, f: 'haushalt_anlegen', args: { p_name: 'Bens WG', p_anzeigename: 'Ben' } });
  await setze(a, h, 'zutaten/e-rosen1', Z({ n: 'Nussmus', al: ['nuss'] }), 0);await setze(a, h, 'rezepte/e-pfanne', REZ({ n: 'Annas Pfanne' }), 0);await a.reload();await verbunden(a);await b.reload();await expect(b.locator('#kopf button')).toHaveText('Bens WG');await verbunden(b);
  await nav(a, 'Rezepte');await a.click('[data-a=rf][data-v=eigen]');await a.click('[data-a=rec][data-v=e-pfanne]');await a.click('[data-a=oeneu]');await expect(da).toContainText('Anzeigename Anna');await expect(da).toContainText('Allergenen: Nussmus');await expect(da.locator('details')).toContainText('Braten.');await a.click('[data-a=oesend]');await expect(a.locator('#efm')).toContainText('Bestätige zuerst');await a.check('#oeok');await a.click('[data-a=oesend]');await expect(da).toBeHidden();await expect(a.locator('#toast')).toContainText('jetzt öffentlich');
  await nav(b, 'Rezepte');await b.click('[data-a=oe]');await expect(b.locator('#og .meal')).toHaveCount(1);await expect(b.locator('#og')).toContainText('Von Anna');await expect(b.locator('#og')).toContainText('Passt nicht zu euren Angaben');await b.fill('#oes', 'suppe');await expect(b.locator('#og')).toContainText('Nichts gefunden');await b.fill('#oes', 'pfanne');await b.click('[data-a=oerec]');await expect(db).toContainText('Nussmus (Schalenfrüchte)');
  // Langsames Netz: Die Änderung kommt, während die Kopie noch unterwegs ist
  await b.route('**/rpc/dokument_speichern', async r => { await new Promise(w => setTimeout(w, 900));await r.continue() });await b.click('[data-a=oehol]');
  await expect(db).toContainText('jetzt eure eigene Kopie');await expect(db).toContainText('Passt nicht zu den Allergien');await expect(b.locator('[data-a=oeneu]')).toHaveCount(0);await b.click('[data-a=rbearb]');await b.fill('#rn', 'Bens Pfanne');await b.click('[data-a=rspeich]');await expect(db).toContainText('jetzt eure eigene Kopie');await zu(b);await expect(b.locator('#og')).toContainText('schon übernommen');
  const lies = () => sql(`select pfad, inhalt from public.dokumente where haushalt_id = '${h2}' and (pfad like 'rezepte/%' or pfad like 'zutaten/%') order by pfad`);await expect.poll(async () => (await lies()).map(x => x.inhalt.n), { timeout: 10000 }).toEqual(['Bens Pfanne', 'Nussmus']);const l = await lies();expect(l[1].inhalt.al).toEqual(['nuss']);expect((await dok(h, 'rezepte/e-pfanne')).inhalt.n).toBe('Annas Pfanne');
  await dienst('betreiber', { uid: b.uid });await b.click('[data-a=oeart][data-v=alle]');await b.click('[data-a=oerec]');await b.click('[data-a=oeaus]');await expect(b.locator('#og .meal')).toHaveCount(0);await b.click('[data-a=oeart][data-v=aus]');await b.click('[data-a=oerec]');await b.click('[data-a=oeaus]');await expect(b.locator('#toast')).toContainText('Wieder sichtbar');
  await a.click('[data-a=oe]');await a.click('[data-a=oeart][data-v=mein]');await a.click('[data-a=oerec]');await a.click('[data-a=oezur]');await a.click('text=Wirklich zurückziehen?');await expect(a.locator('#og')).toContainText('noch nichts veröffentlicht');await b.click('[data-a=oeart][data-v=alle]');await expect(b.locator('#og')).toContainText('Nichts gefunden');expect((await sql(`select count(*)::int as n from public.dokumente where haushalt_id = '${h2}' and pfad like 'rezepte/%' and inhalt is not null`))[0].n).toBe(1);
});
test('Übernehmen und Veröffentlichen arbeiten mit dem Stand, den man gesehen hat', async ({ browser }) => {
  const a = await person(browser, 'a'), b = await person(browser, 'b'), h = await haushalt(a);await dienst('rpc', { uid: b.uid, f: 'haushalt_anlegen', args: { p_name: 'Bens WG', p_anzeigename: 'Ben' } });const neu = z => dienst('rpc', { uid: a.uid, f: 'rezept_veroeffentlichen', args: { p_haushalt: h, p_quelle: 'e-pfanne', p_inhalt: { rezept: REZ(), zutaten: { 'e-rosen1': Z(z) } }, p_selbst_verfasst: true } });
  const { id } = await neu();await b.reload();await expect(b.locator('#kopf button')).toHaveText('Bens WG');await verbunden(b);await nav(b, 'Rezepte');await b.click('[data-a=oe]');await b.click('[data-a=oerec]');await neu({ al: ['nuss'] });await b.click('[data-a=oehol]');await expect(b.locator('#toast')).toContainText('gerade geändert');await expect(b.locator('dialog')).toContainText('Rosenkohl (Schalenfrüchte)');
  await dienst('rpc', { uid: a.uid, f: 'rezept_zurueckziehen', args: { p_id: id } });await b.click('[data-a=oehol]');await expect(b.locator('#toast')).toContainText('nicht mehr öffentlich');await expect(b.locator('#og .meal')).toHaveCount(0);
  await setze(a, h, 'zutaten/e-rosen1', Z(), 0);await setze(a, h, 'rezepte/e-pfanne', REZ(), 0);await a.reload();await verbunden(a);await nav(a, 'Rezepte');await a.click('[data-a=rf][data-v=eigen]');await a.click('[data-a=rec][data-v=e-pfanne]');await a.click('[data-a=oeneu]');await a.check('#oeok');await setze(a, h, 'rezepte/e-pfanne', REZ({ s: ['Privat für Lena.'] }), 1);await a.waitForTimeout(1500);await a.click('[data-a=oesend]');await expect(a.locator('#efm')).toContainText('gerade geändert');await expect(a.locator('#oeok')).not.toBeChecked();expect((await sql('select count(*)::int as n from intern.rezepte'))[0].n).toBe(0);
});
test('Öffentliche Rezepte ohne Haushalt und ohne Netz', async ({ browser }) => {
  const a = await person(browser, 'a'), c = await person(browser, 'c', { lokal: { S: {}, P: plan(['dal']), I: {}, H: {} } }), h = await haushalt(a);await dienst('rpc', { uid: a.uid, f: 'rezept_veroeffentlichen', args: { p_haushalt: h, p_quelle: 'e-abc123', p_inhalt: { rezept: REZ({ z: { kartoffeln: 300 } }), zutaten: {} }, p_selbst_verfasst: true } });
  await nav(c, 'Rezepte');await c.click('[data-a=oe]');await c.click('[data-a=oerec]');await expect(c.locator('dialog')).toContainText('Zum Übernehmen brauchst du einen Haushalt');await expect(c.locator('[data-a=oehol]')).toHaveCount(0);await zu(c);
  await trennen(c);await c.click('[data-a=oeart][data-v=mein]');await expect(c.locator('#og')).toContainText('keine Verbindung');await expect(c.locator('[data-a=oenoch]')).toBeVisible();await verbinden(c);await konto(c);await c.click('text=Abmelden');await expect(c.locator('#kopf button')).toHaveText('Anmelden');await expect(c.locator('#og')).toHaveCount(0);
});
