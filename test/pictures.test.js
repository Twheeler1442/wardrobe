const test = require('node:test');
const assert = require('node:assert');
const Pictures = require('../js/pictures.js');

test('the two halves of a cutout come back apart exactly as they went in', async () => {
  const one = Pictures.wrap(new Blob(['the colour']), new Blob(['the edge']));
  assert.equal(Pictures.isCutout(one), true);
  const two = await Pictures.unwrap(one);
  assert.equal(await two.color.text(), 'the colour');
  assert.equal(await two.edge.text(), 'the edge');
  assert.equal(two.color.type, 'image/jpeg');
});

test('any other file is refused', async () => {
  await assert.rejects(Pictures.unwrap(new Blob(['not one of ours'])), /not a cutout/);
  await assert.rejects(Pictures.unwrap(new Blob([])), /not a cutout/);
});

test('ordinary pictures are left alone', async () => {
  const webp = new Blob(['x'], { type: 'image/webp' });
  assert.equal(Pictures.isCutout(webp), false);
  assert.equal(await Pictures.plain(webp), webp);
});
