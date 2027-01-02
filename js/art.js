/* Finds or makes the picture for a garment: a photo cutout, a sample render,
   or a clean flat lay tinted to the piece's own colour and pattern. */
(function (root) {
'use strict';
const cache = new Map(), wait = new Map(), base = new Map(), SAMPLE = new Set(DEMO_ITEMS.map(i => i.id));
const key = i => i.photo && !i.clean ? 'p:' + i.photo : i.sample && SAMPLE.has(i.id) ? 's:' + i.id : ['t', i.type, i.color, i.pattern || '', i.color2 || ''].join(':');
const load = src => { if (!base.has(src)) base.set(src, new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = src; })); return base.get(src); };
async function tint(i) {
  const im = await load(`img/base/${i.type}.webp`), c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d'), w = c.width, h = c.height, L = Engine.oklch(i.color).L;
  g.fillStyle = i.color; g.fillRect(0, 0, w, h); const c2 = i.color2 || (L > .6 ? '#2a3448' : '#ece6d8');
  if (i.pattern === 'stripe') { g.fillStyle = c2; for (let y = 6; y < h; y += 24) g.fillRect(0, y, w, 9); }
  if (i.pattern === 'plaid') { g.fillStyle = 'rgba(0,0,0,.3)'; for (let y = 0; y < h; y += 46) g.fillRect(0, y, w, 20); for (let x = 0; x < w; x += 46) g.fillRect(x, 0, 20, h); g.globalAlpha = .55; g.fillStyle = c2; for (let y = 31; y < h; y += 46) g.fillRect(0, y, w, 2.5); for (let x = 31; x < w; x += 46) g.fillRect(x, 0, 2.5, h); g.globalAlpha = 1; }
  if (i.pattern === 'heather') { g.fillStyle = 'rgba(255,255,255,.13)'; for (let k = 0; k < 2600; k++) g.fillRect(Math.random() * w, Math.random() * h, 1, 4); }
  if (i.pattern === 'camo') for (let k = 0; k < 70; k++) { g.fillStyle = [c2, 'rgba(0,0,0,.35)', 'rgba(0,0,0,.6)'][k % 3]; g.globalAlpha = .7; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 14 + Math.random() * 34, 7 + Math.random() * 13, Math.random() * 1.2 - .6, 0, 7); g.fill(); g.globalAlpha = 1; }
  g.globalCompositeOperation = 'multiply'; g.drawImage(im, 0, 0); if (L < .4) { g.globalCompositeOperation = 'screen'; g.globalAlpha = .13 * (1 - L); g.drawImage(im, 0, 0); g.globalAlpha = 1; }
  g.globalCompositeOperation = 'destination-in'; g.drawImage(im, 0, 0); return new Promise((ok, no) => c.toBlob(b => b ? ok(URL.createObjectURL(b)) : no(), 'image/webp', .9));
}
function url(i) { const k = key(i); return cache.get(k) || (k[0] === 's' ? `img/${i.id}.webp` : ''); }
function make(i) { const k = key(i); if (cache.has(k)) return Promise.resolve(cache.get(k)); if (!wait.has(k)) wait.set(k, (k[0] === 'p' ? Store.photo(i.photo) : k[0] === 's' ? Promise.resolve(`img/${i.id}.webp`) : tint(i)).catch(() => `img/base/${i.type}.webp`).then(u => { cache.set(k, u); return u; })); return wait.get(k); }
/* the picture as a canvas, no larger than max on its long side */
async function canvas(i, max) {
  const k = key(i);
  if (k[0] === 'p') try { return await Pictures.draw(await Store.raw(i.photo), max); } catch (e) { i = { ...i, photo: undefined }; }
  const im = await load(await make(i)), f = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
  c.width = Math.round(im.naturalWidth * f);
  c.height = Math.round(im.naturalHeight * f);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(im, 0, 0, c.width, c.height);
  return c;
}
/* <img data-g="id"> gets its picture here, after the markup is on the page */
const hasOrig = i => !!(i && (i.orig || i.sample && SAMPLE.has(i.id) && i.type !== 'belt')), before = i => i.before ? Store.photo(i.before) : i.sample && SAMPLE.has(i.id) && !i.photo && i.type !== 'belt' ? Promise.resolve(`img/before/${i.id}.webp`) : null, orig = i => i.orig ? Store.photo(i.orig) : Promise.resolve(`img/shots/${i.id}.webp`);
function fill(el, find) { el.querySelectorAll('img[data-g]').forEach(im => { let i = find(im.dataset.g); if (!i) return; if (im.dataset.v === 'orig') { orig(i).then(u => { if (im.isConnected) im.src = u; }).catch(() => { }); return; } if (im.dataset.v === 'before') { const p = before(i); if (p) p.then(u => { if (im.isConnected) im.src = u; }).catch(() => { }); return; } if (im.dataset.v === 'draw') i = { ...i, clean: true, sample: false }; const u = url(i); if (u) { if (im.getAttribute('src') !== u) im.src = u; } else make(i).then(v => { if (im.isConnected) im.src = v; }); }); }
root.Art = { key, canvas, hasBefore: i => !!(i && !i.clean && before(i)), url, make, fill, hasOrig, orig };
})(self);
