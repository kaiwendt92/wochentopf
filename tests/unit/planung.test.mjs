import test from 'node:test';import assert from 'node:assert/strict';import { app, seeded, settings, slots } from '../helper.mjs';
const { ING, RBY, ALLERG, makePlan, cost, basket, buy, portion, needs } = app;
const plan = (o, x = {}) => makePlan(slots(x.n), settings(o), { rnd: seeded(x.seed || 7), own: x.own || {}, ...x });

test('Allergien: kein Gericht enthält das ausgeschlossene Allergen', () => {
  for (const a of Object.keys(ALLERG)) for (const seed of [1, 2, 3]) {
    const l = plan({ allergies: [a], budget: 80 }, { seed });
    assert.ok(l, a);
    for (const id of l) for (const z of Object.keys(RBY[id].z)) assert.ok(!ING[z].al.includes(a), `${a}: ${id} enthält ${z}`);
  }
});

test('mehrere Allergien zugleich', () => {
  const l = plan({ allergies: ['gluten', 'milch', 'ei'], budget: 80 });
  for (const id of l) assert.ok(!RBY[id].al.some(a => ['gluten', 'milch', 'ei'].includes(a)), id);
});

test('Ernährungsform wird eingehalten', () => {
  for (const id of plan({ diet: 'vegan' })) assert.ok(RBY[id].vegan, id);
  for (const id of plan({ diet: 'veggie' })) assert.ok(RBY[id].veg, id);
  for (const id of plan({ diet: 'fisch' })) assert.ok(!RBY[id].kinds.has('m') && !RBY[id].kinds.has('s'), id);
  for (const id of plan({ noPork: true })) assert.ok(!RBY[id].kinds.has('s'), id);
});

test('Abneigungen, Kochzeit und Backofen', () => {
  for (const id of plan({ dislikes: ['paprika', 'zwiebel'], maxTime: 30, oven: false, budget: 90 })) {
    assert.ok(!('paprika' in RBY[id].z) && !('zwiebel' in RBY[id].z), id);
    assert.ok(RBY[id].t <= 30 && !RBY[id].o, id);
  }
});

test('unerfüllbare Vorgaben ergeben null statt eines falschen Plans', () => assert.equal(plan({ dislikes: Object.keys(ING) }), null));

test('Budget wird eingehalten, wenn es realistisch ist', () => {
  for (const seed of [1, 2, 3, 4, 5]) { const s = settings({ budget: 45 }); assert.ok(cost(makePlan(slots(), s, { rnd: seeded(seed) }), s) <= 45.004, 'Lauf ' + seed); }
});

test('sieben Tage ergeben sieben verschiedene Gerichte', () => assert.equal(new Set(plan({})).size, 7));

test('festgehaltene Gerichte bleiben stehen', () => {
  const s = slots(4); s[1] = { id: 'dal', lock: true };
  assert.equal(makePlan(s, settings(), { rnd: seeded(3) })[1], 'dal');
});

test('festgehaltenes Gericht weicht einer neuen Allergie oder Ernährungsform', () => {
  const s = slots(3); s[0] = { id: 'bolognese', lock: true };
  assert.ok(!RBY[makePlan(s, settings({ allergies: ['gluten'] }), { rnd: seeded(3) })[0]].al.includes('gluten'));
  assert.ok(RBY[makePlan(s, settings({ diet: 'vegan' }), { rnd: seeded(3) })[0]].vegan);
});

test('eigene Portion trifft das Kalorienziel, andere essen normal', () => {
  const s = settings({ prof: { on: true, kcal: 2000, share: 40 } });
  for (const id of ['dal', 'bolognese', 'pquark']) { const f = portion(id, s); assert.ok(Math.abs(RBY[id].nut.kcal * f - 800) < 80, id); assert.ok(Math.abs(needs([id], s)[Object.keys(RBY[id].z)[0]] - RBY[id].z[Object.keys(RBY[id].z)[0]] * (1 + f) / 2) < 1e-6); }
  assert.equal(portion('dal', settings()), 1);
});

const off = (id, p, size, m = 'lidl') => ({ off: { [id]: [{ m, p, size, n: 'Test', q: '' }] } });
test('günstiges Angebot gewinnt, überteuertes nicht', () => {
  assert.equal(buy('butter', 250, settings(), off('butter', .79, 250)).src, 'off');
  assert.equal(buy('butter', 250, settings(), off('butter', 3.49, 250)).src, 'est');
  assert.equal(buy('butter', 250, settings(), off('butter', .79, 250, 'kaufland')).src, 'est', 'nicht gewählter Markt');
});
test('es wird genug gekauft', () => { const q = buy('kartoffeln', 1600, settings(), off('kartoffeln', .5, 1000)); assert.equal(q.k, 2); assert.equal(q.total, 1); });
test('eigener Preis hat Vorrang vor dem Richtpreis', () => assert.equal(buy('butter', 250, settings(), { mine: { 'lidl.butter': 2.5 } }).total, 2.5));

test('Vorrat und Vorhandenes kosten nichts', () => {
  const s = settings(); assert.ok(cost(['dal'], s, ['reis', 'linsenrot']) < cost(['dal'], s));
  assert.ok(!basket(['dal'], s).left.some(x => ING[x.id].a === 6));
});

test('Angebote bevorzugen nutzt mehr Angebote', () => {
  const o = { off: Object.fromEntries(['kartoffeln', 'rinderhack', 'brokkoli', 'feta', 'reis', 'paprika'].map(id => [id, [{ m: 'lidl', p: ING[id].price * .6, size: ING[id].pack * ING[id].g, n: id, q: '' }]])) };
  const n = deal => [1, 2, 3, 4, 5, 6].reduce((a, seed) => { const s = settings({ deal }); return a + basket(makePlan(slots(), s, { rnd: seeded(seed), own: o }), s, [], o).deals; }, 0);
  assert.ok(n(2) > n(0), `${n(2)} statt mehr als ${n(0)}`);
});
