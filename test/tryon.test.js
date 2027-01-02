/* The realistic preview: what may change, what may not, and what is turned down. */
const test = require('node:test'), assert = require('node:assert/strict');
require('../js/drape.js'); const T = require('../js/tryon.js'), { person, garment, KINDS } = require('./person.js');
const tee = color => ({ type: 'tee', img: garment({ length: 71, half: 26, sleeve: 'short', color, k: 5 }) }), jacket = () => ({ type: 'denimjacket', img: garment({ length: 63, half: 27, color: [70, 95, 150], k: 5, dots: { a: [-11, 20, [30, 40, 70]], b: [11, 20, [30, 40, 70]] } }) });
const run = (who, pieces, how = { open: true }) => T.render({ photo: who.photo, looks: who.looks, points: who.points, pieces, how });
const differ = (a, b, i) => a[i * 4] !== b[i * 4] || a[i * 4 + 1] !== b[i * 4 + 1] || a[i * 4 + 2] !== b[i * 4 + 2];
const far = (a, b, i) => Math.abs(a[i * 4] - b[i * 4]) + Math.abs(a[i * 4 + 1] - b[i * 4 + 1]) + Math.abs(a[i * 4 + 2] - b[i * 4 + 2]);
/* pixels well inside a region, away from its edge */
const inner = (who, k, d = 5) => { const { width: w, height: h } = who.photo, out = []; for (let y = d; y < h - d; y++) for (let x = d; x < w - d; x++) { const i = y * w + x; if (who.kind[i] === k && who.kind[i - d] === k && who.kind[i + d] === k && who.kind[i - d * w] === k && who.kind[i + d * w] === k) out.push(i); } return out; };
const PEOPLE = { 'light skin': { skin: [226, 186, 160] }, 'dark skin': { skin: [82, 54, 40] }, 'a dark room': { room: [52, 50, 48], skin: [120, 86, 66], shirt: [120, 120, 120] }, 'a slim build': { slim: .84 }, 'a broad build': { slim: 1.22 }, 'a striped shirt': { stripes: true }, 'leaning': { lean: 5 } };

test('the first release test: white tee to black tee under an open jacket changes only the shirt', () => {
  const who = person(), a = run(who, { top: tee([240, 240, 240]), outer: jacket() }), b = run(who, { top: tee([20, 20, 22]), outer: jacket() }), { width: w } = who.photo;
  assert.deepEqual([...a.wrong, ...b.wrong], []);
  let shirt = 0, other = 0, worst = 0;
  for (let i = 0; i < a.data.length / 4; i++) if (differ(a.data, b.data, i)) {
    const u = ((i % w) / who.cm - 65), v = Math.floor(i / w) / who.cm - 12, here = Math.abs(u) < 14 && v > 26 && v < 72 || Math.abs(u) < 24 && v >= 66 && v < 106;
    here ? shirt++ : other++; if (!here) worst = Math.max(worst, far(a.data, b.data, i));
  }
  assert.ok(shirt > 4000, `shirt ${shirt}`); assert.ok(other < shirt * .01, `${other} pixels elsewhere, by up to ${worst}`);
});

for (const [name, look] of Object.entries(PEOPLE)) test(`face, hair, hands and room stay byte for byte: ${name}`, () => {
  const who = person(look), r = run(who, { top: tee([200, 60, 60]), outer: jacket() });
  assert.deepEqual(r.wrong, [], name); assert.equal(r.facts.changed, 0);
  for (const k of ['face', 'hair']) { const at = inner(who, KINDS[k], 3); assert.ok(at.length > 200); assert.equal(at.filter(i => differ(r.data, who.photo.data, i)).length, 0, k); }
  const { width: w } = who.photo, hands = inner(who, KINDS.skin, 4).filter(i => { const y = Math.floor(i / w) / who.cm - 12, x = Math.abs((i % w) / who.cm - 65); return y > 95 && y < 108 && x > 22; });
  assert.ok(hands.length > 100, `${hands.length} hand pixels`); assert.ok(hands.filter(i => differ(r.data, who.photo.data, i)).length <= hands.length * .01, 'hands');
  let room = 0; for (let y = 0; y < who.photo.height; y++) for (let x = 0; x < w; x++) if ((Math.abs(x / who.cm - 65) > 50 || y / who.cm < 10) && differ(r.data, who.photo.data, y * w + x)) room++; assert.equal(room, 0, 'room');
});

test('a printed shirt never lends its print to the new one', () => {
  const plain = person(), printed = person(), { width: w, data } = printed.photo;
  /* lettering across the chest */
  for (let y = 0; y < 10; y++) for (let x = -11; x < 11; x++) if ((x + y) % 4 < 2) for (let b = 0; b < printed.cm; b++) for (let a = 0; a < printed.cm; a++) { const i = (Math.round((52 + y + 12) * printed.cm + b) * w + Math.round((65 + x) * printed.cm + a)) * 4; data[i] = 190; data[i + 1] = 20; data[i + 2] = 30; }
  const a = run(plain, { top: tee([235, 235, 235]) }, {}), b = run(printed, { top: tee([235, 235, 235]) }, {});
  assert.equal(b.facts.folds[0], false); assert.deepEqual(b.wrong, []);
  let most = 0; for (let y = 50; y < 64; y++) for (let x = -10; x < 10; x++) { const at = (u, v) => b.data[(Math.round((v + 12) * printed.cm) * w + Math.round((65 + u) * printed.cm)) * 4]; most = Math.max(most, Math.abs(at(x, y) - at(x + 1, y))); } assert.ok(most < 14, `steps of ${most} across the chest`); assert.ok(a);
});

test('the same request gives the same picture', () => { const who = person(), go = () => run(who, { top: tee([90, 120, 90]) }, {}); assert.deepEqual(Buffer.compare(Buffer.from(go().data.buffer), Buffer.from(go().data.buffer)), 0); });

test('old sleeves that still show are mentioned, not painted away', () => {
  const who = person(), { width: w } = who.photo; for (let i = 0; i < who.kind.length; i++) { const y = Math.floor(i / w) / who.cm - 12; if (who.kind[i] === KINDS.skin && y > 40 && y < 88) who.kind[i] = KINDS.clothes; }
  const L = who.looks[0]; for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const px = Math.floor(L.left + (x + .5) * L.size / 256), py = Math.floor(L.top + (y + .5) * L.size / 256); if (px >= 0 && py >= 0 && px < w && py < who.photo.height) { const o = (y * 256 + x) * 6; L.kinds.fill(0, o, o + 6); L.kinds[o + who.kind[py * w + px]] = 255; } }
  const r = run(who, { top: tee([200, 60, 60]) }, {}); assert.ok(r.notes.some(n => /sleeves/.test(n)), r.notes.join()); assert.deepEqual(r.wrong, []);
});

test('clothes that do not cover you are turned down', () => { const who = person(), img = garment({ length: 71, half: 26, sleeve: 'short' }); for (let y = Math.round(img.height * .3); y < img.height * .8; y++) for (let x = Math.round(img.width * .3); x < img.width * .7; x++) img.data[(y * img.width + x) * 4 + 3] = 0; const r = run(who, { top: { type: 'tee', img } }, {}); assert.ok(r.wrong.length, JSON.stringify(r.facts.filled)); });

test('the light of the photo is carried over', () => {
  const bright = person(), dim = person({ room: [60, 58, 55], skin: [95, 70, 55], shirt: [90, 90, 90], jeans: [30, 40, 60] }), mid = (r, w) => { const i = (Math.round((60 + 12) * 4) * w + 65 * 4) * 4; return r.data[i]; };
  assert.ok(mid(run(dim, { top: tee([235, 235, 235]) }, {}), dim.photo.width) < mid(run(bright, { top: tee([235, 235, 235]) }, {}), bright.photo.width) * .8);
});
