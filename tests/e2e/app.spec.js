const { test, expect } = require('@playwright/test');

// Jeder Test schlägt fehl, wenn die Seite einen Fehler wirft oder seitlich überläuft
test.beforeEach(async ({ page }) => {
  page.fehler = []; page.on('pageerror', e => page.fehler.push(String(e)));
  await page.goto('/');
});
test.afterEach(async ({ page }) => {
  expect(page.fehler).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

const next = p => p.click('[data-a=next]');
const nav = (p, t) => p.click(`nav >> text=${t}`);
async function plan(p, erster = true) {
  if (erster) await next(p);
  await p.click('text=Nächste Woche');
  for (let i = 0; i < 3; i++) await next(p);
  await p.click('[data-a=make]');
  await expect(p.locator('.big').first()).toBeVisible();
}
const stand = p => p.evaluate(() => JSON.parse(localStorage.wochentopf));

test('vom Start bis zur Einkaufsliste', async ({ page }) => {
  await plan(page);
  expect((await stand(page)).P.slots.filter(s => s.id).length).toBe(7);
  await nav(page, 'Einkauf');
  expect(await page.locator('.it').count()).toBeGreaterThan(5);
});

test('Plan übersteht das Neuladen', async ({ page }) => {
  await plan(page);
  const vor = (await stand(page)).P.slots.map(s => s.id);
  await page.reload();
  await expect(page.locator('.big').first()).toBeVisible();
  expect((await stand(page)).P.slots.map(s => s.id)).toEqual(vor);
});

test('zurück an den Start und neu planen', async ({ page }) => {
  await plan(page); await nav(page, 'Start');
  await expect(page.locator('text=Nächste Woche').first()).toBeVisible();
  await plan(page, false);
});

test('früheren Plan prüfen und übernehmen', async ({ page }) => {
  await plan(page); await nav(page, 'Start'); await plan(page, false);
  await page.click('[data-a=arch]');
  await page.locator('.old').first().click();
  await page.click('text=Plan übernehmen');
  await expect(page.locator('dialog')).toBeHidden();
  expect((await stand(page)).P.slots.filter(s => s.id).length).toBeGreaterThan(0);
});

test('früherer Plan wird an neue Allergien angepasst', async ({ page }) => {
  await plan(page); await nav(page, 'Start'); await plan(page, false);
  await page.evaluate(() => {
    const l = JSON.parse(localStorage.wochentopf), h = Object.values(l.H)[0];
    h.slots.forEach((x, i) => { x.id = i % 2 ? 'dal' : 'bolognese'; });
    l.S.allergies = ['gluten']; localStorage.wochentopf = JSON.stringify(l);
  });
  await page.reload();
  await page.click('[data-a=arch]'); await page.locator('.old').first().click();
  await expect(page.locator('dialog')).toContainText('ersetzt');
  await page.click('text=Plan übernehmen');
  const { P } = await stand(page);
  expect(P.s.allergies).toEqual(['gluten']);
  expect(P.slots.map(x => x.id)).not.toContain('bolognese');
});

test('Angebotssuche antwortet', async ({ page }) => {
  await plan(page); await nav(page, 'Angebote');
  await page.fill('#oq', 'Joghurt');
  await expect(page.locator('#or')).not.toBeEmpty();
});

test('kaputter Speicher legt die App nicht lahm', async ({ page }) => {
  await page.evaluate(() => { localStorage.wochentopf = '{"S":{"budget":"x"},"P":{"slots":[{"id":"gibtsnicht"}]},"H":{"a":null}}'; });
  await page.reload();
  await expect(page.locator('main')).not.toBeEmpty();
});

test('Ziele: Kalorien und Makros rechnen sich gegenseitig um', async ({ page }) => {
  await page.click('text=Mit Zielen planen');const f = k => page.locator('#k_' + k), werte = async () => [await f('kcal').inputValue(), await f('p').inputValue(), await f('c').inputValue(), await f('f').inputValue()].map(Number);
  expect(await werte()).toEqual([2200, 110, 275, 73]);await expect(page.locator('#mk')).toContainText('20 % Eiweiß, 50 % Kohlenhydrate und 30 % Fett');
  await f('kcal').fill('');await f('kcal').pressSequentially('2000');expect(await werte()).toEqual([2000, 100, 250, 67]);await expect(f('kcal')).toBeFocused();
  await page.click('text=Eiweißreich');expect(await werte()).toEqual([2000, 150, 200, 67]);
  await f('p').fill('180');expect(await werte()).toEqual([180 * 4 + 200 * 4 + 67 * 9, 180, 200, 67]);await expect(page.locator('text=Eigene Verteilung')).toHaveAttribute('aria-pressed', 'true');await expect(page.locator('text=Eiweißreich')).toHaveAttribute('aria-pressed', 'false');
  await f('kcal').fill('');await f('kcal').pressSequentially('2500');const [, p, c] = await werte();expect(Math.abs(p / c - .9)).toBeLessThan(.02);
});

async function zweiTage(page) {
  await next(page);await page.click('text=Nächste Woche');await page.click('text=An 4 Tagen');await expect(page.locator('main')).toContainText('Du kochst 3-mal für 2 Tage');
  for (let i = 0; i < 3; i++) await next(page);await page.click('[data-a=make]');await expect(page.locator('.big').first()).toBeVisible();
}
test('Für 2 Tage kochen: Reste im Plan, tauschen, frisch kochen, streichen', async ({ page }) => {
  await zweiTage(page);let s = (await stand(page)).P.slots;expect(s.map(x => !!x.rest).filter(Boolean).length).toBe(3);s.forEach((x, i) => { if (x.rest) expect(x.id).toBe(s[i - 1].id) });
  await expect(page.locator('.meal h3', { hasText: 'Reste:' })).toHaveCount(3);await expect(page.locator('main')).toContainText('4 Gerichte');
  const r = s.findIndex(x => x.rest);await page.click(`[data-a=swap][data-v="${r - 1}"]`);await expect(page.locator('dialog')).toContainText('gilt für beide Tage');await page.locator('.alt').first().click();
  let n = (await stand(page)).P.slots;expect(n[r].id).toBe(n[r - 1].id);expect(n[r].id).not.toBe(s[r].id);
  await page.locator('.meal').nth(r - 1).locator('[data-a=rec]').click();await expect(page.locator('dialog')).toContainText('Reicht für 2 Tage');await expect(page.locator('dialog')).toContainText('4 Portionen');await page.keyboard.press('Escape');
  await page.click('text=Neu mischen');n = (await stand(page)).P.slots;expect(n.filter(x => x.rest).length).toBe(3);expect(n[r].id).toBe(n[r - 1].id);
  await page.click(`[data-a=swap][data-v="${r}"]`);await page.locator('.alt').first().click();n = (await stand(page)).P.slots;expect(n[r].rest).toBeUndefined();expect(n[r].id).not.toBe(n[r - 1].id);
  const q = n.findIndex(x => x.rest);await page.click(`[data-a=drop][data-v="${q - 1}"]`);n = (await stand(page)).P.slots;expect(n[q - 1].id).toBeNull();expect(n[q].rest).toBeUndefined();expect(n[q].id).not.toBeNull();
  await page.reload();expect((await stand(page)).P.slots).toEqual(n);await nav(page, 'Einkauf');expect(await page.locator('.it').count()).toBeGreaterThan(5);
});
test('Abends kochen, mittags Reste: Auswahl, Karten, Mengen, tauschen und frisch kochen', async ({ page }) => {
  await next(page);await page.click('text=Nächste Woche');await page.click('[data-a=mz][data-v=m]');const main = page.locator('main'), w = v => page.locator(`[data-a=reste][data-v=${v}]`);
  await expect(w('mittag')).toHaveAttribute('aria-pressed', 'true');await expect(main).toContainText('6-mal gibt es mittags Reste, ein Mittag braucht ein eigenes Gericht');
  await w('gleich').click();await expect(main).toContainText('Du kochst 3-mal für 2 Tage');await expect(main).toContainText('zur gleichen Mahlzeit');await w('nie').click();await expect(page.locator('[data-a=prep]')).toHaveCount(0);await w('mittag').click();
  await page.locator('#budget').fill('90');for (let i = 0; i < 3; i++) await next(page);await page.click('[data-a=make]');await expect(page.locator('.big').first()).toBeVisible();
  let n = (await stand(page)).P.slots;expect(n).toHaveLength(14);expect(n.filter(x => x.rest === 'a')).toHaveLength(6);n.forEach((x, i) => { if (x.rest) { expect(x.lunch).toBe(true);expect(x.id).toBe(n[i - 1].id) } });
  await expect(main).toContainText('8 Gerichte');await expect(main).toContainText('Für Dienstagmittag mitkochen');await expect(main).toContainText('Vom Vorabend');
  await page.locator('.meal').nth(1).locator('[data-a=rec]').click();await expect(page.locator('dialog')).toContainText('Reicht auch für den nächsten Mittag. Koche 4 Portionen');await page.keyboard.press('Escape');
  await page.click('[data-a=swap][data-v="1"]');await expect(page.locator('dialog')).toContainText('gilt auch für den nächsten Mittag');await page.locator('.alt').first().click();const v = n[1].id;n = (await stand(page)).P.slots;expect(n[1].id).not.toBe(v);expect(n[2].id).toBe(n[1].id);
  await page.reload();expect((await stand(page)).P.slots).toEqual(n);await page.click('text=Neu mischen');n = (await stand(page)).P.slots;expect(n[4].id).toBe(n[3].id);
  await page.click('[data-a=swap][data-v="4"]');await page.locator('.alt').first().click();n = (await stand(page)).P.slots;expect(n[4].rest).toBeUndefined();expect(n[4].id).not.toBe(n[3].id);expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
test('Mittags kalt mit gespeicherten Restetagen: Reste vom Vorabend statt zweimal das gleiche Abendessen', async ({ page }) => {
  await zweiTage(page);await page.evaluate(() => { const l = JSON.parse(localStorage.wochentopf);l.S.mz = { f: {}, m: { kalt: true }, a: {} };l.S.prep = 2;l.S.budget = 120;localStorage.wochentopf = JSON.stringify(l) });await page.reload();await nav(page, 'Plan');
  await page.click('text=Von vorn planen');if (await page.locator('#budget').count() === 0) await next(page);await page.click('text=Nächste Woche');const main = page.locator('main');
  await expect(page.locator('[data-a=reste][data-v=mittag]')).toHaveAttribute('aria-pressed', 'true');await expect(main).toContainText('2-mal gibt es mittags Reste, an 5 Mittagen etwas Kaltes');await page.click('[data-a=rm][data-v="3"]');await expect(main).toContainText('3-mal gibt es mittags Reste, an 4 Mittagen');
  for (let i = 0; i < 3; i++) await next(page);await page.click('[data-a=make]');await expect(page.locator('.big').first()).toBeVisible();const n = (await stand(page)).P.slots, a = n.filter(x => !x.lunch && !x.frueh).map(x => x.id);
  expect(n.filter(x => x.rest === 'a' && x.lunch)).toHaveLength(3);expect(n.filter(x => x.rest === true)).toHaveLength(0);expect(new Set(a).size).toBe(7);
});
const fester = async page => { await zweiTage(page);await page.evaluate(() => { const l = JSON.parse(localStorage.wochentopf), d = l.P.slots.map(x => x.d);l.P.s.mz = { m: { kalt: true }, a: {} };l.P.slots = [{ d: d[0], id: 'dal' }, { d: d[1], id: 'dal', lunch: true, rest: 'a' }, { d: d[1], id: 'gulasch' }, { d: d[2], id: 'kazaziki', lunch: true }, { d: d[2], id: 'chilicc' }, { d: d[3], id: null }];localStorage.wochentopf = JSON.stringify(l) });await page.reload();await nav(page, 'Plan') };
const gerichte = async page => (await stand(page)).P.slots.map(x => x.id);
test('Gericht über den Knopf verschieben, Reste ziehen mit', async ({ page }) => {
  await fester(page);const dlg = page.locator('dialog');await page.click('[data-a=zieh][data-v="0"]');await expect(dlg).toContainText('Die Reste ziehen mit um');await expect(dlg.locator('.ort')).toHaveCount(1);await expect(dlg.locator('.ort')).toContainText('Dienstagabend');await expect(dlg.locator('.ort')).toContainText('tauscht mit Rindergulasch');await expect(dlg.locator('.ort')).toContainText('Gurkenquark mit Fladenbrot rückt');await expect(dlg).toContainText('Manche Plätze fehlen');
  await dlg.locator('.ort').click();await expect(dlg).toBeHidden();await expect(page.locator('#toast')).toContainText('jetzt Dienstagabend');expect(await gerichte(page)).toEqual(['gulasch', 'kazaziki', 'dal', 'dal', 'chilicc', null]);
  await page.click('[data-a=zieh][data-v="4"]');await dlg.locator('.ort', { hasText: 'noch frei' }).click();expect((await gerichte(page)).slice(4)).toEqual([null, 'chilicc']);await page.reload();expect((await gerichte(page)).slice(4)).toEqual([null, 'chilicc']);
});
test('Gericht mit der Maus ziehen', async ({ page }, info) => {
  test.skip(info.project.name !== 'rechner', 'nur mit Maus');await fester(page);const karte = i => page.locator(`[data-platz="${i}"]`), mitte = async i => { const b = await karte(i).boundingBox();return [b.x + 60, b.y + 40] };
  const zieh = async (i, j) => { await karte(0).evaluate(x => scrollTo(0, x.getBoundingClientRect().top + scrollY - 110));const a = await mitte(i), b = await mitte(j);await page.mouse.move(...a);await page.mouse.down();await page.mouse.move(a[0] + 15, a[1] + 5);await page.mouse.move(...b, { steps: 8 });await page.waitForTimeout(60) };
  await zieh(0, 2);await expect(page.locator('.zugbild')).toHaveCount(1);await expect(karte(2)).toHaveClass(/drauf/);await expect(karte(1)).not.toHaveClass(/ziel/);await page.screenshot({ path: info.outputPath('ziehen.png') });await page.mouse.up();
  expect(await gerichte(page)).toEqual(['gulasch', 'kazaziki', 'dal', 'dal', 'chilicc', null]);await expect(page.locator('dialog')).toBeHidden();await expect(page.locator('.zugbild')).toHaveCount(0);
  const vor = await gerichte(page);await zieh(2, 3);await page.mouse.up();await expect(page.locator('#toast')).toContainText('Dorthin geht es nicht');expect(await gerichte(page)).toEqual(vor);await zieh(0, 1);await page.keyboard.press('Escape');await page.mouse.up();expect(await gerichte(page)).toEqual(vor);await page.keyboard.press('Escape');
  await karte(0).locator('[data-a=rec]').click();await expect(page.locator('dialog')).toContainText('Rindergulasch');
});
test('Linseneintopf kommt mit Wiener Würstchen', async ({ page }) => {
  await fester(page);await page.evaluate(() => { const l = JSON.parse(localStorage.wochentopf);l.P.slots[0].id = l.P.slots[1].id = 'linsensuppe';localStorage.wochentopf = JSON.stringify(l) });await page.reload();await nav(page, 'Plan');await page.locator('[data-platz="0"] [data-a=rec]').click();await expect(page.locator('dialog')).toContainText('Wiener Würstchen (Saitenwürste)');await expect(page.locator('dialog')).not.toContainText('Bratw');
});
test('Mittags isst nur eine Person mit: Rezept und Einkauf nennen dieselbe Menge', async ({ page }) => {
  await zweiTage(page);await page.evaluate(() => { const l = JSON.parse(localStorage.wochentopf), d = l.P.slots.map(x => x.d);l.P.s.mz = { m: { p: 1 }, a: {} };l.P.have = [];l.P.slots = [{ d: d[0], id: 'dal' }, { d: d[1], id: 'dal', lunch: true, rest: 'a' }];localStorage.wochentopf = JSON.stringify(l) });
  await page.reload();await nav(page, 'Plan');await page.locator('.meal').first().locator('[data-a=rec]').click();const dlg = page.locator('dialog');await expect(dlg).toContainText('Koche 3 Portionen');await expect(dlg).toContainText('3 Portionen+');
  const menge = await dlg.locator('.zt tr', { hasText: 'Rote Linsen' }).locator('td').nth(1).textContent();await page.keyboard.press('Escape');
  await nav(page, 'Einkauf');await page.click('[data-a=ing][data-v=linsenrot]');await expect(dlg).toContainText(`Gebraucht: ${menge}.`);
});
test('Bewerten nach dem Kochen und im Rezept, „Nie wieder“ verschwindet aus neuen Plänen', async ({ page }) => {
  await plan(page);const id = (await stand(page)).P.slots[0].id;await page.locator('.meal').first().locator('[data-a=rec]').click();await page.click('text=Jetzt kochen');
  while (await page.locator('[data-a=cs][data-v="1"]').count()) await page.click('[data-a=cs][data-v="1"]');await page.click('text=Fertig, guten Appetit');
  await expect(page.locator('dialog')).toContainText('Wie hat es geschmeckt?');await page.click('dialog >> text=Nie wieder');await expect(page.locator('dialog')).toBeHidden();expect((await stand(page)).I['bew-' + id].v).toBe(-1);
  for (let i = 0; i < 4; i++) { await nav(page, 'Start');await plan(page, false);expect((await stand(page)).P.slots.map(x => x.id)).not.toContain(id) }
  await nav(page, 'Rezepte');await page.click('[data-a=rf] >> text=Nie wieder');await expect(page.locator('.meal')).toHaveCount(1);await page.locator('.meal [data-a=rec]').click();await expect(page.locator('dialog [data-a=bew][data-v="-1"]')).toHaveAttribute('aria-pressed', 'true');
  await page.click('dialog [data-a=bew][data-v="1"]');await expect(page.locator('dialog [data-a=bew][data-v="1"]')).toHaveAttribute('aria-pressed', 'true');expect((await stand(page)).I['bew-' + id].v).toBe(1);
});
test('Plan fragt am Tag danach nach der Bewertung', async ({ page }) => {
  await plan(page);await page.evaluate(() => { const l = JSON.parse(localStorage.wochentopf), t = new Date();t.setDate(t.getDate() - 1);l.P.slots[0].d = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;l.P.slots[0].id = 'dal';localStorage.wochentopf = JSON.stringify(l) });
  await page.reload();await expect(page.locator('main')).toContainText('Wie war Rotes Linsen-Dal?');await page.locator('main [data-a=bew][data-v="1"]').click();await expect(page.locator('main')).not.toContainText('Wie war Rotes');
});

test('Kinder essen mit: Zahl je Alter, größere Mengen, Hinweis im Rezept', async ({ page }) => {
  await next(page);await page.click('text=Nächste Woche');await page.click('text=Kinder essen mit');await page.click('[data-a=kn][data-v=klein][data-p="1"]');await page.click('[data-a=kn][data-v=schule][data-p="1"]');await expect(page.locator('main')).toContainText('Zusammen etwa 3,2 normale Portionen');await expect(page.locator('main')).toContainText('Unter 1 Jahr plant die App keine Portion');
  for (let i = 0; i < 3; i++) await next(page);await page.click('[data-a=make]');await expect(page.locator('main')).toContainText('für 2 Erwachsene und 2 Kinder');expect((await stand(page)).P.s.kinder).toEqual({ klein: 1, schule: 1 });
  await page.evaluate(() => { const l = JSON.parse(localStorage.wochentopf);l.P.slots[0].id = 'cashewtofu';localStorage.wochentopf = JSON.stringify(l) });await page.reload();await page.locator('.meal [data-a=rec]').first().click();
  const d = page.locator('dialog');await expect(d).toContainText('3,2 Portionen');await expect(d).toContainText('Für 2 Erwachsene und 2 Kinder');await expect(d).toContainText('Hacke Nüsse');await page.click('[aria-label="Eine Portion mehr"]');await expect(d).toContainText('4 Portionen');await expect(d).not.toContainText('Für 2 Erwachsene und');await page.keyboard.press('Escape');
  await nav(page, 'Start');await expect(page.locator('text=Kinder essen mit')).toHaveAttribute('aria-pressed', 'true');await page.click('text=Keine Kinder');await expect(page.locator('.krows')).toHaveCount(0);
});

test('Allergie gegen eine einzelne Zutat: suchen, wählen, gilt im Plan', async ({ page }) => {
  await next(page);await page.click('text=Nächste Woche');await next(page);await page.fill('#qa', 'Auber');await page.click('#qal >> text=Aubergine');await expect(page.locator('#qa')).toHaveValue('');await expect(page.locator('#qal [aria-pressed=true]')).toHaveText('Aubergine');
  await page.fill('#qa', 'Tomat');await page.click('#qal >> text=Tomaten');await expect(page.locator('#qal')).toContainText('schließt mit aus');await page.fill('#qa', 'Mango');await expect(page.locator('#qal')).toContainText('kommt in keinem Rezept');
  await next(page);await next(page);await page.click('[data-a=make]');await expect(page.locator('.big').first()).toBeVisible();expect((await stand(page)).P.s.allergies.length).toBe(2);await nav(page, 'Einkauf');await expect(page.locator('main')).not.toContainText(/Aubergine|omaten(?!suppe)/);
});
test('Angebotssuche: Schnellwahl ist nur markiert, wenn sie zur Eingabe passt', async ({ page }) => {
  await plan(page);await nav(page, 'Angebote');await expect(page.locator('[data-a=oqs][aria-pressed=true]')).toHaveText('Joghurt');await page.fill('#oq', 'Mango');await expect(page.locator('[data-a=oqs][aria-pressed=true]')).toHaveCount(0);await page.fill('#oq', 'butter');await expect(page.locator('[data-a=oqs][aria-pressed=true]')).toHaveText('Butter');
});
test('Portion in Gramm aus dem Gewicht des fertigen Gerichts', async ({ page }) => {
  await plan(page);await page.locator('.meal [data-a=rec]').first().click();await expect(page.locator('#topfg')).toContainText('50 %');await page.fill('#topf', '1200');await expect(page.locator('#topfg')).toHaveText('Deine Portion: 600 g');
});
test('Frühstück, Mittag und kaltes Abendbrot: wählen, planen, tauschen, streichen', async ({ page }) => {
  await next(page);await page.click('text=Nächste Woche');for (const k of ['f', 'm']) await page.click(`[data-a=mz][data-v=${k}]`);await page.click('[data-a=kalt][data-v=a1]');await page.click('[data-a=mzp][data-v=m1]');
  await expect(page.locator('main')).toContainText('drei Sorten');await page.fill('#budget', '110');await next(page);await next(page);await page.click('[data-a=make]');
  await expect(page.locator('.mzh').first()).toHaveText('Frühstück');await expect(page.locator('.meal')).toHaveCount(3 + 14);const P = (await stand(page)).P;expect(P.slots).toHaveLength(21);expect(P.s.mz).toEqual({ f: {}, m: { p: 1 }, a: { kalt: true } });
  const erstes = page.locator('.meal').first(), name = await erstes.locator('h3').innerText();await erstes.locator('[data-a=swap]').click();await expect(page.locator('dialog')).toContainText('für alle Tage dieser Sorte');await page.locator('dialog .alt').first().click();await expect(erstes.locator('h3')).not.toHaveText(name);await expect(erstes.locator('[data-a=lock]')).toHaveText('Bleibt');
  const neu = await erstes.locator('h3').innerText();await page.click('[data-a=mix]');await expect(erstes.locator('h3')).toHaveText(neu);await erstes.locator('[data-a=drop]').click();await expect(erstes).toContainText('Kein Frühstück geplant');await expect(page.locator('.meal')).toHaveCount(17);
  await page.locator('.meal', { hasText: 'mittags' }).first().locator('[data-a=rec]').click();await expect(page.locator('dialog')).toContainText('1 Portion');await page.keyboard.press('Escape');await page.reload();await expect(page.locator('.meal')).toHaveCount(17);
});
test('Älterer Plan mit Mittag und Abend bleibt lesbar', async ({ page }) => {
  await plan(page);await page.evaluate(() => { const l = JSON.parse(localStorage.wochentopf);for (const s of [l.P.s, l.S]) { delete s.mz;s.lunch = true }l.P.slots = l.P.slots.flatMap(x => [{ ...x, lunch: true }, x]);localStorage.wochentopf = JSON.stringify(l) });
  await page.reload();await expect(page.locator('.meal').first()).toContainText('mittags');await nav(page, 'Start');await expect(page.locator('[data-a=mz][aria-pressed=true]')).toHaveCount(2);
});
test('Airfryer und Thermomix: angeben, Zubereitung wechseln, danach kochen, Nährwerte aufklappen', async ({ page }) => {
  await next(page);await page.click('text=Nächste Woche');await next(page);await next(page);await page.click('[data-a=ger][data-v=air]');await page.click('[data-a=ger][data-v=tm]');await page.click('[data-a=make]');await expect(page.locator('.big').first()).toBeVisible();
  await nav(page, 'Rezepte');await page.click('[data-a=rf][data-v=tm]');await page.fill('#q', 'Kartoffelsuppe');await page.locator('#rg [data-a=rec]').first().click();const d = page.locator('dialog');
  await expect(d).toContainText('Stufe 5');await expect(d).toContainText('35 Minuten');await d.locator('[data-a=weg][data-v=air]').waitFor({ state: 'detached' });for (let i = 0; i < 2; i++) await d.locator('[data-a=rp]').nth(1).click();await expect(d).toContainText('zwei Durchgängen');
  await d.locator('summary').click();await expect(d.locator('.nw')).toContainText('Kartoffeln');await d.locator('[data-a=weg]').nth(1).click();await d.locator('[data-a=cook]').click();await expect(d.locator('.st')).toContainText('Zwiebel halbieren');await page.keyboard.press('Escape');
  await page.click('[data-a=rf][data-v=air]');await page.fill('#q', 'Bratkartoffeln');await page.locator('#rg [data-a=rec]').first().click();await expect(d).not.toContainText('200 °C');await d.locator('[data-a=weg][data-v=air]').click();await expect(d).toContainText('200 °C');await d.locator('[data-a=weg]').first().click();await expect(d).not.toContainText('200 °C');
});

test('Filiale eintragen: Name und Link, fremde Adressen nicht, Prospekt im Einkauf', async ({ page }) => {
  await plan(page);await nav(page, 'Angebote');await page.click('[data-a=fil][data-v=lidl]');await page.fill('#filn', 'Mitte');await page.fill('#filu', 'https://boese.example/lidl.de');await page.click('#filf .go');await expect(page.locator('#film')).toContainText('keine Adresse von lidl.de');
  await page.fill('#filu', 'www.lidl.de/c/meine-filiale/1');await page.click('#filf .go');await expect(page.locator('dialog')).toBeHidden();await expect(page.locator('main')).toContainText('Filiale: Mitte');
  await nav(page, 'Einkauf');const l = page.locator('.filz a', { hasText: 'Prospekt deiner Filiale' });if (await page.locator('.ais h2', { hasText: 'Lidl' }).count()) await expect(l).toHaveAttribute('href', 'https://www.lidl.de/c/meine-filiale/1');
  await nav(page, 'Angebote');await page.click('[data-a=fil][data-v=lidl]');await page.click('[data-a=filweg]');await expect(page.locator('main')).not.toContainText('Filiale: Mitte');
});

test('Vorschau zeigt einen Hinweis mit Link zur echten Version, die echte Version nicht', async ({ page, baseURL }) => {
  await expect(page.locator('#vorschau')).toHaveCount(0);
  await page.route('https://1b3a8867-wochentopf.example.test/**', async r => { const u = new URL(r.request().url());await r.fulfill({ response: await page.request.get(baseURL.replace(/\/$/, '') + u.pathname) }) });
  await page.goto('https://1b3a8867-wochentopf.example.test/');await expect(page.locator('#vorschau')).toContainText('Vorschau');await expect(page.locator('#vorschau a')).toHaveAttribute('href', 'https://wochentopf.example.test/');await page.screenshot({ path: '/tmp/vs.png' });
});
