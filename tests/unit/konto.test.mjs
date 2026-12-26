import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import { createHash } from 'node:crypto';import { read } from '../helper.mjs';
const k = vm.runInNewContext(['data.js', 'plan.js', 'konfig.js', 'konto.js'].map(read).join('\n') + ';({sauber,kanon,pfadOk,regelnOk,KONTO,KONFIG,ING,RBY,ALLERG})', { window: {} });
const j = x => JSON.parse(JSON.stringify(x));
const privat = { allergies: ['nuss'], dislikes: ['lauch'], diet: 'vegan', noPork: true, prof: { kcal: 2000 }, allergien: ['ei'], ziele: {}, irgendwas: 'neu' };

test('ohne Konfiguration ist nichts aktiv', () => { assert.equal(k.KONTO.an, false);assert.deepEqual(j(k.KONTO), { an: false });assert.deepEqual(j(k.KONFIG), { url: '', schluessel: '' }) });

test('gemeinsame Dokumente enthalten nur erlaubte Felder', () => {
  const s = { budget: 60, portions: 2, markets: ['lidl'], goals: ['protein'], ...privat }, erlaubt = ['apps', 'blender', 'budget', 'cuisines', 'deal', 'goals', 'lunch', 'markets', 'maxTime', 'oven', 'portions'];
  assert.ok(Object.keys(k.sauber('app/settings', s)).every(x => erlaubt.includes(x)));
  const p = k.sauber('app/plan', { id: 'p1', at: 1, c: 5, s, have: ['reis', 'gibtsnicht'], slots: [{ d: '2026-12-28', id: 'dal', lock: true, ...privat }], ...privat });
  assert.deepEqual(Object.keys(p).sort(), ['at', 'c', 'have', 'id', 's', 'slots']);assert.ok(Object.keys(p.s).every(x => erlaubt.includes(x)));
  assert.deepEqual(j(p.slots), [{ d: '2026-12-28', id: 'dal', lock: true }]);assert.deepEqual(j(p.have), ['reis']);
  assert.deepEqual(j(k.sauber('items/own-a', { k: 'own', id: 'a', v: { n: 'Kaffee', on: true, ...privat }, ...privat })), { k: 'own', id: 'a', v: { n: 'Kaffee', on: true } });
  assert.equal(k.sauber('items/allergies-a', { k: 'allergies', id: 'a', v: 'nuss' }), null);
});

test('unbrauchbare gemeinsame Daten werden verworfen', () => {
  for (const [p, v] of [['app/plan', { id: '<b>', s: {}, slots: [] }], ['app/plan', { id: 'a', slots: [] }], ['app/plan', null], ['plans/a', { id: 'b', s: {}, slots: [] }], ['items/chk-a', { k: 'chk', id: 'b', v: 'x' }], ['items/mp-a', { k: 'mp', id: 'a', v: '1' }], ['items/own-a', { k: 'own', id: 'a', v: { n: 1 } }]]) assert.equal(k.sauber(p, v), null, p);
  const p = k.sauber('app/plan', { id: 'a', s: { portions: '<img>', markets: ['constructor', '<b>', 'lidl'] }, slots: [{ d: '<img>', id: 'dal' }, { d: '2026-12-28', id: 'constructor' }, null] });
  assert.equal(p.s.portions, 2);assert.deepEqual(j(p.s.markets), ['lidl']);assert.equal(p.slots.length, 0);
});

test('extreme Zahlen werden vor dem Senden begrenzt', () => {
  const p = k.sauber('app/plan', { id: 'a', at: 1e300, c: 1e300, s: { budget: 1e300, portions: -5, maxTime: 1e-300 }, slots: [] });
  assert.equal(p.at, 1e15);assert.equal('c' in p, false);assert.deepEqual([p.s.budget, p.s.portions, p.s.maxTime], [999, 1, 0]);
  assert.equal(k.sauber('items/mp-a', { k: 'mp', id: 'a', v: 1e300 }), null);assert.equal(k.sauber('items/mp-a', { k: 'mp', id: 'a', v: 1.9900000001 }).v, 1.99);
});

test('unbekannte Allergie oder Ernährungsform macht die Regeln unbrauchbar', () => {
  const r = { version: 1, allergies: Object.keys(k.ALLERG), dislikes: [], diet: 'alles', noPork: false };assert.ok(k.regelnOk(r));
  for (const o of [{ allergies: ['lupine'] }, { allergies: ['constructor'] }, { allergies: null }, { diet: 'keto' }, { noPork: null }]) assert.equal(k.regelnOk({ ...r, ...o }), false);assert.equal(k.regelnOk(null), false);
});

test('gleicher Inhalt wird unabhängig von der Reihenfolge erkannt', () => assert.equal(k.kanon({ a: 1, b: { d: [1, 2], c: 2 } }), k.kanon({ b: { c: 2, d: [1, 2] }, a: 1 })));

test('supabase-js liegt unverändert mit der dokumentierten Prüfsumme im Repo', () => {
  const datei = /vendor\/supabase-js-[\d.]+\.js/.exec(read('konto.js'))[0], summe = createHash('sha256').update(read(datei)).digest('hex'), doku = read('docs/konten-haushalte.md');
  assert.ok(doku.includes(datei) && doku.includes(summe));
});
