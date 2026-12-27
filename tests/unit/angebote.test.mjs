import test from 'node:test';import assert from 'node:assert/strict';import { app, read } from '../helper.mjs';import { matchOffer, match } from '../../tools/match.mjs';
const { ING, MARKETS } = app, D = /^\d{4}-\d\d-\d\d$/;

test('Prospektnamen landen bei der richtigen Zutat', () => {
  const soll = { 'Naturjoghurt': 'joghurt', 'Speisemöhren': 'moehre', 'Hackfleisch, gemischt': 'gemischteshack', 'Frisches Rinder-Hackfleisch': 'rinderhack', 'Original Feta od. Hirtenkäse': 'feta', 'Hähnchen-Innenfilets XXL': 'haehnchen', 'Frische Puten-Brustschnitzel': 'putenbrust', 'Weiße Kulturchampignons': 'champignons', 'Lauchzwiebeln': 'fruehlingszwiebel', 'Butter Genuss': 'butter', 'Körniger Frischkäse': 'huettenkaese', 'Knackige Wiener Würstchen lang': 'wiener', 'Schwäbische Saitenwürste': 'wiener', 'Saitenwürstle': 'wiener' };
  for (const [n, id] of Object.entries(soll)) assert.ok(matchOffer(n).includes(id), `${n} -> ${matchOffer(n)}`);
});

test('ähnlich klingende Produkte werden nicht verwechselt', () => {
  const nie = { 'Putenbrust': 'putenbrust', 'Hähnchenbrust': 'haehnchen', 'Kräuter-Butter': 'butter', 'Rama mit Butter': 'butter', 'Lauchzwiebeln': 'lauch', 'Paprika Chips': 'paprika', 'Tomatensuppe': 'tomatendose', 'Kartoffelsalat': 'kartoffeln', 'Räuchertofu': 'tofu', 'Joghurt Crisp': 'joghurt', 'Sahne-Rolle Zitrone': 'zitrone', 'Geflügel-Wiener Würstchen': 'wiener', 'Wiener Schnitzel': 'wiener', 'Vegane Wiener': 'wiener', 'Käsewiener': 'wiener' };
  for (const [n, id] of Object.entries(nie)) assert.ok(!matchOffer(n).includes(id), `${n} darf nicht ${id} sein`);
});

test('Preisdatenbank: Preis wird auf unsere Packung umgerechnet', () => {
  const m = (name, q, price) => match({ type: 'PRODUCT', name, q, price, cats: [] }, ING);
  assert.deepEqual(m('Spaghetti', 1000, 1.6), [['spaghetti', .8]]);
  assert.deepEqual(m('Tortilla Chips', 300, 1.2), []);
});

const pruefe = (o, wo) => {
  assert.ok(MARKETS[o.m], `${wo}: Markt ${o.m}`);
  assert.ok(D.test(o.v) && D.test(o.b) && o.v <= o.b, `${wo}: Zeitraum`);
  assert.ok(typeof o.n === 'string' && o.n.length > 1 && typeof o.q === 'string', `${wo}: Name`);
  assert.ok(o.p >= .05 && o.p <= 100, `${wo}: Preis ${o.p}`);
  if (o.a != null) assert.ok(o.a > 0 && o.a < o.p, `${wo}: App-Preis`);
};
test('angebote-hand.json ist sauber', () => {
  const l = JSON.parse(read('angebote-hand.json')), k = new Set();
  for (const o of l) { pruefe(o, o.n); assert.ok(D.test(o.stand), o.n); const y = [o.m, o.n, o.q, o.v].join('|'); assert.ok(!k.has(y), 'doppelt: ' + y); k.add(y); }
});
test('angebote.json ist sauber', () => {
  const j = JSON.parse(read('angebote.json')); assert.ok(j.o.length > 0);
  for (const o of j.o) { pruefe(o, `${o.m} ${o.n}`); assert.ok(o.g > 0, o.n); for (const z of o.z || []) assert.ok(ING[z], `${o.n}: ${z}`); }
});
test('das Repo verrät keine Filialnummer', () => assert.ok(!/edeka\.de\/maerkte\/\d+/.test(read('angebote.json') + read('README.md') + read('tools/angebote.mjs') + read('app.js'))));
