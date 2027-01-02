const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
require('../js/engine.js');
const Vault = require('../js/vault.js');

const photo = (text, type = 'image/webp') => new Blob([text], { type });
const piece = (id, more = {}) => ({ id, name: `Piece ${id}`, type: 'tee', color: '#223344', ...more });
const closet = (...items) => ({ items, taste: { n: 0 }, log: [], v: 1 });
const from = photos => async id => { if (!photos[id]) throw new Error('gone'); return photos[id]; };

test('a backup comes back with every piece and photo', async () => {
  const S = closet(piece('a', { photo: 'ph1', orig: 'ph2' }), piece('b', { photo: 'ph3' }));
  const made = await Vault.pack(S, from({ ph1: photo('one'), ph2: photo('two', 'image/jpeg'), ph3: photo('three') }));
  assert.equal(made.asked, 3);
  assert.deepEqual(made.missing, []);

  const back = await Vault.open(made.blob);
  assert.deepEqual(back.closet, S);
  assert.equal(await (await back.photo('ph1')).text(), 'one');
  assert.equal((await back.photo('ph2')).type, 'image/jpeg');
});

test('a backup names the pieces whose photos could not be read', async () => {
  const S = closet(piece('a', { name: 'Red plaid flannel', photo: 'ph1', orig: 'ph2' }), piece('b', { photo: 'ph3' }));
  const made = await Vault.pack(S, from({ ph1: photo('one'), ph3: photo('three') }));
  assert.equal(made.asked, 3);
  assert.deepEqual(made.missing, [{ id: 'ph2', piece: 'Red plaid flannel' }]);
  assert.equal((await Vault.open(made.blob)).photo('ph2'), null);
});

test('a photo that two pieces share is only written once', async () => {
  const S = closet(piece('a', { photo: 'ph1' }), piece('b', { photo: 'ph1' }));
  assert.equal((await Vault.pack(S, from({ ph1: photo('one') }))).asked, 1);
});

test('the file is an ordinary zip that other programs can open', async () => {
  const S = closet(piece('a', { photo: 'ph1' }));
  const { blob } = await Vault.pack(S, from({ ph1: photo('the picture') }));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-')), f = path.join(dir, 'b.zip');
  fs.writeFileSync(f, Buffer.from(await blob.arrayBuffer()));
  const out = execFileSync('python3', ['-c', 'import sys, zipfile; z = zipfile.ZipFile(sys.argv[1]); print(z.testzip(), z.read("photos/ph1.webp").decode())', f]);
  assert.equal(String(out).trim(), 'None the picture');
});

test('a damaged photo in the file is noticed', async () => {
  const S = closet(piece('a', { photo: 'ph1' }));
  const { blob } = await Vault.pack(S, from({ ph1: photo('the picture') }));
  const bytes = Buffer.from(await blob.arrayBuffer());
  bytes[bytes.indexOf('the picture')] ^= 1;
  assert.equal(await Vault.check(new Blob([bytes])), false);
  assert.equal(await Vault.check(blob), true);
});

test('backups from before the zip format still open', async () => {
  const S = closet(piece('a', { photo: 'ph1' }));
  const old = { app: 'loadout', v: 1, made: '2026-12-28T10:00:00.000Z', closet: S, photos: { ph1: 'data:image/webp;base64,' + Buffer.from('one').toString('base64'), ph9: 'data:text/html;base64,PGI+' } };
  const back = await Vault.open(new Blob([JSON.stringify(old)]));
  assert.equal(back.made, '2026-12-28T10:00:00.000Z');
  assert.equal(await (await back.photo('ph1')).text(), 'one');
  assert.equal(back.photo('ph9'), null, 'only pictures are let in');
});

test('anything else is refused', async () => {
  for (const text of ['hello', '{}', '{"app":"loadout"}', '', 'PK\u0003\u0004 not really']) {
    await assert.rejects(Vault.open(new Blob([text])), /not a backup/);
  }
});

test('comparing says what each side has', () => {
  const r = Vault.compare(closet(piece('a'), piece('b')), closet(piece('b'), piece('c'), piece('d')));
  assert.deepEqual(r.missing.map(i => i.id), ['c', 'd']);
  assert.equal(r.onlyHere, 1);
  assert.equal(r.both, 1);
});

test('adding what is missing keeps every piece already here', () => {
  const here = { ...closet(piece('a', { name: 'Renamed since' })), log: [{ day: '2026-12-30', ids: ['a'] }], occ: 'work' };
  const file = { ...closet(piece('a'), piece('b')), log: [{ day: '2026-12-01', ids: ['b'] }, { day: '2026-12-30', ids: ['b'] }], occ: 'dinner', taste: { n: 9 } };
  const out = Vault.addTo(here, file, [piece('b')]);
  assert.deepEqual(out.items.map(i => i.name), ['Renamed since', 'Piece b']);
  assert.deepEqual(out.log, [{ day: '2026-12-01', ids: ['b'] }, { day: '2026-12-30', ids: ['a'] }]);
  assert.equal(out.occ, 'work');
  assert.equal(out.taste.n, 9, 'a taste that has learned nothing yet takes the one from the file');
});

test('a taste that has learned something here is kept', () => {
  const here = { ...closet(piece('a')), taste: { n: 3 } };
  assert.equal(Vault.addTo(here, { ...closet(), taste: { n: 9 } }, []).taste.n, 3);
});
