const { test } = require('node:test'), assert = require('node:assert/strict');
const E = require('../js/engine.js'), { DEMO_ITEMS } = require('../js/demo.js'), F = require('../js/fold.js');

/* ---------- flat drawings of clothes, as a camera would see them ---------- */
const inside = poly => (x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [p, q] = poly[j]; if (b > y !== q > y && x < (p - a) * (y - b) / (q - b) + a) c = !c; } return c; };
const both = half => [...half, ...half.slice().reverse().map(([x, y]) => [-x, y])];
const DRAWN = {
  short: both([[0, 0], [9, 0], [27, 6], [44, 24], [36, 32], [27, 24], [27, 71], [0, 71]]),
  long: both([[0, 0], [9, 0], [27, 6], [62, 54], [54, 62], [27, 30], [27, 71], [0, 71]]),
  hang: both([[0, 0], [9, 0], [30, 6], [40, 60], [33, 64], [27, 30], [27, 71], [0, 71]]),
  hood: both([[0, -28], [10, -24], [12, -4], [28, 4], [58, 50], [50, 58], [27, 28], [27, 69], [0, 69]]),
  legs: both([[0, 0], [20, 0], [25, 24], [23, 100], [5, 100], [1, 28], [0, 28]]),
  shorts: both([[0, 0], [21, 0], [31, 54], [3, 54], [0, 28]]),
  hat: both([[0, 0], [10, 6], [12, 23], [0, 23]]),
};
const shapeOf = type => { const s = E.TYPES[type].slot; return s === 'bottom' ? E.TYPES[type].short ? 'shorts' : 'legs' : s === 'hat' ? 'hat' : type === 'hoodie' ? 'hood' : ['tee', 'polo', 'tank', 'vest'].includes(type) ? 'short' : 'long'; };
function picture(shape, type) { const on = inside(DRAWN[shape]), k = 4, ox = 70, oy = 32; return F.measure((x, y) => on(x / k - ox, y / k - oy), ox * 2 * k, 145 * k, type); }
const piece = (type, more = {}) => ({ id: type, name: type, type, color: '#334455', ...more });
const foldable = Object.keys(E.TYPES).filter(t => !F.keepsShape(t));
const near = (a, b, d, m) => assert.ok(Math.abs(a - b) <= d, `${m || ''} ${a} is not within ${d} of ${b}`);

test('measuring finds the middle, the body without its sleeves, and the real size', () => {
  const G = picture('long', 'longsleeve');
  near(G.half, 27, 1.5, 'half width'); near(F.edges(F.lay(G).layers).h, 72, 2, 'length'); near(F.edges(F.lay(G).layers).x1, 62, 2.5, 'sleeve'); assert.equal(G.hood, 0);
});
test('a hood is told apart from the body, and the length is measured from the collar', () => { const G = picture('hood', 'hoodie'); near(G.hood, 24, 4, 'hood'); near(F.edges(F.lay(G).layers).y1, 69, 2, 'hem'); });
test('an empty picture is refused instead of folded', () => assert.equal(F.measure(() => false, 50, 50, 'tee'), null));

test('a fold turns over what is past the line and loses no cloth', () => {
  const s = F.lay(picture('short', 'tee')), n = s.layers[0].points.length, m = F.apply(s, { from: 'bottom', at: 35 });
  assert.equal(m.after.layers.reduce((a, l) => a + l.points.length, 0), n);
  const e = F.edges(m.after.layers); near(e.y1, 35, 1.6, 'folded at the line'); assert.ok(e.y0 >= -1.6);
  assert.equal(m.after.layers.at(-1).up, false); assert.equal(m.after.layers.length, 2);
});
test('folding back along the same line puts everything where it was', () => {
  const s = F.lay(picture('short', 'tee')), a = F.apply(s, { from: 'right', at: 13 }), b = F.apply(a.after, { from: 'left', at: 13, last: true });
  const key = L => L.flatMap(l => l.points.map(p => p.map(v => v.toFixed(3)).join())).sort();
  assert.deepEqual(key(b.after.layers), key(s.layers));
});
test('the layers stay in the order cloth really ends up in', () => {
  let s = F.lay(picture('legs', 'jeans')); s = F.apply(s, { from: 'right', at: 0 }).after; s = F.apply(s, { from: 'bottom', at: 50 }).after;
  assert.deepEqual(s.layers.map(l => l.up), [true, false, true, false]);      // leg, leg, then the same two upside down and swapped
  assert.deepEqual(F.apply(s, { turn: true }).after.layers.map(l => l.up), [true, false, true, false]);
});

for (const where of ['home', 'bag', 'ranger']) test(`every kind of clothing has working steps (${where})`, () => {
  for (const type of foldable) {
    const has = F.ways(type).some(w => w[0] === where), g = F.guide(piece(type), where, picture(shapeOf(type), type));
    if (!has) { assert.ok(!g, type); continue; }
    assert.ok(g.steps.length >= 2 && g.steps.length <= 8, `${type} has ${g.steps.length} steps`);
    for (const s of g.steps) { assert.ok(s.text.length > 10 && s.text.length < 190, `${type}: ${s.text}`); assert.ok(!/—|undefined|NaN/.test(s.text), s.text); }
    const before = F.edges(F.lay(picture(shapeOf(type), type)).layers);
    assert.ok(g.size.long * g.size.wide < before.w * before.h * .55, `${type} ${where} did not get smaller`);
    assert.match(F.sizeText(g), /^(A roll about|About) \d/);
  }
});
test('no sleeve sticks out of a finished piece, however the arms were lying', () => {
  for (const shape of ['short', 'long', 'hang']) for (const where of ['home', 'bag']) { const g = F.guide(piece('longsleeve'), where, picture(shape, 'longsleeve')), e = F.edges(g.end.layers); assert.ok(e.w < 30, `${shape} ${where} is ${e.w} wide`); }
});
test('a filed tee comes out the size of a book', () => { const { size } = F.guide(piece('tee'), 'home', picture('short', 'tee')); near(size.long, 27, 3); near(size.wide, 12, 2); });
test('shoes, belts and caps get advice, not folds', () => { for (const t of ['derby', 'belt', 'cap']) for (const w of ['home', 'bag']) { const g = F.guide(piece(t), w, null); assert.ok(g.steps.length && g.steps.every(s => !s.moves.length)); assert.equal(F.sizeText(g), ''); } });
test('a hoodie with no visible hood is rolled the plain way', () => { const t = F.guide(piece('hoodie'), 'bag', picture('long', 'hoodie')).steps.map(s => s.text).join(' '); assert.ok(!/hood/i.test(t), t); });

test('what creases is folded, what does not is rolled', () => {
  const how = (t, more) => F.travels(piece(t, more)).how;
  assert.equal(how('tee'), 'roll'); assert.equal(how('jeans'), 'roll'); assert.equal(how('oxford'), 'flat'); assert.equal(how('blazer'), 'flat'); assert.equal(how('derby'), 'shape');
  assert.equal(how('chinos', { fabric: 'Cotton twill' }), 'roll'); assert.equal(how('chinos', { fabric: 'Linen' }), 'flat'); assert.match(F.travels(piece('chinos', { fabric: 'Linen' })).why, /^Linen/);
  for (const t of Object.keys(E.TYPES)) assert.ok(F.travels(piece(t)).why, t);
});

/* ---------- the bag ---------- */
const now = new Date(2026, 11, 27, 9), closet = DEMO_ITEMS.map(i => ({ ...i, status: 'clean', last: E.iso(new Date(now - i.ago * 864e5)) }));
const trip = { bag: 'carryon', workouts: 2, days: [[['work'], 50, 34], [['work', 'dinner'], 52, 36], [['work'], 47, 33, 60], [['weekend', 'dinner'], 55, 38], [['weekend'], 54, 37]].map(([occs, hi, lo, rain = 0]) => ({ occs, hi, lo, rain })) };
const packed = E.pack(closet, trip, E.Taste.fresh()), mine = packed.items.map(id => closet.find(i => i.id === id));
const load = (kind = 'carryon', items = mine, worn = packed.worn) => F.bag(items, { bag: kind, worn, extras: packed.extras, firstDay: F.firstDays(packed.plan) });
const idsIn = B => B.layers.flatMap(l => [...l.slots, ...l.inShoes].map(s => s.id));

test('everything goes in the bag exactly once, and nothing you are wearing does', () => {
  for (const kind of Object.keys(F.SPACE)) { const B = load(kind), ids = idsIn(B); assert.equal(new Set(ids).size, ids.length); assert.deepEqual(ids.slice().sort(), [...mine.filter(i => !packed.worn.includes(i.id)).map(i => i.id), ...packed.extras].sort()); assert.deepEqual(B.wear.slice().sort(), packed.worn.slice().sort()); }
});
test('nothing overlaps or hangs over the edge, except the flat pile', () => {
  for (const kind of Object.keys(F.SPACE)) for (const B of [load(kind), load(kind, closet, [])]) for (const l of B.layers) {
    const S = l.slots.filter(s => !s.edge); for (const s of S) assert.ok(s.at.x >= -.01 && s.at.y >= -.01 && s.at.x + s.at.w <= B.space.x + .1 && s.at.y + s.at.h <= B.space.y + .1, `${kind} ${s.id} ${JSON.stringify(s.at)}`);
    if (l.key !== 'flat') for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) { const a = S[i].at, b = S[j].at; assert.ok(a.x + a.w <= b.x + .01 || b.x + b.w <= a.x + .01 || a.y + a.h <= b.y + .01 || b.y + b.h <= a.y + .01, `${S[i].id} is on top of ${S[j].id}`); }
  }
});
test('shoes start at the wheels, rolls come before folded pieces, and the wash bag goes in last', () => {
  const B = load('checked', closet, []), at = k => B.layers.findIndex(k), first = B.layers[0].slots;
  assert.equal(first[0].slot, 'shoes'); assert.equal(first[0].at.x, 0);
  const flat = at(l => l.key === 'flat'); assert.ok(B.layers.slice(0, flat).every(l => l.key === 'tray')); assert.equal(B.layers.at(-1).key, 'last'); assert.ok(B.layers.at(-1).slots.some(s => s.id === 'Toiletries'));
});
test('heavy rolls go in before light ones', () => { const v = load('checked', closet, []).layers.filter(l => l.key === 'tray').flatMap(l => l.slots).filter(s => s.how === 'roll').map(s => s.vol >= 2); assert.ok(v.lastIndexOf(true) < v.indexOf(false), v.join()); });
test('what you wear first ends up on top of the folded pile', () => { const shirts = ['a', 'b', 'c'].map(id => piece('oxford', { id })), B = F.bag(shirts, { bag: 'carryon', worn: [], extras: [], firstDay: { a: 0, b: 3, c: 1 } }); assert.deepEqual(B.layers.find(l => l.key === 'flat').slots.map(s => s.id), ['b', 'c', 'a']); });
test('socks go inside the shoes, or in with the rolls when there are no shoes', () => {
  assert.match(load('carryon', closet, []).layers[0].inShoes[0].id, /socks/);
  const B = F.bag([piece('tee')], { bag: 'carryon', worn: [], extras: ['3 pairs of socks'] }); assert.equal(B.layers[0].inShoes.length, 0); assert.ok(B.layers[0].slots.some(s => /socks/.test(s.id)));
});
test('an empty bag, or a trip where you wear everything, does not fail', () => { assert.equal(F.bag([], { bag: 'carryon', worn: [], extras: [] }).layers.length, 0); assert.equal(F.bag([piece('tee')], { bag: 'backpack', worn: ['tee'], extras: [] }).layers.length, 0); });
test('an overfull bag says so', () => { assert.ok(load('backpack', closet, []).tight); assert.ok(!load('checked').tight); });
