const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/engine.js');
const { DEMO_ITEMS } = require('../js/demo.js');

const now = new Date(2026, 11, 27, 9);
const items = DEMO_ITEMS.map(i => ({ ...i, status: 'clean', last: E.iso(new Date(now - i.ago * 864e5)) }));
const id = k => items.find(i => i.id === k);
const at = (occ, hi, lo) => ({ occ, hi, lo, rain: 0, now });
const put = (...ids) => Object.fromEntries(ids.map(k => [E.TYPES[id(k).type].slot, id(k)]));

test('an outfit you build scores the same as when the app suggests it', () => {
  const ctx = at('work', 45, 24), best = E.threeLooks(items, ctx).picks[0];
  assert.ok(Math.abs(E.rate(best.look, ctx).score - best.score) < 1e-9);
});

test('it keeps the pieces you chose, belt and hat included', () => {
  const look = put('tee-white', 'jn-indigo', 'sn-white', 'ha-cap');
  assert.deepEqual(E.rate(look, at('weekend', 70, 55)).look, look);
});

test('wrong for the occasion is a low score, not no score', () => {
  const ctx = at('formal', 65, 50), gym = E.rate(put('tank-grey', 'gs-black', 'rn-blue'), ctx), suit = E.rate(put('ox-white', 'jk-blazer', 'tr-char', 'sh-derby'), ctx);
  assert.ok(gym && gym.score < .3, String(gym && gym.score));
  assert.ok(suit.score > .7, String(suit.score));
});

test('a dirty piece can still be tried on', () => {
  const look = put('tee-white', 'jn-indigo', 'sn-white');
  look.top = { ...look.top, status: 'wash' };
  assert.ok(E.rate(look, at('weekend', 70, 55)).score > .5);
});

test('with no top, bottoms or shoes there is nothing to score', () => {
  assert.equal(E.rate(put('tee-white', 'jn-indigo'), at('weekend', 70, 55)), null);
});
