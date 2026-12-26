// Bausteine für die Tests mit Konto: jede Person hat einen eigenen Browserkontext am nachgebauten Dienst
const { expect } = require('@playwright/test');
const DIENST = 'http://127.0.0.1:8124', KONFIG = `const KONFIG={url:'${DIENST}',schluessel:'oeffentlich-test'};`;
const dienst = async (f, b = {}) => { const r = await fetch(`${DIENST}/test/${f}`, { method: 'POST', body: JSON.stringify(b) }); if (!r.ok) throw new Error((await r.json()).message); return r.json() };
const sql = async s => (await dienst('sql', { sql: s })).zeilen;
const profilDaten = (o = {}) => ({ p_allergien: [], p_abneigungen: [], p_ernaehrungsform: 'alles', p_kein_schwein: false, p_ziele: null, p_einwilligung: true, ...o });
let nr = 0;
const adresse = n => `${n}-${process.pid}-${Date.now()}-${nr++}@example.org`;
const offen = [];
/* Öffnet die App mit Konfiguration. lokal: vorher gespeicherter Stand ohne Konto */
async function geraet(browser, lokal) {
  const kontext = await browser.newContext(), page = await kontext.newPage();
  page.fehler = [];page.on('pageerror', e => page.fehler.push(String(e)));offen.push({ kontext, page });
  await kontext.route('**/konfig.js', r => r.fulfill({ contentType: 'text/javascript', body: KONFIG }));
  await page.goto('/');
  if (lokal) { await page.evaluate(l => { localStorage.wochentopf = JSON.stringify(l) }, lokal); await page.reload() }
  return page;
}
async function aufraeumen() {
  const l = offen.splice(0);
  for (const { page } of l) if (!page.isClosed()) {
    expect(page.fehler).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
  for (const { kontext } of l) await kontext.close();
}
const konto = p => p.click('#kopf button');
const titel = (p, t) => expect(p.locator('#ktitel')).toHaveText(t);
async function anmelden(p, mail) {
  await konto(p);await p.fill('#kmail', mail);await p.click('text=Code schicken');await titel(p, 'Code eingeben');
  const { code } = await dienst('code', { email: mail });await p.fill('#kotp', code);await p.click('#kf-code >> text=Anmelden');await titel(p, 'Konto und Haushalt');
}
const zu = p => p.click('dialog [data-a=close]');
/* Angemeldete Person; profil: Angaben direkt in der Datenbank, null = noch keins */
async function person(browser, name, { profil = {}, lokal } = {}) {
  const mail = adresse(name), { id } = await dienst('person', { email: mail });
  if (profil) await dienst('rpc', { uid: id, f: 'profil_speichern', args: profilDaten(profil) });
  const p = await geraet(browser, lokal);await anmelden(p, mail);await zu(p);
  return Object.assign(p, { uid: id, mail });
}
const profil = (p, o) => dienst('rpc', { uid: p.uid, f: 'profil_speichern', args: profilDaten(o) });
/* Haushalt über die Datenbank anlegen, dann beide Geräte neu laden */
async function haushalt(a, ...rest) {
  const { haushalt_id: h } = await dienst('rpc', { uid: a.uid, f: 'haushalt_anlegen', args: { p_name: 'Zuhause', p_anzeigename: 'Anna' } });
  for (const [i, b] of rest.entries()) { const { code } = await dienst('rpc', { uid: a.uid, f: 'einladung_erstellen', args: { p_haushalt: h } });await dienst('rpc', { uid: b.uid, f: 'haushalt_beitreten', args: { p_code: code, p_anzeigename: ['Ben', 'Cem'][i], p_einwilligung: true } }) }
  for (const p of [a, ...rest]) { await p.reload();await expect(p.locator('#kopf button')).toHaveText('Zuhause');await expect(p.locator('nav')).toBeVisible();await verbunden(p) }
  return h;
}
/* Live-Abo steht: der Dienst meldet es nach dem Beitritt zum Kanal */
const verbunden = p => p.waitForTimeout(700);
const tage = (n, ab = 0) => Array.from({ length: n }, (_, i) => { const d = new Date();d.setDate(d.getDate() + i + ab);return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10) });
const plan = (ids, o = {}) => ({ id: 'plan' + Date.now().toString(36) + nr++, at: Date.now(), s: { budget: 60, portions: 2, markets: ['lidl'], apps: [], cuisines: [], goals: [], maxTime: 0, deal: 1, oven: true, blender: true, lunch: false }, have: [], slots: ids.map((id, i) => ({ d: tage(ids.length)[i], id })), ...o });
const setze = async (p, h, pfad, inhalt, version) => dienst('rpc', { uid: p.uid, f: 'dokument_speichern', args: { p_haushalt: h, p_pfad: pfad, p_inhalt: inhalt, ...(version == null ? {} : { p_version: version }) } });
const dok = async (h, pfad) => (await sql(`select inhalt, version from public.dokumente where haushalt_id = '${h}' and pfad = '${pfad}'`))[0];
const nav = (p, t) => p.click(`nav >> text=${t}`);
async function neuerPlan(p) { await nav(p, 'Start');await p.click('text=Nächste Woche');while (await p.locator('[data-a=next]').count()) await p.click('[data-a=next]');await p.click('[data-a=make]') }
/* Der Dienst ist für dieses Gerät nicht erreichbar, die Seite selbst schon */
const trennen = p => p.context().route(DIENST + '/**', r => r.abort());
const verbinden = p => p.context().unroute(DIENST + '/**');
const speicher = p => p.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
module.exports = { DIENST, dienst, sql, geraet, aufraeumen, konto, titel, anmelden, zu, person, profil, haushalt, plan, tage, setze, dok, nav, neuerPlan, trennen, verbinden, speicher, adresse, profilDaten, verbunden };
