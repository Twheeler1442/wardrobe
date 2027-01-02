/* Saves cut-out pictures small on every phone.
   Chrome and Android can save WebP, which has colour and a see-through edge in one small file. Safari cannot,
   and quietly hands back a PNG five times the size. There, the colour goes into one JPEG and the edge into a
   second grey one, both kept in a single file, and they are joined again when the picture is shown. */
(function (root) {
'use strict';

const CUTOUT = 'application/x-loadout-cutout', HEAD = 8, MAGIC = 0x4c445031;
const isCutout = blob => !!blob && blob.type === CUTOUT;

/* one file from two: a mark, the length of the first, then both */
function wrap(color, edge) {
  const head = new DataView(new ArrayBuffer(HEAD));
  head.setUint32(0, MAGIC);
  head.setUint32(4, color.size);
  return new Blob([head.buffer, color, edge], { type: CUTOUT });
}
async function unwrap(blob) {
  const head = new DataView(await blob.slice(0, HEAD).arrayBuffer());
  if (head.byteLength < HEAD || head.getUint32(0) !== MAGIC) throw new Error('not a cutout');
  const cut = HEAD + head.getUint32(4);
  return { color: blob.slice(HEAD, cut, 'image/jpeg'), edge: blob.slice(cut, blob.size, 'image/jpeg') };
}

/* ---------- canvas helpers ---------- */
function make(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
const pen = c => c.getContext('2d', { willReadFrequently: true });
const toBlob = (c, type, q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('blob')), type, q));
function load(blob) {
  return new Promise((ok, no) => {
    const im = new Image(), u = URL.createObjectURL(blob), done = f => x => { URL.revokeObjectURL(u); f(x); };
    im.onload = done(() => ok(im));
    im.onerror = done(no);
    im.src = u;
  });
}

/* asks once, and looks at what really comes back */
let webp;
const canWebp = () => webp = webp || toBlob(make(2, 2), 'image/webp').then(b => b.type === 'image/webp', () => false);

/* ---------- splitting and joining ---------- */
/* Behind the cloth the colour carries on outward, so a JPEG's soft blocks never pull white into the edge. */
function colorOf(canvas, pixels) {
  const { width: w, height: h } = canvas, solid = make(w, h), g = pen(solid), I = new ImageData(new Uint8ClampedArray(pixels), w, h);
  for (let i = 3; i < I.data.length; i += 4) I.data[i] = I.data[i] > 16 ? 255 : 0;
  g.putImageData(I, 0, 0);
  const out = make(w, h), o = pen(out);
  o.imageSmoothingQuality = 'high';
  o.drawImage(solid, 0, 0);
  o.globalCompositeOperation = 'destination-over';
  for (let k = 3; k < Math.max(w, h); k *= 3) {
    const small = make(w / k, h / k), s = pen(small);
    s.imageSmoothingQuality = 'high';
    s.drawImage(solid, 0, 0, small.width, small.height);
    o.drawImage(small, 0, 0, w, h);
  }
  o.fillStyle = '#888';
  o.fillRect(0, 0, w, h);
  return out;
}
function edgeOf(canvas, pixels) {
  const { width: w, height: h } = canvas, c = make(w, h), I = new ImageData(w, h);
  for (let i = 0; i < I.data.length; i += 4) {
    I.data[i] = I.data[i + 1] = I.data[i + 2] = pixels[i + 3];
    I.data[i + 3] = 255;
  }
  pen(c).putImageData(I, 0, 0);
  return c;
}
async function split(canvas) {
  const pixels = pen(canvas).getImageData(0, 0, canvas.width, canvas.height).data;
  const [color, edge] = await Promise.all([toBlob(colorOf(canvas, pixels), 'image/jpeg', .9), toBlob(edgeOf(canvas, pixels), 'image/jpeg', .9)]);
  return wrap(color, edge);
}

/* a canvas with the picture in it, no larger than max on its long side */
async function draw(blob, max = Infinity) {
  const two = isCutout(blob) ? await unwrap(blob) : { color: blob };
  const [color, edge] = await Promise.all([load(two.color), two.edge && load(two.edge)]);
  const k = Math.min(1, max / Math.max(color.naturalWidth, color.naturalHeight)), c = make(color.naturalWidth * k, color.naturalHeight * k), g = pen(c);
  g.imageSmoothingQuality = 'high';
  g.drawImage(color, 0, 0, c.width, c.height);
  if (!edge) return c;
  const e = make(c.width, c.height), q = pen(e);
  q.imageSmoothingQuality = 'high';
  q.drawImage(edge, 0, 0, c.width, c.height);
  const I = g.getImageData(0, 0, c.width, c.height), a = q.getImageData(0, 0, c.width, c.height).data;
  /* JPEG leaves a faint speckle in flat areas: pull nearly-clear to clear and nearly-solid to solid */
  for (let i = 0; i < a.length; i += 4) I.data[i + 3] = (a[i] - 5) * 255 / 245;
  g.putImageData(I, 0, 0);
  return c;
}

/* ---------- what the app uses ---------- */
/* the smallest good file for a cut-out canvas. Claude's own storage only takes ordinary pictures. */
async function encode(canvas) {
  if (await canWebp()) return toBlob(canvas, 'image/webp', .9);
  const cloud = root.Store && root.Store.where() === 'claude';
  return cloud ? toBlob(canvas, 'image/png') : split(canvas);
}
/* an ordinary picture file, for anything that cannot read ours */
const plain = async (blob, max) => isCutout(blob) ? toBlob(await draw(blob, max), 'image/png') : blob;
const url = async (blob, max) => URL.createObjectURL(await plain(blob, max));

const Pictures = { CUTOUT, isCutout, wrap, unwrap, canWebp, split, draw, encode, plain, url };
if (typeof module !== 'undefined' && module.exports) module.exports = Pictures;
root.Pictures = Pictures;
})(typeof self !== 'undefined' ? self : globalThis);
