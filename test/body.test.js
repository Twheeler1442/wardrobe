const test = require('node:test');
const assert = require('node:assert/strict');
const Body = require('../js/body.js');

/* someone standing straight, 1,000 pixels tall, as the model would report it */
const standing = (more = {}) => ({
  points: { shoulders: [{ x: 200, y: 200 }, { x: 400, y: 200 }], hips: [{ x: 250, y: 510 }, { x: 350, y: 510 }], ankles: [{ x: 250, y: 950 }, { x: 350, y: 950 }] },
  face: [{ x: 300, y: 90 }, { x: 270, y: 80 }, { x: 330, y: 80 }], seen: .95, present: .99, ...more,
});

test('a person standing head to shoes is fine', () => assert.equal(Body.problem(standing(), 600, 1000), null));

test('no person, or only part of one, says what photo to take', () => {
  assert.match(Body.problem(standing({ seen: .1 }), 600, 1000), /head to shoes/);
});

test('a shirt hanging on a wall has shoulders too, and is not a person', () => {
  assert.match(Body.problem(standing({ present: .4 }), 600, 1000), /head to shoes/);
});

test('sitting down is named as the problem', () => {
  const s = standing();
  s.points.ankles = [{ x: 250, y: 760 }, { x: 350, y: 760 }];
  assert.match(Body.problem(s, 600, 1000), /standing/);
});

test('lying down or a photo on its side is named as the problem', () => {
  const s = standing(), turn = p => ({ x: p.y, y: p.x });
  s.points = Object.fromEntries(Object.entries(s.points).map(([k, v]) => [k, v.map(turn)]));
  assert.match(Body.problem(s, 1000, 600), /upright/);
});

test('feet outside the photo are not guessed at', () => {
  const s = standing();
  s.points.ankles = [{ x: 250, y: 1040 }, { x: 350, y: 1040 }];
  assert.match(Body.problem(s, 600, 1000), /head to shoes/);
});

test('the second look is centred on the person and a little bigger than they are', () => {
  const box = Body.frame([{ x: 100, y: 50 }, { x: 300, y: 650 }, { x: 200, y: 300 }], 200);
  assert.deepEqual([box.x, box.y], [200, 350]);
  assert.ok(box.size > 600 && box.size < 900, String(box.size));
});
