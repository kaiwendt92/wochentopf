import test from 'node:test';import assert from 'node:assert/strict';import { app } from '../helper.mjs';
const { REC, ING, ALLERG, AISLES, CUISINE } = app;

test('Rezept-IDs sind eindeutig', () => assert.equal(new Set(REC.map(r => r.i)).size, REC.length));

test('jedes Rezept ist vollständig und plausibel', () => {
  for (const r of REC) {
    assert.ok(r.n && (CUISINE[r.k] || app.KAT[r.k]), r.i);
    assert.ok(r.t >= (r.art === 'fr' ? 5 : 10) && r.t <= 180, `${r.i}: Zeit ${r.t}`);
    assert.ok(r.s.length >= (r.art === 'fr' ? 2 : 3) && r.s.every(s => s.length > 20), `${r.i}: Schritte`);
    for (const [id, v] of Object.entries(r.z)) { assert.ok(ING[id], `${r.i}: Zutat ${id} fehlt`); assert.ok(v > 0, `${r.i}: ${id}`); }
    assert.ok(r.nut.kcal >= 350 && r.nut.kcal <= 1100, `${r.i}: ${r.nut.kcal} kcal`);
  }
});

test('Zutaten haben Preis, Regal und bekannte Allergene', () => {
  for (const g of Object.values(ING)) {
    assert.ok(g.price > 0 && g.pack > 0 && g.g > 0, g.id);
    assert.ok(AISLES[g.a], g.id);
    for (const a of g.al) assert.ok(ALLERG[a], `${g.id}: ${a}`);
  }
});

test('bekannte Allergenträger sind gekennzeichnet', () => {
  const soll = { spaghetti: 'gluten', couscous: 'gluten', milch: 'milch', feta: 'milch', magerquark: 'milch', eier: 'ei', cashew: 'nuss', erdnussbutter: 'erdnuss', tofu: 'soja', edamame: 'soja', lachs: 'fisch', thunfisch: 'fisch', garnelen: 'krebs', bruehe: 'sellerie', senf: 'senf', sojasauce: 'soja' };
  for (const [id, a] of Object.entries(soll)) assert.ok(ING[id].al.includes(a), `${id} braucht ${a}`);
  assert.ok(ING.sojasauce.al.includes('gluten'));
});

test('vegan und vegetarisch stimmen mit den Zutaten überein', () => {
  for (const r of REC) {
    const k = Object.keys(r.z).map(x => ING[x].kind);
    assert.equal(r.veg, !k.some(x => ['m', 's', 'f'].includes(x)), r.i);
    assert.equal(r.vegan, k.every(x => x === ''), r.i);
    if (r.vegan) for (const a of ['milch', 'ei', 'fisch', 'krebs']) assert.ok(!r.al.includes(a), `${r.i}: ${a}`);
  }
});

test('Frühstück und Kaltes: genug Auswahl, schnell, auch vegan und bei häufigen Allergien', () => {
  const da = (art, f) => REC.filter(r => r.art === art && f(r)).length;
  assert.ok(da('fr', () => 1) >= 15 && da('ka', () => 1) >= 15); for (const r of REC) if (r.art === 'ka') assert.ok(r.t <= 15 && !r.o, r.i);
  for (const art of ['fr', 'ka']) { assert.ok(da(art, r => r.vegan) >= 3, art); for (const a of Object.keys(ALLERG)) assert.ok(da(art, r => !r.al.includes(a)) >= 3, `${art} ohne ${a}`) }
});
