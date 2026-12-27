import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import { createHash } from 'node:crypto';import { read } from '../helper.mjs';
const lade = (konfig = "const KONFIG={url:'',schluessel:''};", host = '127.0.0.1') => { const log = [], x = vm.runInNewContext([read('data.js'), read('plan.js'), konfig, read('konto.js')].join('\n') + ';({sauber,kanon,pfadOk,regelnOk,schluesselOeffentlich,KONTO,KONFIG,ING,RBY,REC,ALLERG,matches,makePlan,filialLink})', { window: {}, location: { hostname: host }, atob, console: { error: t => log.push(t) } });return { ...x, log } };
const k = lade();
const j = x => JSON.parse(JSON.stringify(x));
const privat = { allergies: ['nuss'], dislikes: ['lauch'], diet: 'vegan', noPork: true, prof: { kcal: 2000 }, allergien: ['ei'], ziele: {}, irgendwas: 'neu' };

test('ohne Konfiguration ist nichts aktiv', () => { assert.deepEqual(j(k.KONTO), { an: false });assert.deepEqual(k.log, []) });

const jwt = role => ['{"alg":"HS256"}', JSON.stringify({ role, iss: 'supabase' }), 'x'].map(x => Buffer.from(x).toString('base64url')).join('.'), mit = (s, host) => lade(`const KONFIG={url:'https://x.supabase.co',schluessel:'${s}'};`, host);
test('geheime Schlüssel werden abgelehnt, öffentliche angenommen', () => {
  for (const s of ['sb_publishable_abc-123', jwt('anon')]) { const x = mit(s);assert.equal(x.KONTO.an, true, s);assert.deepEqual(x.log, []) }
  for (const s of ['sb_secret_abc', jwt('service_role'), 'irgendwas', 'a.b.c']) { const x = mit(s);assert.equal(x.KONTO.an, false, s);assert.match(x.log[0], /öffentliche Schlüssel/);assert.ok(!x.log[0].includes(s)) }
});

test('konfig.js im Repo enthält keinen geheimen Schlüssel', () => {
  const t = read('konfig.js'), { schluessel } = vm.runInNewContext(t + ';KONFIG', {});assert.ok(schluessel === '' || k.schluesselOeffentlich(schluessel));
  for (const [x] of t.replace(/^\s*\/\/.*$/gm, '').matchAll(/sb_secret_[\w-]*|eyJ[\w-]+\.[\w-]+\.[\w-]*/g)) assert.ok(k.schluesselOeffentlich(x), 'geheimer Schlüssel in konfig.js');
});

test('auf github.io bleiben Konten aus', () => {
  for (const h of ['kai.github.io', 'KAI.GitHub.io', 'github.io', 'kai.github.io.']) { const x = mit('sb_publishable_a', h);assert.equal(x.KONTO.an, false, h);assert.match(x.log[0], /github\.io/) }
  for (const h of ['wochentopf.pages.dev', 'github.io.example.org', 'notgithub.io']) assert.equal(mit('sb_publishable_a', h).KONTO.an, true, h);
});

test('Abneigungen mit Namen wie „constructor“ schließen nichts aus', () => {
  const s = { budget: 60, portions: 2, diet: 'alles', noPork: false, allergies: [], dislikes: ['constructor', 'toString'], maxTime: 0, oven: true, blender: true, cuisines: [], goals: [], markets: ['lidl'], prof: null };
  assert.equal(k.REC.filter(r => k.matches(r, s)).length, k.REC.length);assert.ok(k.makePlan([{}], s, { have: ['constructor'] }));
});

test('Tage im Plan sind echte Daten als Text', () => assert.deepEqual(j(k.sauber('app/plan', { id: 'a', s: {}, slots: [['2026-12-28'], '2026-99-99', 20261228, '2026-12-28'].map(d => ({ d, id: 'dal' })) }).slots), [{ d: '2026-12-28', id: 'dal' }]));
test('Pläne haben höchstens 21 Gerichte', () => assert.equal(k.sauber('app/plan', { id: 'a', s: {}, slots: Array.from({ length: 62 }, () => ({ d: '2026-12-28', id: 'dal' })) }).slots.length, 21));

test('gemeinsame Dokumente enthalten nur erlaubte Felder', () => {
  const s = { budget: 60, portions: 2, markets: ['lidl'], goals: ['protein'], ...privat }, erlaubt = ['apps', 'blender', 'budget', 'cuisines', 'deal', 'geraete', 'goals', 'markets', 'maxTime', 'mz', 'oven', 'portions', 'prep'];
  assert.ok(Object.keys(k.sauber('app/settings', s)).every(x => erlaubt.includes(x)));
  const p = k.sauber('app/plan', { id: 'p1', at: 1, c: 5, s, have: ['reis', 'gibtsnicht'], slots: [{ d: '2026-12-28', id: 'dal', lock: true, ...privat }], ...privat });
  assert.deepEqual(Object.keys(p).sort(), ['at', 'c', 'have', 'id', 's', 'slots']);assert.ok(Object.keys(p.s).every(x => erlaubt.includes(x)));
  assert.deepEqual(j(p.slots), [{ d: '2026-12-28', id: 'dal', lock: true }]);assert.deepEqual(j(p.have), ['reis']);
  assert.deepEqual(j(k.sauber('items/own-a', { k: 'own', id: 'a', v: { n: 'Kaffee', on: true, ...privat }, ...privat })), { k: 'own', id: 'a', v: { n: 'Kaffee', on: true } });
  assert.equal(k.sauber('items/allergies-a', { k: 'allergies', id: 'a', v: 'nuss' }), null);
});

test('Bewertungen und Reste: nur gültige Werte', () => {
  for (const v of [-1, 0, 1]) assert.deepEqual(j(k.sauber('items/bew-dal', { k: 'bew', id: 'dal', v })), { k: 'bew', id: 'dal', v });
  for (const [id, v] of [['dal', 2], ['dal', '1'], ['constructor', 1], ['gibtsnicht', 1]]) assert.equal(k.sauber('items/bew-' + id, { k: 'bew', id, v }), null);
  assert.deepEqual(j(k.sauber('app/plan', { id: 'a', s: {}, slots: [{ d: '2026-12-28', id: 'dal', lunch: true, rest: 'a' }, { d: '2026-12-28', id: 'dal', rest: 'a' }] }).slots).map(x => x.rest), ['a', true]);assert.equal(k.sauber('app/settings', { reste: 'nie' }).reste, 'nie');assert.equal(k.sauber('app/settings', { rm: 99 }).rm, 6);assert.ok(!('rm' in k.sauber('app/settings', { rm: 'x' })));assert.ok(!('reste' in k.sauber('app/settings', { reste: '<b>' })));
  assert.deepEqual(j(k.sauber('app/plan', { id: 'a', s: { prep: 99 }, slots: [{ d: '2026-12-28', id: 'dal', rest: 'ja' }] })), { id: 'a', at: 0, s: j(k.sauber('app/settings', { prep: 3 })), have: [], slots: [{ d: '2026-12-28', id: 'dal', rest: true }] });
});
test('Kinder in gemeinsamen Einstellungen: nur Zahlen je Altersgruppe, keine Namen oder Allergien', () => {
  const s = k.sauber('app/settings', { kinder: { klein: 2, baby: 1, schule: 0, gross: 99, constructor: 1, name: 'Mia' }, ohne: ['0a1b-2', '<b>', 5] });
  assert.deepEqual(j(s.kinder), { klein: 2, gross: 9 });assert.deepEqual(j(s.ohne), ['0a1b-2']);assert.ok(!('kinder' in k.sauber('app/settings', { kinder: 'x' })));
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
test('Mahlzeiten in gemeinsamen Einstellungen: nur bekannte Felder, ältere Stände werden übersetzt', () => {
  const m = x => j(k.sauber('app/settings', x).mz);
  assert.deepEqual(m({}), { a: {} });assert.deepEqual(m({ lunch: true }), { m: {}, a: {} });assert.deepEqual(m({ mz: { a: { kalt: true, p: 1, k: false, kcal: 5 }, f: { kalt: true, p: 99 }, x: {}, constructor: {} } }), { f: {}, a: { p: 1, k: false, kalt: true } });
  for (const x of [null, [], 'f', { f: 1 }, {}]) assert.deepEqual(m({ mz: x }), { a: {} });
  assert.deepEqual(j(k.sauber('app/plan', { id: 'a', s: {}, slots: [{ d: '2026-12-28', id: 'frskyr', frueh: 'x' }] }).slots), [{ d: '2026-12-28', id: 'frskyr', frueh: true }]);
});
test('Filialen: nur bekannte Märkte und nur echte Adressen dieses Marktes', () => {
  const f = x => j(k.sauber('app/settings', { filialen: x }).filialen ?? null);
  assert.deepEqual(f({ rewe: { n: ' Musterstadt\n', u: 'https://www.rewe.de/angebote/musterstadt/123/#x', kcal: 1 }, netto: { n: 'Mitte' } }), { rewe: { n: 'Musterstadt', u: 'https://www.rewe.de/angebote/musterstadt/123/' }, netto: { n: 'Mitte' } });
  for (const u of ['javascript:alert(1)', 'https://rewe.de.boese.example/', 'https://boese.example/rewe.de', 'https://www.rewe.de@boese.example/', 'https://xrewe.de/', 'data:text/html,x', 'https://www.rewe.de/"><img src=x>', 'https://www.rewe.de\\@boese.example/', '//boese.example', 'https://www.rewe.de:8443/x', 5]) assert.equal(f({ rewe: { u } }), null, String(u));
  for (const x of [null, [], 'x', { rewe: 1 }, { gibtsnicht: { n: 'a' } }, { constructor: { n: 'a' } }]) assert.equal(f(x), null);
  assert.equal(k.filialLink('rewe', 'http://REWE.de/a'), 'https://rewe.de/a');assert.ok(!('filialen' in k.sauber('app/plan', { id: 'a', s: { filialen: { rewe: { n: 'x' } } }, slots: [] }).s));
});

test('Eigene Rezepte und Zutaten: Pfade, Bereinigung und Verweise im Plan', () => {
  for (const p of ['rezepte/e-abc123', 'zutaten/e-abc123']) assert.ok(k.pfadOk(p), p);for (const p of ['rezepte/dal', 'zutaten/e-A', 'rezepte/e-abc', 'zutaten/e-abc123/x', 'rezepte/e-' + 'a'.repeat(31)]) assert.ok(!k.pfadOk(p), p);
  const z = k.sauber('zutaten/e-abc123', { n: '<b>Kohl', u: 'g', pack: 1, price: 1, a: 0, al: [], kind: '', g: 1, nw: [1, 0, 0, 0], mit: [], ...privat });assert.equal(z.n, '‹b›Kohl');assert.deepEqual(Object.keys(z).filter(x => x in privat), []);assert.equal(k.sauber('rezepte/e-abc123', { n: 'x' }), null);
  const pl = k.sauber('app/plan', { id: 'a', s: {}, have: ['e-abc123', 'quatsch'], slots: [{ d: '2026-12-28', id: 'e-abc123' }, { d: '2026-12-29', id: 'quatsch' }] });assert.deepEqual(j(pl.slots).map(x => x.id), ['e-abc123']);assert.deepEqual(j(pl.have), ['e-abc123']);assert.ok(k.sauber('items/bew-e-abc123', { k: 'bew', id: 'e-abc123', v: 1 }));
});
