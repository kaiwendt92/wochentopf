import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import { app } from '../helper.mjs';
const { REC, ING } = app, Q = JSON.parse(fs.readFileSync(new URL('../../tools/naehrwerte.json', import.meta.url)));

test('jede Zutat hat die amtlichen Nährwerte oder einen Grund für die Packungsangabe', () => {
  for (const g of Object.values(ING)) { const q = Q.bls[g.id]; if (!q) { assert.ok(Q.packung[g.id], g.id); continue }
    for (const x of ['kcal', 'p', 'c', 'f']) assert.equal(g[x], q[x], `${g.id}: ${x}`); }
});
test('Kalorien jeder Zutat passen zu ihren Makros', () => {
  // Der Rest zwischen Makros und Kalorien sind Ballaststoffe und Säuren, höchstens etwa 55 g je 100 g
  for (const g of Object.values(ING)) { const rest = g.kcal - 4 * g.p - 4 * g.c - 9 * g.f; assert.ok(rest > -8 && rest < 112, `${g.id}: ${rest}`); assert.ok(g.p + g.c + g.f <= 101, g.id); }
});
test('jedes Rezept einzeln nachgerechnet, unabhängig von der Rechnung der App', () => {
  for (const r of REC) { const t = { kcal: 0, p: 0, c: 0, f: 0 };
    for (const [id, menge] of Object.entries(r.z)) { const g = Q.bls[id] || ING[id], gramm = menge * ING[id].g * (app.ESSBAR[id] ?? 1) / 2; for (const x in t) t[x] += gramm / 100 * g[x]; }
    for (const x in t) assert.ok(Math.abs(t[x] - r.nut[x]) <= .51, `${r.i} ${x}: ${t[x]} statt ${r.nut[x]}`);
    const makro = 4 * r.nut.p + 4 * r.nut.c + 9 * r.nut.f; assert.ok(makro <= r.nut.kcal + 8 && makro >= r.nut.kcal * .85, `${r.i}: Makros ergeben ${makro}, angegeben ${r.nut.kcal}`); }
});

test('Geräte: Anleitungen sind vollständig und bleiben in sicheren Grenzen', () => {
  for (const [g, l] of Object.entries(app.GERAET)) for (const [id, [t, s, mx]] of Object.entries(l)) { const r = app.RBY[id], n = `${g} ${id}`, text = s.join(' ');
    assert.ok(r, n); assert.ok(t >= 5 && t <= 180, n); assert.ok(s.length >= 2 && s.every(x => x.length > 20), n); assert.ok(mx == null || mx >= 2, n);
    for (const [, c] of text.matchAll(/(\d+) °C/g)) assert.ok(+c <= (g === 'tm' ? 120 : 200), `${n}: ${c} °C`);
    if (g === 'tm') for (const x of text.matchAll(/pürieren|heiß/g)) assert.ok(!/Stufe ([7-9]|10)/.test(text), n);
    if (['haehnchen', 'putenbrust', 'rinderhack', 'gemischteshack'].some(z => z in r.z)) assert.ok(/durch|70 °C|rosa|braun/.test(text), `${n}: Garprobe`);
    for (const m of r.s.join(' ').matchAll(/(\d+) ml (?:heißem )?Wasser pro 2/g)) if (g === 'tm' && id !== 'risotto') assert.ok(text.includes(m[1] + ' ml'), `${n}: Wasser`); }
  // Füllmenge: alles, was in den Mixtopf kommt, bleibt bei der angegebenen Höchstmenge unter 2,2 Litern
  const daneben = ['spaghetti', 'penne', 'reis', 'spaetzle', 'bratwurst', 'champignons', 'fladenbrot'];
  for (const [id, [, s, mx = 4]] of Object.entries(app.GERAET.tm)) { const r = app.RBY[id], g = Object.entries(r.z).reduce((a, [z, m]) => a + (daneben.includes(z) ? 0 : app.gramm(z, m)), 0) + [...s.join(' ').matchAll(/(\d+) ml (?:heißem )?Wasser pro 2/g)].reduce((a, m) => a + +m[1], 0); assert.ok(g / 2 * mx <= 2200, `${id}: ${Math.round(g / 2 * mx)} g bei ${mx} Portionen`); }
});
test('Geräte ersetzen Backofen und Pürierstab, aber nur mit Anleitung', () => {
  const m = (id, o) => app.matches(app.RBY[id], { diet: 'alles', allergies: [], dislikes: [], maxTime: 0, oven: false, blender: false, ...o });
  assert.ok(!m('lachsbowl', {})); assert.ok(m('lachsbowl', { geraete: ['air'] })); assert.ok(!m('lasagne', { geraete: ['air'] })); assert.ok(m('kartoffelsuppe', { geraete: ['tm'] })); assert.ok(!m('kartoffelsuppe', { geraete: ['air'] }));
  assert.ok(m('pofenhaehnchen', { geraete: ['air'], maxTime: 35 })); assert.ok(!m('pofenhaehnchen', { oven: true, maxTime: 35 }));
});
