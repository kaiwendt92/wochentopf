import test from 'node:test';import assert from 'node:assert/strict';import { app, seeded, settings, slots } from '../helper.mjs';
const { ING, REC, RBY, eigenZutat, eigenRezept, eigenEinsetzen, eigenPlatz, fremdEinsetzen, kopieBauen, safe, matches, makePlan, klar, needs, cost } = app, j = x => JSON.parse(JSON.stringify(x));
const zut = (o = {}) => ({ n: 'Rosenkohl', u: 'g', pack: 500, price: 1.99, a: 0, al: [], kind: '', g: 1, nw: [39, 4.5, 2.3, .3], mit: [], ...o }), rez = (o = {}) => ({ n: 'Rosenkohlpfanne', k: 'de', t: 25, p: 4, z: { 'e-rosen1': 400, kartoffeln: 300 }, s: ['Schneiden.', 'Braten.'], ...o });
const setze = (z = {}, r = {}) => eigenEinsetzen({ 'e-rosen1': zut(z) }, { 'e-pfanne': rez(r) }), n0 = REC.length, i0 = Object.keys(ING).length;
test.afterEach(() => { eigenEinsetzen(); fremdEinsetzen(); assert.equal(REC.length, n0); assert.equal(Object.keys(ING).length, i0); assert.ok(!Object.keys(RBY).some(x => x.startsWith('e-'))) });

test('Eigene Texte enthalten nie Zeichen, die im HTML etwas bedeuten', () => {
  for (const x of ['<img src=x onerror=alert(1)>', '"><script>', "' onclick='x", '&lt;b&gt;', '`${x}`', '\u202Eabc\u0000\n<svg/onload=1>']) { const t = klar(x, 200); assert.ok(!/[<>"'`\n\u202E\u0000]|&[#\w]+;/.test(t), t);
    setze({ n: 'A ' + x }, { n: 'B ' + x, s: ['C ' + x] }); assert.ok(!/[<>"'`]/.test(ING['e-rosen1'].n + RBY['e-pfanne'].n + RBY['e-pfanne'].s.join())); }
  assert.equal(klar('  Penne   all\'arrabbiata & Käse ', 80), 'Penne all’arrabbiata & Käse'); assert.equal(klar('😀'.repeat(9), 3), '😀😀😀');
});
test('Unvollständiges oder Unbekanntes wird abgelehnt', () => {
  assert.ok(eigenZutat(zut())); assert.ok(eigenRezept(rez()));
  for (const o of [{ n: '' }, { n: 5 }, { al: undefined }, { al: ['lupine'] }, { al: ['__proto__'] }, { mit: undefined }, { mit: ['unbekannt'] }, { mit: ['e-rosen1'] }, { mit: ['constructor'] }, { kind: undefined }, { kind: 'x' }, { u: 'Kilo' }, { pack: 0 }, { pack: '500' }, { pack: Infinity }, { price: -1 }, { a: 9 }, { a: 1.5 }, { a: '0' }, { nw: [1, 2, 3] }, { nw: [100, 60, 60, 0] }, { nw: [NaN, 0, 0, 0] }, { u: 'Stk', g: 0 }]) assert.equal(eigenZutat(zut(o)), null, JSON.stringify(o));
  for (const o of [{ n: ' ' }, { k: 'xx' }, { k: 'constructor' }, { t: 0 }, { p: 13 }, { z: {} }, { z: { kartoffeln: -1 } }, { z: { kartoffeln: '5' } }, { z: { 'A B': 1 } }, { z: { __PROTO__: 1 } }, { s: [] }, { s: ['x', 5] }, { s: Array(31).fill('x') }, { z: Object.fromEntries(Array.from({ length: 41 }, (_, i) => ['e-aaaaa' + (100 + i), 1])) }]) assert.equal(eigenRezept(rez(o)), null, JSON.stringify(o));
  for (const x of [null, [], 'x', 5]) { assert.equal(eigenZutat(x), null); assert.equal(eigenRezept(x), null) }
  const z = j(eigenZutat({ ...zut(), allergies: ['ei'], col: 'red;x' })); assert.ok(!('allergies' in z) && !('col' in z)); assert.deepEqual(j(eigenZutat(z)), z); const r = j(eigenRezept(rez({ quelle: 1 }))); assert.ok(!('quelle' in r)); assert.deepEqual(j(eigenRezept(r)), r);
});
test('Eigene Kennungen überdecken nie etwas aus der App', () => {
  const vor = ING.kartoffeln, dal = RBY.dal; eigenEinsetzen({ kartoffeln: zut(), 'e-x': zut(), 'E-GROSS1': zut() }, { dal: rez(), constructor: rez() }); assert.equal(ING.kartoffeln, vor); assert.equal(RBY.dal, dal); assert.equal(REC.length, n0);
});
test('Allergien, Ernährung und Abneigungen gelten auch für eigene Zutaten', () => {
  const ok = (o, s) => { setze(o); return safe(RBY['e-pfanne'], settings(s)) }, mag = (o, s) => { setze(o); return matches(RBY['e-pfanne'], settings(s)) };
  assert.ok(ok({}, { diet: 'vegan', allergies: Object.keys(app.ALLERG) }));
  assert.ok(!ok({ al: ['nuss'] }, { allergies: ['nuss'] })); assert.ok(!ok({ mit: ['pesto'] }, { allergies: ['nuss'] }), 'Allergene der Bestandteile'); assert.ok(!ok({ mit: ['speck'] }, { noPork: true })); assert.ok(!ok({ mit: ['speck'] }, { diet: 'fisch' }));
  assert.ok(!ok({ al: ['milch'] }, { diet: 'vegan' }), 'Milch angekreuzt, aber „rein pflanzlich“'); assert.ok(!ok({ al: ['fisch'] }, { diet: 'veggie' })); assert.ok(!ok({ kind: 's' }, { noPork: true })); assert.ok(!ok({ kind: 'm' }, { diet: 'fisch' })); assert.ok(ok({ kind: 'f' }, { diet: 'fisch' }));
  assert.ok(ok({}, { allergies: ['z_paprika'] })); assert.ok(!ok({ mit: ['paprikapulver'] }, { allergies: ['z_paprika'] }), 'Verwandtes in den Bestandteilen');
  for (const [n, a] of [['Cocktailtomaten', 'z_kirschtomaten'], ['Tomatenflocken', 'z_tomatendose'], ['Zwiebelpulver', 'z_lauch'], ['Kürbiskernöl', 'z_hokkaido'], ['Geräucherter Lachs', 'z_lachs']]) assert.ok(!ok({ n }, { allergies: [a] }), `${n} bei ${a}`);
  for (const [n, al, a] of [['Nussmus', 'nuss', 'z_cashew'], ['Rührei', 'ei', 'z_eier'], ['Räucherfisch', 'fisch', 'z_lachs'], ['Meeresfrüchte', 'krebs', 'z_garnelen'], ['Kefir', 'milch', 'z_milch']]) { assert.ok(!ok({ n, al: [al] }, { allergies: [a] }), `${n} bei ${a}`); assert.ok(ok({ n, al: [al] }, { allergies: ['z_paprika'] }), n) }
  assert.ok(!mag({ mit: ['champignons'] }, { dislikes: ['champignons'] })); assert.ok(mag({}, { dislikes: ['champignons'] })); assert.ok(!app.allergieOk('z_e-rosen1'));
});
test('Fehlt eine Zutat, wird das Rezept nie eingeplant', () => {
  eigenEinsetzen({}, { 'e-pfanne': rez() }); const r = RBY['e-pfanne']; assert.ok(r.defekt); assert.ok(!safe(r, settings())); assert.ok(!matches(r, settings())); assert.ok(cost(['e-pfanne'], settings()) > 0);
  eigenEinsetzen({ 'e-rosen1': { ...zut(), al: ['neu'] } }, { 'e-pfanne': rez({ z: { constructor: 1, kartoffeln: 2 } }) }); assert.ok(RBY['e-pfanne'].defekt);
  const p = eigenPlatz('e-gibtsnicht'); assert.ok(p.defekt); assert.ok(!safe(p, settings())); assert.deepEqual(j(needs(['e-gibtsnicht'], settings())), {}); assert.equal(eigenPlatz('gibtsnicht'), undefined);
});
test('Nährwerte, Bedarf und Preis werden wie bei den Rezepten der App berechnet', () => {
  setze(); const r = RBY['e-pfanne']; assert.equal(r.nut.kcal, Math.round((400 * 39 + 300 * ING.kartoffeln.kcal) / 200)); assert.equal(needs(['e-pfanne'], settings({ portions: 4 }))['e-rosen1'], 800);
  const ohne = cost(['e-pfanne'], settings(), ['kartoffeln']); assert.ok(ohne > 1 && ohne < 3); assert.ok(r.vegan);
});
test('Der Planer nimmt eigene Rezepte, gelöschte nur noch, wenn sie festgehalten sind', () => {
  const viele = Object.fromEntries(Array.from({ length: 8 }, (_, i) => ['e-eigen' + (10 + i), rez({ n: 'Eigen ' + i, auf: true })])); eigenEinsetzen({ 'e-rosen1': zut() }, viele); let da = 0;
  for (let i = 0; i < 25; i++) da += makePlan(slots(7), settings(), { rnd: seeded(i) }).filter(x => x.startsWith('e-')).length; assert.ok(da > 0, 'nie eingeplant');
  setze({}, { weg: true }); assert.ok(!REC.some(r => r.eigen)); const l = makePlan([{ id: 'e-pfanne', lock: true }, {}, {}], settings(), { rnd: seeded(3) }); assert.equal(l[0], 'e-pfanne'); assert.equal(new Set(l).size, 3);
  for (let i = 0; i < 10; i++) { setze({ al: ['ei'] }); assert.ok(!makePlan(slots(7), settings({ allergies: ['ei'] }), { rnd: seeded(i), gern: ['e-pfanne'], favs: ['e-pfanne'] }).includes('e-pfanne')) }
});

test('Alkohol zählt wie ein Allergen, Sojasauce ausdrücklich nicht', () => {
  const s = settings({ allergies: ['alkohol'] }); setze({ n: 'Weißwein', al: ['alkohol'] }); assert.ok(!safe(RBY['e-pfanne'], s)); setze(); assert.ok(safe(RBY['e-pfanne'], s));
  for (const r of REC) if ('sojasauce' in r.z) assert.ok(safe(r, s), r.i);
});

const U = '11111111-2222-4333-8444-555555555555', oeff = (z = {}, r = {}, o = {}) => ({ id: U, von: 'Anna', geaendert_am: '2026-12-28', mein: false, aus: false, inhalt: { rezept: rez(r), zutaten: { 'e-rosen1': zut(z) } }, ...o });
test('Öffentliche Rezepte: nur lesbare erscheinen, nie im Planer, nie mit HTML', () => {
  const [x] = fremdEinsetzen([oeff({ n: '<i>Kohl' }, { n: '<img src=x>' }, { von: '<b onclick=x>Anna"' })]), r = RBY[x.rid]; assert.ok(!/[<>"]/.test(x.von + r.n + Object.keys(r.z).map(i => ING[i].n)));
  assert.ok(!REC.some(y => y.i.startsWith('f-'))); assert.ok(r.weg); assert.ok(!app.allergieOk('z_f-' + U + '-e-rosen1')); assert.ok(!safe(RBY[fremdEinsetzen([oeff({ al: ['nuss'] })])[0].rid], settings({ allergies: ['nuss'] })));
  for (const [n, a] of [['Erdnussmus', 'erdnuss'], ['Rührei', 'ei'], ['Weißwein', 'alkohol']]) { assert.ok(!safe(RBY[fremdEinsetzen([oeff({ n })])[0].rid], settings({ allergies: [a] })), n); assert.deepEqual(j(Object.values(kopieBauen(U, oeff({ n }).inhalt, {}, () => 'e-neu001').zutaten)[0].al), [a]) }
  assert.deepEqual(j(fremdEinsetzen([oeff({ mit: ['f-' + U + '-e-rosen1'] })])), []);
  for (const y of [oeff({ al: ['neu'] }), oeff({}, { z: { unbekannt: 1 } }), oeff({}, {}, { id: 'x' }), oeff({}, {}, { id: U + '"' }), oeff({}, {}, { inhalt: null }), oeff({}, {}, { inhalt: { rezept: rez(), zutaten: {} } }), null, 5, oeff({}, { z: { 'e-constructor': 1 } })]) assert.deepEqual(j(fremdEinsetzen([y])), []);
  setze(); fremdEinsetzen([oeff({ n: 'Anders' })]); assert.equal(ING['e-rosen1'].n, 'Rosenkohl', 'eigene Zutat mit gleicher Kennung bleibt'); fremdEinsetzen(); assert.ok(!Object.keys(ING).concat(Object.keys(RBY)).some(i => i.startsWith('f-')));
});
test('Übernehmen: fehlende Zutaten kommen dazu, eigene nur bei mindestens gleicher Strenge weiter', () => {
  let nr = 0; const id = () => 'e-neu00' + nr++, k = (z, eigene, r) => j(kopieBauen(U, oeff(z, r).inhalt, eigene, id));
  let x = k({}, {}); assert.deepEqual(Object.values(x.zutaten).map(z => z.n), ['Rosenkohl']); assert.equal(x.rezept.z[Object.keys(x.zutaten)[0]], 400); assert.equal(x.rezept.z.kartoffeln, 300); assert.equal(x.rezept.aus, U); eigenEinsetzen(x.zutaten, { 'e-kopie1': x.rezept }); assert.ok(!RBY['e-kopie1'].defekt); assert.equal(RBY['e-kopie1'].roh.aus, U);
  x = k({}, { 'e-meins1': zut({ n: 'rosenkohl', al: ['senf'], price: 9 }) }); assert.deepEqual(x.zutaten, {}); assert.equal(x.rezept.z['e-meins1'], 400);
  for (const [z, e] of [[{ al: ['nuss'] }, {}], [{ mit: ['paprika'] }, {}], [{ kind: 's' }, {}], [{ u: 'ml' }, {}], [{}, { weg: true }]]) { x = k(z, { 'e-rosen1': zut(e) }); assert.equal(Object.keys(x.zutaten).length, 1, JSON.stringify([z, e])); const n = Object.values(x.zutaten)[0]; assert.deepEqual([n.al, n.mit, n.kind], [z.al || [], z.mit || [], z.kind || '']); assert.equal(n.n, e.weg ? 'Rosenkohl' : 'Rosenkohl (2)'); assert.ok(!x.rezept.z['e-rosen1']) }
  for (const y of [null, {}, { rezept: rez(), zutaten: {} }, { rezept: rez({ z: { unbekannt: 1 } }), zutaten: {} }]) assert.equal(kopieBauen(U, y, {}, id), null);
});
