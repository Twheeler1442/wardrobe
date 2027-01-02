/* The parts of the photo clean-up and saving that can be checked without a browser. */
const { test } = require('node:test'), assert = require('node:assert/strict');
require('../js/cutout.js'); const E = require('../js/engine.js'), { mask, isGap } = globalThis.Cutout;

/* A plain shirt with long sleeves on a wooden floor, and what the outline model said about it. */
const W = 160, H = 160, torso = (x, y) => x > 50 && x < 110 && y > 24 && y < 140, sleeve = (x, y) => y > 30 && y < 130 && (Math.abs(x - (46 - (y - 30) * .3)) < 8 || Math.abs(x - (114 + (y - 30) * .3)) < 8);
function scene(cloth, floor, believes) {
  const d = new Uint8ClampedArray(W * H * 4), P = new Float32Array(W * H); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647 - .5;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, on = torso(x, y) || sleeve(x, y), c = on ? cloth(x, y) : floor, n = r() * (on ? 7 : 16); for (let k = 0; k < 3; k++) d[i * 4 + k] = c[k] + n; d[i * 4 + 3] = 255; P[i] = believes(x, y, on); }
  return { d, P };
}
const share = (out, where) => { let a = 0, n = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (where(x, y)) { n++; a += out[y * W + x]; } return a / n; };

test('cuffs the model lost track of are found again by their colour', () => {
  /* sure of the body, unsure down the sleeve, and certain the cuff is floor. The cuff is also in cooler light. */
  const { d, P } = scene((x, y) => y > 85 && !torso(x, y) ? [176, 198, 226] : [186, 200, 218], [176, 122, 74], (x, y, on) => !on ? .01 : torso(x, y) ? .99 : Math.max(.004, .95 - (y - 30) / 55));
  const { out } = mask(d, W, H, 0, true, false, P), cuff = (x, y) => sleeve(x, y) && y > 95 && y < 126;
  assert.ok(share(out, cuff) > .9, `cuffs kept: ${share(out, cuff).toFixed(2)}`); assert.ok(share(out, (x, y) => !torso(x, y) && !sleeve(x, y)) < .03);
});
test('floor the model mistook for cloth is taken out', () => {
  const { d, P } = scene(() => [60, 74, 52], [190, 150, 104], (x, y, on) => on || y > 60 && y < 100 && x > 30 && x < 130 ? .96 : .01);
  const { out } = mask(d, W, H, 0, true, false, P), between = (x, y) => y > 75 && y < 96 && x < 49 && x > 44 - (y - 30) * .3 + 12 && !sleeve(x, y);
  assert.ok(share(out, torso) > .97); assert.ok(share(out, between) < .2, `floor kept: ${share(out, between).toFixed(2)}`);
});
test('a gap closed off between sleeve and body is opened, but a white zip and a white print stay', () => {
  const closed = (x, y) => torso(x, y) || sleeve(x, y) || y > 30 && y < 128 && x > 30 && x < 130, gap = (x, y) => closed(x, y) && !torso(x, y) && !sleeve(x, y) && y > 80 && y < 118 && x > 40 && x < 120, zip = (x, y) => Math.abs(x - 80) < 2 && y > 30 && y < 136, print = (x, y) => Math.abs(x - 96) < 7 && Math.abs(y - 60) < 6;
  const { d, P } = scene((x, y) => zip(x, y) || print(x, y) ? [226, 226, 224] : [150, 40, 46], [224, 222, 218], (x, y, on) => on || closed(x, y) ? .98 : .01);
  const { out } = mask(d, W, H, 0, true, false, P); assert.ok(share(out, gap) < .25, `gap kept: ${share(out, gap).toFixed(2)}`);
  const at = f => { const L = []; for (let i = 0; i < W * H; i++) if (f(i % W, i / W | 0)) L.push(i); return L; }, box = [22, 24, 138, 139], left = (x, y) => gap(x, y) && x < 80;
  assert.ok(isGap(at(left), W, box)); assert.ok(!isGap(at(zip), W, box)); assert.ok(!isGap(at(print), W, box));
});
test('a garment the colour of its background is still left to the model', () => {
  const { d, P } = scene(() => [226, 224, 219], [229, 227, 223], (x, y, on) => on ? .99 : .01);
  const { out } = mask(d, W, H, 0, true, false, P); assert.ok(share(out, (x, y) => torso(x, y) || sleeve(x, y)) > .9); assert.ok(share(out, (x, y) => !torso(x, y) && !sleeve(x, y)) < .08);
});

/* ---- two tabs saving the same closet ---- */
const base = { items: [{ id: 'a', name: 'Tee', wears: 1 }, { id: 'b', name: 'Jeans', wears: 4 }], occ: 'work', taste: { n: 1 } }, ids = S => S.items.map(i => i.id).sort().join('');
test('pieces added in two tabs are both kept', () => assert.equal(ids(E.merge(base, { ...base, items: [...base.items, { id: 'c' }] }, { ...base, items: [...base.items, { id: 'd' }] })), 'abcd'));
test('a rename in one tab and a wear in the other both survive', () => { const m = E.merge(base, { ...base, items: [{ ...base.items[0], name: 'White tee' }, base.items[1]] }, { ...base, items: [base.items[0], { ...base.items[1], wears: 5 }] }); assert.equal(m.items.find(i => i.id === 'a').name, 'White tee'); assert.equal(m.items.find(i => i.id === 'b').wears, 5); });
test('a piece removed in one tab does not come back from the other', () => assert.equal(ids(E.merge(base, { ...base, items: [base.items[0]] }, { ...base, occ: 'gym' })), 'a'));
test('a piece removed in one tab but changed in the other is kept, not lost', () => assert.equal(ids(E.merge(base, { ...base, items: [base.items[0]] }, { ...base, items: [base.items[0], { ...base.items[1], wears: 9 }] })), 'ab'));
test('settings changed in the other tab are picked up', () => assert.equal(E.merge(base, { ...base }, { ...base, occ: 'gym' }).occ, 'gym'));
test('with nothing to compare against, nothing is thrown away', () => assert.equal(ids(E.merge(null, { ...base, items: [{ id: 'x' }] }, base)), 'abx'));
