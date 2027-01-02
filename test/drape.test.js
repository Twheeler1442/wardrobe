/* How clothes bend to a body: sleeves reach the wrists, pockets keep their shape, layers show what they should. */
const test = require('node:test'), assert = require('node:assert/strict');
const D = require('../js/drape.js'), { garment, find } = require('./person.js');
const RED = [220, 30, 30], BLUE = [30, 60, 230], GREEN = [20, 190, 60], PINK = [240, 60, 200];
const S = 5, W = 130 * S, H = 190 * S, to = (x, y) => [W / 2 + x * S, 20 * S + y * S];
/* draws an outfit and gives back the picture, with what shows where */
function show(worn, P = D.standing(18, 55.5), how = {}) {
  const ready = {}; for (const [k, v] of Object.entries(worn)) ready[k] = k === 'belt' ? v : { img: v.img, type: v.type, G: k === 'bottom' ? D.readLower(v.img, v.type) : D.read(v.img, v.type) };
  const out = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
  for (const step of D.plan(ready, P, how)) { const L = D.layer(step, to, W, H, 0); for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) { const a = (y * L.width + x) * 4; if (L.data[a + 3] > 128) out.data.set(L.data.subarray(a, a + 4), ((y + L.y) * W + x + L.x) * 4); } }
  return out;
}
const cm = b => b && { left: (b.left - W / 2) / S, right: (b.right - W / 2) / S, top: b.top / S - 20, bottom: b.bottom / S - 20, width: b.width / S, height: b.height / S };
const at = (o, x, y) => { const [a, b] = to(x, y).map(Math.round), i = (b * W + a) * 4; return o.data[i + 3] ? [...o.data.subarray(i, i + 3)] : null; };
const close = (a, b) => a && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 90;
const jacket = (more = {}) => ({ type: 'denimjacket', img: garment({ length: 63, half: 27, color: [60, 80, 130], dots: { left: [-11, 20, RED], right: [11, 20, GREEN] }, ...more }) });
const tee = (color, more) => ({ type: 'tee', img: garment({ length: 71, half: 26, sleeve: 'short', color, ...more }) });

test('the body, armholes and sleeves are found in a flat picture', () => {
  const G = D.read(jacket().img, 'denimjacket');
  assert.ok(Math.abs(G.half - 27) < 2.5, `half ${G.half}`);
  for (const s of G.sleeves) assert.ok(s && s.length > 44 && s.length < 66, `sleeve ${s && s.length}`);
  const T = D.read(tee([200, 200, 200]).img, 'tee');
  for (const s of T.sleeves) assert.ok(s && s.length > 8 && s.length < 26, `short sleeve ${s && s.length}`);
});

test('opening a jacket moves the pockets apart and does not squash them', () => {
  const shut = show({ outer: jacket() }), open = show({ outer: jacket() }, undefined, { open: true });
  for (const c of [RED, GREEN]) { const a = cm(find(shut, c)), b = cm(find(open, c)); assert.ok(a && b); assert.ok(Math.abs(b.height - a.height) < .7, 'same height'); assert.ok(b.width > a.width * .82, `width ${a.width} to ${b.width}`); assert.ok(a.width > 4.6, `closed width ${a.width}`); }
  assert.ok(cm(find(open, RED)).left < cm(find(shut, RED)).left - 1 && cm(find(open, GREEN)).right > cm(find(shut, GREEN)).right + 1, 'they move outward');
  assert.equal(at(open, 0, 30), null, 'the middle is open');
  assert.ok(at(shut, 0, 30), 'and covered when closed');
});

test('long sleeves end at the wrist, wherever the wrist is', () => {
  for (const [name, pose] of Object.entries({ down: p => p, bent: p => { p.arms[1].elbow = [25, 27]; p.arms[1].wrist = [30, 47]; }, out: p => { p.arms[1].elbow = [33, 24]; p.arms[1].wrist = [45, 44]; }, short: p => { p.arms[1].elbow = [22, 22]; p.arms[1].wrist = [24, 42]; } })) {
    const P = D.standing(18, 55.5); pose(P);
    const out = show({ mid: { type: 'sweater', img: garment({ length: 69, half: 26 }) } }, P), { wrist: [x, y], elbow: [ex, ey] } = P.arms[1], L = Math.hypot(x - ex, y - ey), dx = (x - ex) / L, dy = (y - ey) / L;
    assert.ok(at(out, x - dx * 3, y - dy * 3), `${name}: covered just above the wrist`);
    assert.equal(at(out, x + dx * 7, y + dy * 7), null, `${name}: the hand is free`);
    assert.ok(at(out, ex, ey), `${name}: the elbow is inside the sleeve`);
  }
});

test('short sleeves stay short', () => {
  const P = D.standing(18, 55.5), out = show({ top: tee([200, 200, 200]) }, P);
  assert.ok(at(out, 21.5, 6), 'over the shoulder'); assert.equal(at(out, ...P.arms[1].elbow), null, 'not at the elbow');
});

test('a vest leaves the sleeves of the shirt showing, and a jacket hides them', () => {
  const shirt = { type: 'oxford', img: garment({ length: 78, half: 27, color: BLUE }) }, vest = { type: 'vest', img: garment({ length: 64, half: 26, sleeve: 'none', color: RED }) }, P = D.standing(18, 55.5), [x, y] = P.arms[0].elbow;
  const a = show({ top: shirt, outer: vest }, P); assert.ok(close(at(a, x, y), BLUE), 'sleeve under the vest'); assert.ok(close(at(a, 8, 20), RED), 'vest on the chest');
  const b = show({ top: shirt, outer: jacket({ color: RED, dots: {} }) }, P); assert.ok(close(at(b, x, y), RED), 'jacket sleeve on top');
});

test('an open jacket shows the layer that is really under it', () => {
  const top = tee([240, 240, 240]), mid = { type: 'cardigan', img: garment({ length: 70, half: 26, color: PINK }) }, outer = jacket({ dots: {} });
  assert.ok(close(at(show({ top, outer }, undefined, { open: true }), 0, 30), [240, 240, 240]));
  assert.ok(close(at(show({ top, mid, outer }, undefined, { open: true }), 0, 30), PINK), 'closed cardigan');
  const three = show({ top, mid, outer }, undefined, { open: true, midOpen: true }); assert.ok(close(at(three, 0, 30), [240, 240, 240]), 'open cardigan shows the shirt');
  assert.ok(close(at(show({ top, mid, outer }), 4, 30), [60, 80, 130]), 'closed jacket hides both');
});

test('an inner layer never sticks out at the sides of the one over it', () => {
  const P = D.standing(18, 55.5), out = show({ top: tee(RED, { half: 31 }), outer: jacket({ dots: {} }) }, P);
  for (let y = 4; y < 46; y += 3) { let x = -40; while (x < 0 && !at(out, x, y)) x += .5; assert.ok(!close(at(out, x + .5, y), RED), `at ${y}`); }
});

test('tucked in, the shirt stops at the waistband and its sleeves do not', () => {
  const shirt = { type: 'oxford', img: garment({ length: 78, half: 27, color: BLUE }) }, bottom = { type: 'chinos', img: garment({ length: 103, legs: true, color: [150, 130, 90] }) }, P = D.standing(18, 55.5);
  const out = show({ top: shirt, bottom }, P), tucked = show({ top: shirt, bottom }, P, { tuck: true });
  assert.ok(close(at(out, 0, 56), BLUE), 'untucked it hangs over'); assert.ok(close(at(tucked, 0, 56), [150, 130, 90]), 'tucked it does not');
  const [x, y] = P.arms[0].wrist; assert.ok(close(at(tucked, x, y - 3), BLUE), 'the cuff is still there');
  const edge = [-12, 0, 12].map(u => { let y = 30; while (y < 60 && !close(at(tucked, u, y), [150, 130, 90])) y += .2; return y; }); assert.ok(edge[1] > edge[0] && edge[1] > edge[2] && edge[1] - edge[0] < 4, `the waistband curves ${edge}`);
});

test('clothes follow tilted shoulders', () => {
  const P = D.pose({ shoulders: [{ x: 210, y: 180 }, { x: 390, y: 210 }], hips: [{ x: 252, y: 472 }, { x: 348, y: 472 }], ankles: [{ x: 254, y: 872 }, { x: 346, y: 872 }] });
  assert.ok(P.tilt > .1); const out = show({ top: tee(RED) }, P), top = s => { let y = -20; while (y < 20 && !at(out, s * 16, y)) y += .3; return y; };
  assert.ok(top(1) - top(-1) > 2.5, `${top(-1)} and ${top(1)}`);
});

test('a photo saved before arms were recorded still gets arms that hang', () => {
  const P = D.pose({ shoulders: [{ x: 210, y: 195 }, { x: 390, y: 195 }], hips: [{ x: 252, y: 472 }, { x: 348, y: 472 }], ankles: [{ x: 254, y: 872 }, { x: 346, y: 872 }] });
  for (const [i, s] of [[0, -1], [1, 1]]) { const a = P.arms[i]; assert.ok(a.wrist[1] > a.elbow[1] && a.elbow[1] > a.shoulder[1] && a.wrist[0] * s > 18); }
  assert.ok(at(show({ mid: { type: 'sweater', img: garment() } }, P), P.arms[0].elbow[0], P.arms[0].elbow[1]));
});

test('each trouser leg follows its own leg', () => {
  const P = D.standing(18, 55.5); P.legs[1].knee = [16, 97]; P.legs[1].ankle = [24, 134];
  const out = show({ bottom: { type: 'jeans', img: garment({ length: 103, legs: true, color: BLUE }) } }, P);
  assert.ok(at(out, 16, 97) && at(out, 23, 130), 'the moved leg'); assert.ok(at(out, -9.4, 97), 'the still one'); assert.equal(at(out, 5, 128), null, 'a gap between');
});

test('a sleeve folded away behind is borrowed from the other side', () => {
  const img = garment({ length: 69, half: 26 }); for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width / 2 - 26 * 6; x++) img.data[(y * img.width + x) * 4 + 3] = 0;
  const G = D.read(img, 'sweater'); assert.equal(G.borrow, 0);
  const P = D.standing(18, 55.5); assert.ok(at(show({ mid: { type: 'sweater', img } }, P), ...P.arms[0].elbow));
});
