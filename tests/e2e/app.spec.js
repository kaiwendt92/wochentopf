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
