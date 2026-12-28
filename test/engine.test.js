const { test } = require('node:test'), assert = require('node:assert/strict');
const E = require('../js/engine.js'), { DEMO_ITEMS, CATALOG } = require('../js/demo.js');
const now = new Date(2026, 11, 27, 9), { Taste } = E;
const closet = () => DEMO_ITEMS.map(i => ({ ...i, status: 'clean', last: E.iso(new Date(now - i.ago * 864e5)) }));
const rng = (s = 5) => () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const ctx = (occ, hi, lo, rain = 0) => ({ occ, hi, lo, rain, now }), types = l => Object.values(l.look).map(i => i.type);
const days = (...d) => d.map(([occs, hi, lo, rain = 0]) => ({ occs, hi, lo, rain }));

test('every sample and catalog piece has a known type and a readable colour', () => { for (const i of [...DEMO_ITEMS, ...CATALOG]) { assert.ok(E.TYPES[i.type], i.id || i.name); assert.match(i.color, /^#[0-9a-f]{6}$/); } assert.equal(new Set(DEMO_ITEMS.map(i => i.id)).size, DEMO_ITEMS.length); });
test('colour names match what a person would say', () => { for (const [h, n] of [['#1b1c1e', 'black'], ['#f2f1ec', 'white'], ['#26314d', 'navy'], ['#6b1f2e', 'burgundy'], ['#c2a57e', 'tan'], ['#5f6547', 'olive']]) assert.equal(E.colorName(h), n); });

test('freezing weather gets a real coat and never shorts', () => { for (const l of E.threeLooks(closet(), ctx('weekend', 25, 8)).picks) { assert.ok(types(l).some(t => ['parka', 'puffer'].includes(t)), types(l).join()); assert.ok(!types(l).includes('shorts')); } });
test('hot weather gets no jacket', () => { for (const l of E.threeLooks(closet(), ctx('weekend', 95, 78)).picks.slice(0, 2)) assert.ok(!l.look.outer && !l.look.mid); });
test('rain favours shoes or a jacket that can take it', () => { const l = E.generate(closet(), ctx('weekend', 58, 48, 95)).looks[0].look; assert.ok(E.TYPES[l.shoes.type].rain >= .6 || l.outer && E.TYPES[l.outer.type].rain >= .5); });
test('formal means blazer, button-down and dress pants', () => { const t = types(E.generate(closet(), ctx('formal', 68, 60)).looks[0]); for (const k of ['blazer', 'oxford', 'trousers']) assert.ok(t.includes(k)); });
test('gym looks use gym clothes', () => { const t = types(E.generate(closet(), ctx('gym', 70, 66)).looks[0]); assert.ok(t.includes('runner') && !t.includes('jeans')); });

test('dirty, packed and at-the-cleaners pieces are left out', () => { const c = closet().map(i => ['tee-white', 'jn-indigo', 'bt-chelsea'].includes(i.id) ? { ...i, status: { 'tee-white': 'wash', 'jn-indigo': 'cleaner', 'bt-chelsea': 'packed' }[i.id] } : i);
  for (const l of E.generate(c, ctx('weekend', 55, 45)).looks) for (const id of E.idsOf(l)) assert.ok(!['tee-white', 'jn-indigo', 'bt-chelsea'].includes(id)); });
test('holding a piece keeps it, even off dress code, and a ban removes it', () => { const c = closet(); assert.ok(E.generate(c, ctx('work', 60, 50), { hold: { bottom: 'jg-black' } }).looks.every(l => l.look.bottom.id === 'jg-black')); assert.ok(E.generate(c, ctx('work', 60, 50), { ban: new Set(['ch-khaki']) }).looks.every(l => l.look.bottom.id !== 'ch-khaki')); });
test('holding a slot empty removes the layer', () => assert.ok(E.generate(closet(), ctx('work', 60, 50), { hold: { outer: 'none' } }).looks.every(l => !l.look.outer)));
test('three looks are really different', () => { const p = E.threeLooks(closet(), ctx('work', 50, 36)).picks; assert.equal(p.length, 3); assert.equal(new Set(p.map(l => l.key)).size, 3); });
test('an empty or tiny closet returns nothing instead of failing', () => { for (const c of [[], closet().slice(0, 3)]) { assert.deepEqual(E.threeLooks(c, ctx('work', 50, 36)).picks, []); assert.equal(E.pickPair(c, ctx('work', 50, 36), Taste.fresh()), null); } });
test('unknown garment types from old data are ignored', () => assert.ok(E.generate([...closet(), { id: 'x', type: 'spacesuit', color: '#fff' }], ctx('work', 50, 36)).looks.length));
test('a huge closet stays under the work cap', () => { const big = Array.from({ length: 8 }, (_, k) => closet().map(i => ({ ...i, id: i.id + k }))).flat(), t = Date.now(), r = E.generate(big, ctx('weekend', 50, 36)); assert.ok(r.capped && r.tried <= 400000 && r.looks.length); assert.ok(Date.now() - t < 4000); });

test('wearing a tee sends it to the wash; laundry brings it back', () => { let c = E.wear(closet(), ['tee-white', 'jn-indigo'], now); const g = id => c.find(i => i.id === id); assert.equal(g('tee-white').status, 'wash'); assert.equal(g('jn-indigo').status, 'clean'); assert.equal(g('jn-indigo').last, '2026-12-27'); assert.equal(g('jn-indigo').wears, 53); c = E.launder(c); assert.equal(g('tee-white').status, 'clean'); });

/* A made-up person with fixed hidden tastes answers the A or B questions. */
function train(active, picks, seed = 5) { const r = rng(seed), truth = E.FEATS.map((_, i) => [1.6, 0, -1.8, 1.2, 0, .8, -1.2, 0, 1, 0, 0, 1.4, 0, .6][i]), c = closet(), x = ctx('weekend', 52, 36), pool = E.generate(c, { ...x, noFresh: true }, { keep: 1600, floor: .5 }).looks, u = l => l.phi.reduce((s, v, i) => s + v * truth[i], 0), any = () => pool[Math.floor(r() * pool.length)]; let t = Taste.fresh();
  for (let k = 0; k < picks; k++) { const q = active ? E.pickPair(c, x, t, new Set(), r) : { a: any(), b: any() }, w = r() < 1 / (1 + Math.exp(-(u(q.a) - u(q.b)) * 2)) ? [q.a, q.b] : [q.b, q.a]; t = Taste.learn(t, w[0].phi, w[1].phi); }
  let ok = 0, n = 0; while (n < 800) { const a = any(), b = any(); if (Math.abs(u(a) - u(b)) < .15) continue; n++; if (Taste.prob(t, a.phi.map((v, i) => v - b.phi[i])) > .5 === u(a) > u(b)) ok++; } return { t, acc: ok / n }; }
test('taste model learns a hidden preference from 25 picks', () => { const { t, acc } = train(true, 25); assert.ok(acc > .78, 'accuracy ' + acc); assert.ok(Taste.sure(t) > .15); assert.equal(t.n, 25); });
test('confidence only goes up and starts at zero', () => { let t = Taste.fresh(), p = Taste.sure(t); assert.equal(p, 0); const L = E.generate(closet(), ctx('weekend', 52, 36)).looks; for (let i = 0; i < 20; i++) { t = Taste.learn(t, L[i].phi, L[i + 40].phi); assert.ok(Taste.sure(t) >= p); p = Taste.sure(t); } });
test('taste state survives a save and load', () => { const { t } = train(true, 6), u = JSON.parse(JSON.stringify(t)); assert.deepEqual(Taste.weights(u), Taste.weights(t)); });

const trip = { bag: 'carryon', workouts: 2, days: days([['work'], 50, 34], [['work', 'dinner'], 52, 36], [['work'], 47, 33, 60], [['weekend', 'dinner'], 55, 38], [['weekend'], 54, 37]) };
test('packing covers every plan, respects wash limits and beats packing the best look for each day', () => { const c = closet(), p = E.pack(c, trip, Taste.fresh()); assert.equal(p.missing.length, 0); assert.equal(p.plan.length, 9); assert.ok(p.plan.every(q => q.look)); assert.ok(p.total < p.naive.litres * .85, `${p.total} vs ${p.naive.litres}`); assert.ok(p.fits);
  const by = new Map(c.map(i => [i.id, i])); for (const [id, n] of Object.entries(p.uses)) { const w = E.TYPES[by.get(id).type].wash; if (w) assert.ok(n <= w, `${id} worn ${n} of ${w}`); } });
test('packing says what it cannot cover', () => { const p = E.pack(closet(), { bag: 'backpack', workouts: 0, days: days([['formal'], 20, 5]) }, Taste.fresh()); assert.equal(p.missing.length, 1); assert.equal(p.missing[0].occ, 'formal'); });

test('gap map finds the hole the sample closet really has', () => { const c = closet(), cov = E.drain(E.coverageSteps(c, Taste.fresh())), at = (o, t) => cov.cells.find(x => x.occ === o && x.t === t).n; assert.equal(cov.cells.length, 25); assert.equal(at('formal', 32), 0); assert.ok(at('weekend', 50) > 100);
  const r = E.drain(E.candidateSteps(c, cov, CATALOG, Taste.fresh())), coat = r.find(x => x.item.name === 'Camel overcoat'), tee = r.find(x => x.item.name === 'Another black tee'); assert.equal(coat.cell.occ, 'formal'); assert.ok(coat.val > tee.val); assert.equal(tee.twin.id, 'tee-black'); });
test('unlock counts equal a full recount with the piece added', () => { const c = closet(), cov = E.drain(E.coverageSteps(c, Taste.fresh())), cand = { ...CATALOG[2] }, r = E.drain(E.candidateSteps(c, cov, [cand], Taste.fresh()))[0], after = E.drain(E.coverageSteps([...c, { ...cand, status: 'clean' }], Taste.fresh())); assert.equal(after.total - cov.total, r.plus); });

test('a piece can override dress level, warmth and wash count', () => { const c = closet().map(i => i.id === 'tee-white' ? { ...i, wash: 3 } : i.id === 'jn-black' ? { ...i, f: 1 } : i); let w = E.wear(c, ['tee-white'], now); assert.equal(w.find(i => i.id === 'tee-white').status, 'clean'); w = E.wear(E.wear(w, ['tee-white'], now), ['tee-white'], now); assert.equal(w.find(i => i.id === 'tee-white').status, 'wash'); assert.ok(E.generate(c, ctx('work', 60, 50)).looks.every(l => l.look.bottom.id !== 'jn-black')); });
test('partners go with the piece, come from other slots and leave accessories out', () => { const c = closet(), p = E.partners(c, 'jk-blazer', Taste.fresh()); assert.ok(p.length >= 3); assert.ok(p.every(i => E.TYPES[i.type].slot !== 'mid')); assert.ok(p.some(i => i.type === 'oxford')); assert.deepEqual(E.partners(c, 'be-brown', Taste.fresh()), []); assert.deepEqual(E.partners(c, 'nope', Taste.fresh()), []); });
test('a second copy of something you own is spotted, a different color is not', () => { const c = closet(); assert.equal(E.twinOf(c, { type: 'oxford', color: '#f1f1ee', pattern: 'solid' }).id, 'ox-white'); assert.equal(E.twinOf(c, { type: 'oxford', color: '#8a2020', pattern: 'solid' }), null); assert.equal(E.twinOf(c, { type: 'flannel', color: '#a8322c', pattern: 'solid' }), null); });
test('every sample piece has the details shown on its page', () => { for (const i of DEMO_ITEMS) assert.ok(i.fabric && i.size && i.note, i.id); });

test('requests are understood without Claude', () => { const c = closet(); assert.equal(E.readAsk('client meeting downtown').occ, 'work'); assert.equal(E.readAsk('dinner tonight, 60 degrees').lo, 55); assert.equal(E.readAsk('hike in the rain').rain, 80); const a = E.readAsk('coffee, no black, with brown chelsea boots', c); assert.ok(a.ban.includes('jn-black')); assert.equal(a.hold.shoes, 'bt-chelsea'); assert.deepEqual(E.readAsk('', c), { ban: [], hold: {} }); });
module.exports = { train };
