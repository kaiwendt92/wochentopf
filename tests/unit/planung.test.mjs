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

/* ---- Kochen für zwei Tage ---- */
const { kochslots, restetage, maxReste, zielSetzen, anteile, kcalAus } = app, tag = i => `2026-12-${28 + i}`, woche = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'];
test('Restetage: gleichmäßig, nie zwei hintereinander, nur nach einem Kochtag', () => {
  for (const [n, max] of [[7, 3], [6, 3], [2, 1], [1, 0]]) { const t = woche.slice(0, n); assert.equal(maxReste(t), max, n + ' Tage');
    for (let k = 0; k <= max; k++) { const r = restetage(t, k), i = [...r].map(d => t.indexOf(d)).sort((a, b) => a - b); assert.equal(r.size, k); assert.ok(!i.includes(0)); assert.ok(i.every((x, j) => !j || x - i[j - 1] > 1)); } }
  assert.equal(maxReste(['2026-12-28', '2026-12-30', '2027-01-01']), 0, 'Lücken: nichts wird zwei Tage alt');
  assert.deepEqual([...restetage(['2026-12-31', '2027-01-01'], 1)], ['2027-01-01'], 'über den Jahreswechsel');
});
test('Reste: gleiches Gericht wie am Vortag, zum Aufwärmen geeignet, doppelt eingekauft', () => {
  for (const lunch of [false, true]) for (const seed of [1, 2, 3]) {
    const re = restetage(woche, 3), sl = woche.flatMap(d => (lunch ? [{ d, lunch: true }, { d }] : [{ d }]).map(x => re.has(d) ? { ...x, rest: true } : x)), s = settings({ budget: 90, mz: lunch ? { m: {}, a: {} } : { a: {} } }), l = makePlan(sl, s, { rnd: seeded(seed) }), v = kochslots(sl);
    sl.forEach((x, i) => { if (!x.rest) return assert.equal(v[i], i); assert.equal(v[i], i - (lunch ? 2 : 1)); assert.equal(l[i], l[v[i]]); assert.ok(RBY[l[i]].auf, l[i]); });
    const koch = l.filter((_, i) => v[i] === i); assert.equal(new Set(koch).size, koch.length, 'Kochtage ohne Wiederholung');
  }
  assert.ok(Math.abs(needs(['dal', 'dal'], settings()).linsenrot - 2 * needs(['dal'], settings()).linsenrot) < 1e-9);
});
test('Abends kochen, mittags Reste: Standard bei zwei warmen Mahlzeiten, nie zweimal das gleiche Mittagessen', () => {
  const { resteArt, resteTage, resteFlag } = app, beide = { m: {}, a: {} }, bau = (s, t = woche) => { const re = resteTage(s, t); return t.flatMap(d => ['m', 'a'].map(k => ({ d, ...app.mzFlag(k), ...(re.has(d) ? resteFlag(s, k) : {}) }))) };
  assert.equal(resteArt(settings({ mz: beide })), 'mittag'); assert.equal(resteArt(settings({ mz: beide, prep: 2 })), 'mittag'); assert.equal(resteArt(settings({ mz: beide, prep: 2, reste: 'gleich' })), 'gleich'); assert.equal(resteArt(settings({ mz: beide, reste: 'nie' })), 'nie');
  assert.equal(resteArt(settings({ prep: 2, reste: 'nie' })), 'gleich', 'nur abends zählt die Zahl der Tage'); assert.equal(resteArt(settings()), 'nie'); assert.equal(resteArt(settings({ mz: { m: {}, a: { kalt: true } }, reste: 'mittag' })), 'nie', 'kaltes Abendessen');
  // Mittags kalt: so oft Reste wie Restetage gewünscht, nie zweimal abends das Gleiche
  const kalt = { m: { kalt: true }, a: {} }; assert.equal(resteArt(settings({ mz: kalt })), 'nie');
  for (const [o, n] of [[{ prep: 2 }, 2], [{ rm: 4 }, 4], [{ rm: 6, prep: 1 }, 6]]) { const s = settings({ budget: 90, mz: kalt, ...o }), sl = bau(s), l = makePlan(sl, s, { rnd: seeded(4) }), a = l.filter((_, i) => !sl[i].lunch); assert.equal(sl.filter(x => x.rest).length, n); assert.equal(new Set(a).size, 7);
    sl.forEach((x, i) => { if (x.lunch) x.rest ? assert.equal(l[i], l[i - 1]) : assert.equal(RBY[l[i]].art, 'ka'); }); }
  for (const seed of [1, 2, 3]) { const s = settings({ budget: 90, mz: beide }), sl = bau(s), l = makePlan(sl, s, { rnd: seeded(seed) }), v = kochslots(sl);
    sl.forEach((x, i) => { if (!x.lunch || i === 0) return assert.equal(v[i], i); assert.equal(x.rest, 'a'); assert.equal(v[i], i - 1); assert.equal(l[i], l[i - 1]); assert.ok(RBY[l[i]].auf); });
    const m = l.filter((_, i) => sl[i].lunch), k = l.filter((_, i) => v[i] === i); assert.equal(new Set(m).size, m.length); assert.equal(k.length, 8); assert.equal(new Set(k).size, 8); }
  assert.equal(resteTage(settings({ mz: beide }), ['2026-12-28', '2026-12-30']).size, 0, 'Lücke: nichts wird zwei Tage alt'); assert.equal(resteTage(settings({ mz: beide }), woche, 3).size, 3, 'nur so oft, wie Gerichte sich eignen');
  assert.deepEqual([...kochslots([{ d: '2026-12-28', lunch: true, rest: 'a' }, { d: '2026-12-28' }])], [0, 1], 'Reste nie vor dem Kochen');
});
test('Verschieben: nichts geht verloren, Reste bleiben am Tag nach dem Kochen', () => {
  const { verschieben, resteTage, resteFlag } = app; let ging = 0;
  for (const o of [{ mz: { f: {}, m: {}, a: {} } }, { mz: { m: { kalt: true }, a: {} }, rm: 2 }, { mz: { m: {}, a: {} }, reste: 'gleich', prep: 3 }, { mz: { a: {} }, prep: 2 }, { mz: { a: {} } }]) {
    const s = settings(o), re = resteTage(s, woche), sl = woche.flatMap(d => ['f', 'm', 'a'].filter(k => s.mz[k]).map(k => ({ d, ...app.mzFlag(k), ...(re.has(d) ? resteFlag(s, k) : {}) }))), v = kochslots(sl); sl.forEach((x, i) => { x.id = 'g' + v[i]; if (i % 5 === 1) x.lock = true }); if (!sl.at(-1).rest) sl.at(-1).id = null;
    const art = l => l.map((x, i) => [x.id, kochslots(l)[i] === i ? 'koch' : 'rest', !!x.lock].join()).sort(), vor = JSON.stringify(sl);
    for (let i = 0; i < sl.length; i++) for (let j = 0; j < sl.length; j++) { const n = verschieben(sl, i, j); assert.equal(JSON.stringify(sl), vor); if (!n) continue; ging++;
      assert.ok(!sl[i].rest && !sl[j].rest && !sl[i].frueh && !sl[j].frueh); assert.equal(n[j].id, sl[i].id); assert.deepEqual(art(n), art(sl)); assert.deepEqual(n.map(x => x.d + app.mzVon(x)), sl.map(x => x.d + app.mzVon(x)));
      const w = kochslots(n); n.forEach((x, k) => { if (x.rest) { assert.ok(w[k] < k); assert.equal(n[w[k]].id, x.id); } }); assert.deepEqual([...verschieben(n, j, i) || n].length, sl.length); } }
  assert.ok(ging > 150, String(ging));
  const p = [{ d: tag(0), id: 'A' }, { d: tag(1), lunch: true, id: 'A', rest: 'a' }, { d: tag(1), id: 'B' }, { d: tag(2), lunch: true, id: 'C' }, { d: tag(2), id: 'D' }];
  assert.deepEqual([...verschieben(p, 0, 2)].map(x => x.id), ['B', 'C', 'A', 'A', 'D'], 'das Mittagessen am neuen Resteplatz rückt nach'); assert.deepEqual([...verschieben(p, 2, 0)].map(x => x.id), ['B', 'C', 'A', 'A', 'D']);
  assert.equal(verschieben(p, 0, 4), null, 'letzter Abend: kein Mittag danach'); assert.equal(verschieben(p, 0, 3), null, 'mittags gekocht gibt es keine Reste vom Vorabend'); assert.equal(verschieben(p, 2, 1), null, 'auf Reste');
});
test('Reste folgen dem festgehaltenen Gericht und achten auf Allergien', () => {
  const sl = [{ d: tag(0), id: 'chilicc', lock: true }, { d: tag(1), rest: true, id: 'chilicc' }, { d: tag(2) }];
  assert.deepEqual([...makePlan(sl, settings(), { rnd: seeded(2) })].slice(0, 2), ['chilicc', 'chilicc']);
  const l = makePlan(sl, settings({ diet: 'vegan' }), { rnd: seeded(2) }); assert.equal(l[0], l[1]); assert.ok(RBY[l[0]].vegan);
});
test('„Nie wieder“ kommt nicht in neue Pläne, „Gern wieder“ öfter', () => {
  const nie = app.REC.slice(0, 40).map(r => r.i); for (const seed of [1, 2, 3]) assert.ok(!plan({}, { seed, nie }).some(i => nie.includes(i)));
  assert.ok(plan({}, { nie: app.REC.map(r => r.i) }), 'alles abgelehnt: lieber ein Plan als keiner');
  const n = gern => [1, 2, 3, 4, 5, 6].reduce((a, seed) => a + plan({}, { seed, gern }).filter(i => ['dal', 'chilicc', 'gulasch'].includes(i)).length, 0); assert.ok(n(['dal', 'chilicc', 'gulasch']) > n([]));
});

/* ---- Kalorien und Makros ---- */
test('Kalorien ändern die Makros, Makros ändern die Kalorien', () => {
  const g = zielSetzen({ on: true, v: 'aus' }, 'kcal', 2200); assert.deepEqual([g.p, g.c, g.f], [110, 275, 73]);
  zielSetzen(g, 'v', 'ei'); assert.deepEqual([g.p, g.c, g.f], [165, 220, 73]); assert.equal(g.kcal, 2200);
  zielSetzen(g, 'p', 200); assert.equal(g.v, 'eig'); assert.equal(g.kcal, kcalAus(g)); assert.equal(g.kcal, 200 * 4 + 220 * 4 + 73 * 9);
  const a = anteile(g); zielSetzen(g, 'kcal', 3000, a); assert.ok(Math.abs(kcalAus(g) - 3000) < 12); anteile(g).forEach((x, i) => assert.ok(Math.abs(x - a[i]) < 1));
  const vor = { ...g }; zielSetzen(g, 'kcal', 30, a); assert.deepEqual([g.p, g.c, g.f], [vor.p, vor.c, vor.f], 'Zwischenstand beim Tippen');
});

/* ---- Kinder ---- */
test('Kinder zählen nach Alter anteilig, Babys gar nicht', () => {
  const { esser, kinderZahl } = app, s = settings({ kinder: { klein: 1, schule: 2, baby: 3, constructor: 5 } });
  assert.equal(esser(s), 2 + .45 + 1.5); assert.equal(kinderZahl(s), 3); assert.equal(esser(settings()), 2);
  const z = Object.keys(RBY.dal.z)[0]; assert.ok(Math.abs(needs(['dal'], s)[z] / needs(['dal'], settings())[z] - 3.95 / 2) < 1e-9);
  const p = { on: true, kcal: 2000, share: 40 }; assert.ok(Math.abs(app.portion('dal', { ...s, prof: p }) - app.portion('dal', settings({ prof: p }))) < 1e-9, 'eigene Portion bleibt gleich');
});

/* ---- Allergie gegen einzelne Zutaten ---- */
test('Zutaten-Allergie: Zutat und Verwandtes kommen nirgends vor, auch nicht in festgehaltenen Gerichten', () => {
  for (const x of app.SIPPE) for (const z of x[1]) assert.ok(ING[z], z);
  assert.deepEqual([...app.allergieZutaten('z_aubergine')], ['aubergine']); assert.ok(app.allergieZutaten('z_kirschtomaten').includes('passata')); assert.ok(app.allergieZutaten('z_tomatendose').includes('kirschtomaten'));
  for (const a of ['z_aubergine', 'z_passata', 'z_zwiebel', 'z_chili', 'z_haehnchen']) { const weg = app.allergieZutaten(a), s = [{ id: 'auberginenofen', lock: true }, ...slots(5)];
    for (const seed of [1, 2]) { const l = makePlan(s, settings({ allergies: [a], budget: 90 }), { rnd: seeded(seed) }); if (l) for (const id of l) assert.ok(!weg.some(z => z in RBY[id].z), `${a}: ${id}`); } }
  assert.ok(app.allergieOk('z_aubergine')); for (const a of ['z_gibtsnicht', 'z_constructor', 'aubergine', '', null]) assert.ok(!app.allergieOk(a)); assert.equal(app.allergieName('z_aubergine'), 'Aubergine');
});
test('Mengen nach Zielen im Haushalt: 1850 und 1400 kcal statt zwei gleicher Portionen, Baby zählt nicht', () => {
  const s = settings({ portions: 2, kinder: { baby: 1 } }), m = { n: 2, tag: 3250 }, e = app.eaters('dal', { ...s, mengen: m });
  assert.equal(app.eaters('dal', s), 2);assert.ok(Math.abs(e - 1300 / RBY.dal.nut.kcal) < .01);assert.ok(app.eaters('dal', { ...s, mengen: { n: 1, tag: 1400 } }) > 1.6);
  assert.ok(Math.abs(app.eaters('dal', { ...s, lunch: true, mengen: { n: 2, tag: 100 } }) - 1.2) < .01, 'Untergrenze');assert.ok(app.eaters('dal', { ...s, portions: 1, mengen: m }) < 1);assert.equal(app.eaters('dal', { ...s, mengen: null }), 2);
});

/* ---- Frühstück, Mittag, Abend ---- */
const alleMz = (o = {}) => woche.flatMap(d => ['f', 'm', 'a'].map(k => ({ d, ...app.mzFlag(k), ...o })));
test('Drei Mahlzeiten: jede aus dem richtigen Topf, höchstens drei Frühstückssorten, im Budget', () => {
  for (const seed of [1, 2, 3]) { const s = settings({ budget: 110, mz: { f: {}, m: {}, a: { kalt: true } } }), sl = alleMz(), l = makePlan(sl, s, { rnd: seeded(seed) });
    l.forEach((id, i) => assert.equal(RBY[id].art, { f: 'fr', m: 'wa', a: 'ka' }[app.mzVon(sl[i])], id));
    const f = l.filter((_, i) => sl[i].frueh); assert.equal(new Set(f).size, 3); assert.notEqual(f[0], f[1]); assert.equal(f[0], f[3]);
    for (const k of ['m', 'a']) { const x = l.filter((_, i) => app.mzVon(sl[i]) === k); assert.equal(new Set(x).size, 7, k) }
    const c = cost(l.map((id, i) => [id, app.mzVon(sl[i])]), s); assert.ok(c <= 110, `${c} €`); }
});
test('Allergien und Ernährung gelten bei jeder Mahlzeit, lieber kein Plan als ein falscher', () => {
  const mz = { f: {}, m: { kalt: true }, a: {} };
  for (const o of [{ allergies: ['gluten', 'milch'] }, { diet: 'vegan' }, { allergies: ['ei', 'nuss', 'soja'] }, { allergies: ['z_banane'] }]) { const s = settings({ mz, budget: 150, ...o }), l = makePlan(alleMz(), s, { rnd: seeded(4) }); assert.ok(l); for (const id of l) assert.ok(app.matches(RBY[id], s), id); }
  assert.equal(makePlan(alleMz(), settings({ mz, dislikes: app.REC.filter(r => r.art === 'fr').flatMap(r => Object.keys(r.z)) }), { rnd: seeded(4) }), null);
});
test('Frühstück: Sorten bleiben beim Neumischen zusammen, Festgehaltenes bleibt', () => {
  const sl = woche.map((d, i) => ({ d, frueh: true, id: i < 5 ? 'frskyr' : 'frquark', ...(i === 2 ? { lock: true } : {}) })), l = makePlan(sl, settings({ mz: { f: {} } }), { rnd: seeded(1) });
  assert.ok(l.slice(0, 5).every(x => x === 'frskyr')); assert.equal(l[5], l[6]); assert.notEqual(l[5], 'frskyr');
});
test('Tagesziel verteilt sich, Mitesser zählen je Mahlzeit', () => {
  const s = settings({ portions: 2, kinder: { schule: 1 }, mz: { f: {}, m: { p: 1, k: false }, a: {} }, prof: { on: true, kcal: 2000 } });
  assert.deepEqual(['f', 'm', 'a'].map(k => Math.round(app.target(s, k).kcal)), [500, 700, 600]); assert.equal(Math.round(app.target(settings({ prof: s.prof }), 'a').kcal), 800);
  const o = { ...s, prof: null }; assert.equal(app.eaters('dal', o, 'm'), 1); assert.equal(app.eaters('dal', o, 'a'), 2.75); assert.equal(app.eaters('dal', { ...o, portions: 1, mz: { m: { p: 4 } } }, 'm'), 1.75);
  assert.ok(Math.abs(needs([['dal', 'm'], ['dal', 'a']], o).linsenrot - RBY.dal.z.linsenrot * 3.75 / 2) < 1e-9);
});
