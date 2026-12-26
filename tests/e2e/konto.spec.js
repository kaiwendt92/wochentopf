const { test, expect } = require('@playwright/test');const fs = require('fs'), path = require('path'), vm = require('vm');
const { DIENST, dienst, sql, geraet, aufraeumen, konto, titel, anmelden, zu, person, profil, haushalt, plan, setze, dok, nav, neuerPlan, trennen, verbinden, speicher, adresse, verbunden } = require('./konto-helfer');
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
  await page.goto('/');await page.waitForLoadState('networkidle');
  await expect(page.locator('#kopf')).toHaveCount(0);await expect(page.locator('text=Anmelden')).toHaveCount(0);
  expect(abrufe.filter(u => /supabase|vendor|8124/.test(u))).toEqual([]);
  expect(Object.keys(await speicher(page)).filter(k => k !== 'wochentopf')).toEqual([]);
  expect(quelle('konfig.js')).toContain("{url:'',schluessel:''}");
});
test('A1 mit window.claude bleibt der bisherige Speicherweg, auch wenn eine Konfiguration da ist', async ({ page }) => {
  await page.route('**/konfig.js', r => r.fulfill({ contentType: 'text/javascript', body: `const KONFIG={url:'${DIENST}',schluessel:'oeffentlich-test'};` }));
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
test('A2 Anmeldung: falscher und abgelaufener Code, richtiger Code, Neuladen', async ({ browser }) => {
  const mail = adresse('a2');await dienst('person', { email: mail });const p = await geraet(browser);
  await konto(p);await p.fill('#kmail', 'unsinn');await p.click('text=Code schicken');await expect(p.locator('.kmeld')).toContainText('nicht nach einer E-Mail-Adresse');
  await p.fill('#kmail', mail);await p.click('text=Code schicken');await titel(p, 'Code eingeben');
  const feld = p.locator('#kotp');await expect(feld).toBeFocused();await expect(feld).toHaveAttribute('inputmode', 'numeric');await expect(feld).toHaveAttribute('autocomplete', 'one-time-code');
  await feld.fill('111');await p.click('#kf-code >> text=Anmelden');await expect(p.locator('.kmeld')).toContainText('stimmt nicht oder ist abgelaufen');
  let { code } = await dienst('code', { email: mail });await dienst('verfallen', { email: mail });
  await feld.fill(code);await feld.press('Enter');await expect(p.locator('.kmeld')).toContainText('stimmt nicht oder ist abgelaufen');
  await p.click('text=Neuen Code schicken');await expect(p.locator('.kmeld')).toContainText('unterwegs');
  code = (await dienst('code', { email: mail })).code;await feld.fill(code.slice(0, 3) + ' ' + code.slice(3));await feld.press('Enter');
  await titel(p, 'Konto und Haushalt');await expect(ok(p)).toContainText(mail);
  await p.reload();await expect(p.locator('#kopf button')).toHaveText('Konto');await konto(p);await expect(ok(p)).toContainText(mail);
});
test('A3 unbekannte Adresse: gleiche Anzeige, kein Konto', async ({ browser }) => {
  const mail = adresse('fremd'), p = await geraet(browser);await konto(p);await p.fill('#kmail', mail);await p.click('text=Code schicken');
  await titel(p, 'Code eingeben');await expect(ok(p)).toContainText('freigeschaltet');await expect(p.locator('.kmeld')).toBeEmpty();
  await p.fill('#kotp', '123456');await p.click('#kf-code >> text=Anmelden');await expect(p.locator('.kmeld')).toContainText('stimmt nicht oder ist abgelaufen');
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
  await a.click('text=Einladungscode erzeugen');const code = await a.locator('#kcode').textContent();expect(code).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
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
  const a = await person(browser, 'a');await haushalt(a);await konto(a);await a.click('text=Einladungscode erzeugen');await a.locator('[data-a=k-widerruf]').click();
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
  expect(await a.locator('dialog table').innerText()).toBe(await b.locator('dialog table').innerText());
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
  await p.keyboard.type(mail);await p.keyboard.press('Enter');await expect(p.getByLabel('Code aus der E-Mail')).toBeFocused();await p.keyboard.type((await dienst('code', { email: mail })).code);await p.keyboard.press('Enter');
  await titel(p, 'Konto und Haushalt');await p.getByRole('button', { name: 'Profil ausfüllen' }).focus();await p.keyboard.press('Enter');await p.getByRole('button', { name: 'Gluten' }).focus();await p.keyboard.press('Space');
  await expect(p.getByRole('button', { name: 'Gluten' })).toBeFocused();await expect(p.getByRole('button', { name: 'Gluten' })).toHaveAttribute('aria-pressed', 'true');
});
