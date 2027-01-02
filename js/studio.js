/* Turns an ordinary phone photo of a garment into a studio product shot. It is still the person's
   own photo: every thread and logo comes from the camera, nothing is invented.

   1. A small model (U2-Net-p, runs on the phone) finds the garment, first in the whole photo and
      then again up close.
   2. Colour clusters and edges tidy that outline; a guided filter fits it to the fabric's real edge.
   3. A second small model finds the creases and takes them off. The light is evened out, the room's
      tint and the background's fringe are removed.
   4. It is straightened, squared up left to right, given gentle depth and laid on a soft shadow.

   If the model cannot run, Cutout.cut does a simpler job with no model. */
(function (root) {
'use strict';
const N = 320, make = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }, ctx = c => c.getContext('2d', { willReadFrequently: true }), clamp = (v, a, b) => v < a ? a : v > b ? b : v, smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); }, breathe = () => new Promise(r => setTimeout(r, 0));

/* ---------- the model, in a worker ---------- */
let worker, dead = false, seq = 0; const wait = new Map();
function start() { if (worker || dead) return worker; try { worker = new Worker(new URL('js/lens.worker.js', document.baseURI), { type: 'module' }); worker.onmessage = e => { const w = wait.get(e.data.id); if (!w) return; wait.delete(e.data.id); e.data.error ? w[1](new Error(e.data.error)) : w[0](e.data); }; worker.onerror = () => fail(); } catch (e) { dead = true; } return worker; }
function fail() { dead = true; for (const w of wait.values()) w[1](new Error('model unavailable')); wait.clear(); if (worker) worker.terminate(); worker = null; }
const call = (msg, ms, move) => new Promise((ok, no) => { if (!start()) return no(new Error('model unavailable')); const id = ++seq, t = setTimeout(() => { if (wait.delete(id)) no(new Error('slow')); }, ms); wait.set(id, [v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); no(e); }]); worker.postMessage({ id, ...msg }, move || []); });
/* starts the download early, so the first photo does not wait for it */
let ready = false; const warm = () => call({}, 90000).then(() => ready = true, () => { fail(); return false; });
let first = true, brain;
async function look(src, r, note) { const c = make(N, N), g = ctx(c); g.imageSmoothingQuality = 'high'; g.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, N, N); const d = g.getImageData(0, 0, N, N).data; if (note) note.rgba = d.slice(); const o = await call({ rgba: d }, first ? 90000 : 30000, [d.buffer]); first = false; if (o.peak < .3) return new Float32Array(N * N); return o.p; }

/* ---------- small image tools on plain arrays ---------- */
function box(a, w, h, r) { r = Math.max(1, Math.round(r)); const t = new Float32Array(w * h), o = new Float32Array(w * h); for (let y = 0; y < h; y++) { const q = y * w; let s = 0; for (let x = 0; x <= r && x < w; x++) s += a[q + x]; for (let x = 0; x < w; x++) { t[q + x] = s / (Math.min(w - 1, x + r) - Math.max(0, x - r) + 1); if (x + r + 1 < w) s += a[q + x + r + 1]; if (x - r >= 0) s -= a[q + x - r]; } }
  const s = new Float32Array(w); for (let y = 0; y <= r && y < h; y++) for (let x = 0; x < w; x++) s[x] += t[y * w + x]; for (let y = 0; y < h; y++) { const n = Math.min(h - 1, y + r) - Math.max(0, y - r) + 1, q = y * w, add = y + r + 1 < h ? (y + r + 1) * w : -1, sub = y - r >= 0 ? (y - r) * w : -1; for (let x = 0; x < w; x++) { o[q + x] = s[x] / n; if (add >= 0) s[x] += t[add + x]; if (sub >= 0) s[x] -= t[sub + x]; } } return o; }
const gauss = (a, w, h, s) => { const r = Math.max(1, s * .98); return box(box(box(a, w, h, r), w, h, r), w, h, r); }, mul = (a, b) => { const o = new Float32Array(a.length); for (let i = 0; i < o.length; i++) o[i] = a[i] * b[i]; return o; };
const inside = (a, m, w, h, s) => { const n = gauss(mul(a, m), w, h, s), d = gauss(m, w, h, s); for (let i = 0; i < n.length; i++) n[i] = d[i] > 1e-3 ? n[i] / d[i] : a[i]; return n; };
/* bilinear read of a small map at 0..1 coordinates */
const reader = (a, w, h) => (u, v) => { const x = clamp(u * w - .5, 0, w - 1.001), y = clamp(v * h - .5, 0, h - 1.001), i = x | 0, j = y | 0, p = x - i, q = y - j, k = j * w + i, r = Math.min(1, w - 1 - i), d = j < h - 1 ? w : 0; return (a[k] * (1 - p) + a[k + r] * p) * (1 - q) + (a[k + d] * (1 - p) + a[k + d + r] * p) * q; };
/* guided filter with a colour guide (He et al.): makes a rough outline follow the picture's own edges */
function guided(I, p, w, h, r, eps) {
  const n = w * h, [R, G, B] = I, mR = box(R, w, h, r), mG = box(G, w, h, r), mB = box(B, w, h, r), mp = box(p, w, h, r), cR = box(mul(R, p), w, h, r), cG = box(mul(G, p), w, h, r), cB = box(mul(B, p), w, h, r), rr = box(mul(R, R), w, h, r), rg = box(mul(R, G), w, h, r), rb = box(mul(R, B), w, h, r), gg = box(mul(G, G), w, h, r), gb = box(mul(G, B), w, h, r), bb = box(mul(B, B), w, h, r), A = [0, 1, 2, 3].map(() => new Float32Array(n));
  for (let i = 0; i < n; i++) { const a = rr[i] - mR[i] * mR[i] + eps, b = rg[i] - mR[i] * mG[i], c = rb[i] - mR[i] * mB[i], d = gg[i] - mG[i] * mG[i] + eps, e = gb[i] - mG[i] * mB[i], f = bb[i] - mB[i] * mB[i] + eps, x = cR[i] - mR[i] * mp[i], y = cG[i] - mG[i] * mp[i], z = cB[i] - mB[i] * mp[i], i0 = d * f - e * e, i1 = c * e - b * f, i2 = b * e - c * d, D = a * i0 + b * i1 + c * i2 || 1e-12, p0 = (i0 * x + i1 * y + i2 * z) / D, p1 = (i1 * x + (a * f - c * c) * y + (b * c - a * e) * z) / D, p2 = (i2 * x + (b * c - a * e) * y + (a * d - b * b) * z) / D; A[0][i] = p0; A[1][i] = p1; A[2][i] = p2; A[3][i] = mp[i] - p0 * mR[i] - p1 * mG[i] - p2 * mB[i]; }
  return A.map(a => box(a, w, h, r));
}

/* the garment's place in the photo: the largest likely area, plus anything of real size next to it */
function place(p) { const on = new Uint8Array(N * N), seen = new Uint8Array(N * N), L = []; for (let i = 0; i < on.length; i++) on[i] = p[i] > .45 ? 1 : 0; for (let i = 0; i < on.length; i++) if (on[i] && !seen[i]) { const st = [i], b = { n: 0, x0: N, x1: 0, y0: N, y1: 0 }; seen[i] = 1; while (st.length) { const a = st.pop(), x = a % N, y = (a / N) | 0; b.n++; if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y; for (const j of [x ? a - 1 : -1, x < N - 1 ? a + 1 : -1, a - N, a + N]) if (j >= 0 && j < on.length && on[j] && !seen[j]) { seen[j] = 1; st.push(j); } } L.push(b); } if (!L.length) return null; L.sort((a, b) => b.n - a.n); if (L[0].n < N * N * .006) return null; const m = L.filter(b => b.n > L[0].n * .2), x0 = Math.min(...m.map(b => b.x0)), y0 = Math.min(...m.map(b => b.y0)); return { x: x0 / N, y: y0 / N, w: (Math.max(...m.map(b => b.x1)) + 1 - x0) / N, h: (Math.max(...m.map(b => b.y1)) + 1 - y0) / N }; }

/* ---------- what kind of garment is it? ----------
   A small network over the outline, the inner edges and the colour. Trained on 3,700 real photos; see docs/design.md. */
const SUB = { tee: ['tee'], tank: ['tank'], polo: ['polo'], hoodie: ['hoodie'], blazer: ['blazer'], shorts: ['shorts', 'gymshorts'], longsleeve: ['longsleeve', 'sweater', 'henley'], shirt: ['oxford', 'flannel'], pants: ['chinos', 'jeans', 'joggers', 'trousers'], jacket: ['fieldjacket', 'puffer', 'bomber', 'shell'], shoes: ['sneaker', 'runner', 'workboot', 'derby'], cap: ['cap', 'beanie'] };
const unpack = ([b, s]) => { const t = atob(b), o = new Float32Array(t.length); for (let i = 0; i < o.length; i++) o[i] = (t.charCodeAt(i) << 24 >> 24) * s; return o; }, learned = () => brain = brain || fetch(new URL('ml/kind.json', document.baseURI)).then(r => r.json()).then(j => ({ c: j.c, h: j.h, ...Object.fromEntries(['mu', 'sd', 'w1', 'b1', 'w2', 'b2'].map(k => [k, unpack(j[k])])) }));
/* average over an area, the way a careful shrink does it */
function shrink(a, x0, y0, x1, y1, n) { const o = new Float32Array(n * n), sx = (x1 - x0) / n, sy = (y1 - y0) / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const l = x0 + i * sx, r = l + sx, t = y0 + j * sy, b = t + sy; let s = 0, w = 0; for (let y = t | 0; y < Math.min(N, Math.ceil(b)); y++) { const v = Math.min(b, y + 1) - Math.max(t, y); for (let x = l | 0; x < Math.min(N, Math.ceil(r)); x++) { const q = v * (Math.min(r, x + 1) - Math.max(l, x)); s += a[y * N + x] * q; w += q; } } o[j * n + i] = s / (w || 1); } return o; }
const labOf = (r, g, b) => { const f = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, h = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116, R = f(r), G = f(g), B = f(b), x = h((.412453 * R + .35758 * G + .180423 * B) / .950456), y = h(.212671 * R + .71516 * G + .072169 * B), z = h((.019334 * R + .119193 * G + .950227 * B) / 1.088754); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
async function kindOf(p, d, ratio) {
  const m = await learned(), on = new Float32Array(N * N); for (let i = 0; i < on.length; i++) on[i] = p[i] > .6 ? 1 : 0; const er = box(on, N, N, 2).map(v => v > .999 ? 1 : 0); let x0 = N, x1 = -1, y0 = N, y1 = -1; for (let i = 0; i < er.length; i++) if (er[i]) { const x = i % N, y = (i / N) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } if (x1 < 0) return null; x0 = Math.max(0, x0 - 2); y0 = Math.max(0, y0 - 2); x1 = Math.min(N, x1 + 3); y1 = Math.min(N, y1 + 3);
  const G = new Float32Array(N * N), gx = new Float32Array(N * N), gy = new Float32Array(N * N); for (let i = 0; i < G.length; i++) G[i] = (.299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2]) / 255; for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = y * N + x; gx[i] = Math.abs(G[i - N + 1] - G[i - N - 1] + 2 * (G[i + 1] - G[i - 1]) + G[i + N + 1] - G[i + N - 1]); gy[i] = Math.abs(G[i + N - 1] - G[i - N - 1] + 2 * (G[i + N] - G[i - N]) + G[i + N + 1] - G[i - N + 1]); }
  const inn = box(on, N, N, 4), L = [[], [], []]; for (let i = 0; i < inn.length; i += 3) if (inn[i] > .999) labOf(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]).forEach((v, k) => L[k].push(v)); const med = L.map(a => a.sort((q, w) => q - w)[a.length >> 1] || 0), clip = a => a.map(v => Math.min(1, v)), F = [Math.log((x1 - x0) * ratio / (y1 - y0)), ...shrink(p, x0, y0, x1, y1, 24), ...clip(shrink(gx, x0, y0, x1, y1, 12)), ...clip(shrink(gy, x0, y0, x1, y1, 12)), med[0] / 100, med[1] / 60, med[2] / 60].map((v, i) => (v - m.mu[i]) / m.sd[i]);
  const h = new Float32Array(m.h), n = m.c.length, o = Array.from(m.b2); for (let j = 0; j < m.h; j++) { let s = m.b1[j]; for (let i = 0; i < F.length; i++) s += F[i] * m.w1[i * m.h + j]; h[j] = Math.max(0, s); } for (let k = 0; k < n; k++) for (let j = 0; j < m.h; j++) o[k] += h[j] * m.w2[j * n + k]; const top = Math.max(...o), e = o.map(v => Math.exp(v - top)), sum = e.reduce((a, b) => a + b), R = m.c.map((c, k) => ({ c, p: e[k] / sum })).sort((a, b) => b.p - a.p);
  /* the colour settles jeans against chinos, and very dark or bright puffs do not matter here */
  const sub = c => c === 'pants' && med[2] < -7 ? ['jeans', 'chinos', 'joggers', 'trousers'] : c === 'pants' && med[0] < 24 ? ['jeans', 'trousers', 'joggers', 'chinos'] : SUB[c], list = []; for (const r of R.slice(0, 3)) for (const t of sub(r.c)) if (list.length < 7 && !list.includes(t)) list.push(t); return { type: list[0], p: R[0].p, list, all: R.slice(0, 4) };
}

/* Finds the garment and its outline. If the outline runs into the side of the crop while the photo
   carries on, the crop was too tight (a cuff, a hem): widen it and look again. */
async function locate(src, given, opt) {
  const sw = src.width, sh = src.height, note = opt.guess ? {} : null;
  const P1 = await look(src, { x: 0, y: 0, w: sw, h: sh }, note), kind = note ? await kindOf(P1, note.rgba, sw / sh).catch(() => null) : null;
  const b = given || place(P1); if (!b) return null;
  const pad = given ? .07 : .1, r1 = reader(P1, N, N);
  let x0 = Math.max(0, (b.x - b.w * pad) * sw), y0 = Math.max(0, (b.y - b.h * pad) * sh), x1 = Math.min(sw, (b.x + b.w * (1 + pad)) * sw), y1 = Math.min(sh, (b.y + b.h * (1 + pad)) * sh);
  for (let round = 0; ; round++) {
    const cw = x1 - x0, ch = y1 - y0; if (cw < 12 || ch < 12) return null;
    const r2 = reader(await look(src, { x: x0, y: y0, w: cw, h: ch }), N, N), q = 288 / Math.max(cw, ch), sm = make(cw * q, ch * q), w = sm.width, h = sm.height, gs = ctx(sm);
    gs.imageSmoothingQuality = 'high'; gs.drawImage(src, x0, y0, cw, ch, 0, 0, w, h);
    /* two opinions, one from the whole photo and one from up close, then colour and edges */
    const d = gs.getImageData(0, 0, w, h).data, P = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = (x + .5) / w, v = (y + .5) / h, a = r1((x0 + u * cw) / sw, (y0 + v * ch) / sh), c = r2(u, v); P[y * w + x] = opt.several ? a * .2 + c * .8 : Math.max(a, c) * .4 + (a + c) * .3; }
    const M = Cutout.mask(d, w, h, opt.bias || 0, true, opt.several, P), O = M.out, run = [0, 0, 0, 0];
    for (let y = 0; y < h; y++) { run[0] += O[y * w + 3]; run[2] += O[y * w + w - 4]; } for (let x = 0; x < w; x++) { run[1] += O[3 * w + x]; run[3] += O[(h - 4) * w + x]; }
    const room = [x0 > 2, y0 > 2, x1 < sw - 2, y1 < sh - 2], tight = room.map((r, k) => r && run[k] > (k % 2 ? w : h) * .012);
    if (given || round === 2 || !tight.some(Boolean)) return { x0, y0, cw, ch, w, h, d, P, M, O, kind };
    const g = Math.max(cw, ch) * .22; if (tight[0]) x0 = Math.max(0, x0 - g); if (tight[1]) y0 = Math.max(0, y0 - g); if (tight[2]) x1 = Math.min(sw, x1 + g); if (tight[3]) y1 = Math.min(sh, y1 + g);
  }
}

/* ---------- the iron ----------
   A second small model looks at the cloth and answers one question: how much of the light and dark here
   is a crease? Only that part is taken off. Prints, stripes, seams, pockets and knits are left alone,
   because it was trained on garments where it had to tell them apart. */
const FLAT = new Set(['puffer', 'vest', 'parka', 'sneaker', 'runner', 'chelsea', 'workboot', 'derby', 'loafer', 'belt', 'cap', 'beanie']), /* denim fades where it is worn, and that is the garment, not the light */ WORN = new Set(['jeans', 'denimjacket']), SOFT = new Set(['jeans', 'denimjacket', 'sweater', 'cardigan', 'quarterzip', 'fieldjacket', 'bomber', 'shell', 'overcoat']);
/* quilting is not a wrinkle and shoes do not get ironed; knits and coats get a lighter hand */
const ironFor = (type, level = 1) => type && FLAT.has(type) ? 0 : level * (type && SOFT.has(type) ? .7 : 1);
let noIron = false;
async function creases(big, O, w, h) {
  if (noIron || dead) return null;
  const W = big.width, H = big.height, z = 408 / Math.max(W, H), iw = Math.round(W * z), ih = Math.round(H * z), fw = Math.ceil((iw + 4) / 32) * 32, fh = Math.ceil((ih + 4) / 32) * 32, c = make(fw, fh), g = ctx(c); g.imageSmoothingQuality = 'high'; g.drawImage(big, 2, 2, iw, ih);
  const d = g.getImageData(0, 0, fw, fh).data, n = fw * fh, x = new Float32Array(n * 4), rO = reader(Float32Array.from(O), w, h), S = [0, 0, 0]; let on = 0;
  for (let j = 0; j < ih; j++) for (let i = 0; i < iw; i++) { const p = (j + 2) * fw + i + 2; if (rO((i + .5) / iw, (j + .5) / ih) < .6) continue; const R = Math.log(d[p * 4] + 8), G = Math.log(d[p * 4 + 1] + 8), B = Math.log(d[p * 4 + 2] + 8), v = [.3 * R + .59 * G + .11 * B, R - G, B - G]; for (let k = 0; k < 3; k++) { x[k * n + p] = v[k]; S[k] += v[k]; } x[3 * n + p] = 1; on++; }
  if (on < 400) return null; for (let p = 0; p < n; p++) if (x[3 * n + p]) for (let k = 0; k < 3; k++) x[k * n + p] = (x[k * n + p] - S[k] / on) * 2;
  try { const o = (await call({ iron: x, w: fw, h: fh }, 60000, [x.buffer])).p, out = new Float32Array(iw * ih); for (let j = 0; j < ih; j++) for (let i = 0; i < iw; i++) out[j * iw + i] = o[(j + 2) * fw + i + 2] * .5; return reader(out, iw, ih); } catch (e) { if (!/slow/.test(e.message)) noIron = true; return null; }
}

/* src: canvas or bitmap. given: {x,y,w,h} as 0..1 fractions, when the garment's place is already known.
   opt.iron: 0 leaves every crease, 1 takes out as many as it can.
   Same result as Cutout.cut: the finished picture, the original, the colour and what is wrong with the photo. */
async function render(src, given, opt = {}) {
  if (dead) return Cutout.cut(src, given, opt);
  const sw = src.width, sh = src.height; let L0;
  try { L0 = await locate(src, given, opt); } catch (e) { if (!/slow/.test(e.message)) fail(); }
  if (!L0) return Cutout.cut(src, given, opt);
  const { x0, y0, cw, ch, w, h, d, P, M, O, kind } = L0, max = opt.max || 1160, k = Math.min(1.6, max / Math.max(cw, ch)), W = Math.round(cw * k), H = Math.round(ch * k), big = make(W, H), g = ctx(big); g.imageSmoothingQuality = 'high'; g.drawImage(src, x0, y0, cw, ch, 0, 0, W, H); const I = g.getImageData(0, 0, W, H), D = I.data;
  const zo = Math.min(1, 1000 / Math.max(sw, sh)), shown = given ? make(cw * Math.min(1, k), ch * Math.min(1, k)) : make(sw * zo, sh * zo); { const s = shown.getContext('2d'); s.imageSmoothingQuality = 'high'; given ? s.drawImage(src, x0, y0, cw, ch, 0, 0, shown.width, shown.height) : s.drawImage(src, 0, 0, shown.width, shown.height); }

  /* close pinholes, but not real gaps such as the space between a sleeve and the body */
  { const seen = new Uint8Array(w * h); for (let i = 0; i < O.length; i++) if (!O[i] && !seen[i]) { const st = [i], L = []; let edge = false; seen[i] = 1; while (st.length) { const a = st.pop(), x = a % w; L.push(a); if (!x || x === w - 1 || a < w || a >= w * (h - 1)) edge = true; for (const j of [x ? a - 1 : -1, x < w - 1 ? a + 1 : -1, a - w, a + w]) if (j >= 0 && j < O.length && !O[j] && !seen[j]) { seen[j] = 1; st.push(j); } } let fl = 0; if (M.floorish) for (const a of L) if (M.floorish[a]) fl++; const slit = fl > L.length * .5 && Cutout.isGap(L, w, [M.box[0] * w, M.box[1] * h, (M.box[0] + M.box[2]) * w, (M.box[1] + M.box[3]) * h]); if (!edge && !slit && (L.length < w * h * .0025 || L.length < w * h * .012 && L.reduce((s, a) => s + P[a], 0) / L.length > .6)) for (const a of L) O[a] = 1; } }
  const raw = Cutout.mainColor(d, O, w, h); M.share = M.area * cw * ch / (sw * sh); const atEdge = [x0 < 3, y0 < 3, x0 + cw > sw - 3, y0 + ch > sh - 3]; let tc = 0, tn = 0; for (let y = 2; y < h - 2; y++) { if (atEdge[0]) { tc += O[y * w + 2]; tn++; } if (atEdge[2]) { tc += O[y * w + w - 3]; tn++; } } for (let x = 2; x < w - 2; x++) { if (atEdge[1]) { tc += O[2 * w + x]; tn++; } if (atEdge[3]) { tc += O[(h - 3) * w + x]; tn++; } } M.touch = tn ? tc / tn : 0; M.ok = M.area > .03 && M.area < .97;
  const check = Cutout.inspect(given ? shown : src, M), color = Cutout.hex(raw); if (given && opt.several) check.flags = check.flags.filter(f => f !== 'far'); if (!M.ok) return { canvas: big, original: shown, color, ok: false, check, kind }; await breathe();

  /* fit the outline to the fabric's edge */
  const z = Math.min(1, 512 / Math.max(W, H)), gw = Math.round(W * z), gh = Math.round(H * z), gc = make(gw, gh), gg = ctx(gc); gg.imageSmoothingQuality = 'high'; gg.drawImage(big, 0, 0, gw, gh); const gd = gg.getImageData(0, 0, gw, gh).data, n = gw * gh, C = [0, 1, 2].map(c => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = gd[i * 4 + c] / 255; return o; }), rO = reader(Float32Array.from(O), w, h), m = new Float32Array(n); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) m[y * gw + x] = smooth(.25, .75, rO((x + .5) / gw, (y + .5) / gh));
  const co = guided(C, m, gw, gh, Math.max(3, Math.round(gw * .009)), 4e-4).map(a => reader(a, gw, gh)), rm = reader(gauss(m, gw, gh, 3), gw, gh), A = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = (x + .5) / W, v = (y + .5) / H, near = rm(u, v), i = y * W + x; if (near < .02) continue; if (near > .985) { A[i] = 1; continue; } const p = i * 4; A[i] = smooth(.2, .8, co[0](u, v) * D[p] / 255 + co[1](u, v) * D[p + 1] / 255 + co[2](u, v) * D[p + 2] / 255 + co[3](u, v)); }
  /* a thin line of floor can ride along with the outline. Near the edge, find what is closer in colour to the background
     just outside than to the cloth just inside, as long as the two are easy to tell apart. It gets the cloth's colour
     further down: cutting it off instead would take nicks out of a brightly lit collar. */
  let floorish; { const e2 = gauss(m, gw, gh, 2), e6 = gauss(m, gw, gh, 6), cloth = Float32Array.from(e6, v => v > .9 ? 1 : 0), floor = Float32Array.from(e2, v => v < .02 ? 1 : 0), far = Math.max(4, gw * .014), K = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    for (let i = 0; i < n; i++) { const R = Math.log(gd[i * 4] + 12), G = Math.log(gd[i * 4 + 1] + 12), B = Math.log(gd[i * 4 + 2] + 12); K[0][i] = (.3 * R + .59 * G + .11 * B) * .35; K[1][i] = R - G; K[2][i] = B - G; }
    const mean = w => { const d = gauss(w, gw, gh, far); return K.map(a => { const t = gauss(mul(a, w), gw, gh, far); for (let i = 0; i < n; i++) t[i] = d[i] > .002 ? t[i] / d[i] : NaN; return t; }); }, In = mean(cloth), Out = mean(floor), trim = new Float32Array(n).fill(1), dist = (i, Q) => Math.hypot(K[0][i] - Q[0][i], K[1][i] - Q[1][i], K[2][i] - Q[2][i]);
    for (let i = 0; i < n; i++) if (e2[i] > .01 && e6[i] < .985) { const gap = Math.hypot(In[0][i] - Out[0][i], In[1][i] - Out[1][i], In[2][i] - Out[2][i]); if (!(gap > .12)) continue; const a = dist(i, In), b = dist(i, Out), q = b / (a + b + 1e-6); trim[i] = 1 - (1 - smooth(.3, .52, q)) * (e2[i] < .97 ? smooth(.12, .3, gap) : smooth(.5, .7, gap)); }
    floorish = reader(box(trim, gw, gh, 1), gw, gh); }
  { const r = Math.max(1, Math.round(Math.max(W, H) / 420)), t = box(box(A, W, H, r), W, H, r); for (let i = 0; i < t.length; i++) A[i] = t[i] > .995 ? 1 : smooth(.36, .84, t[i]); } await breathe();

  /* creases first, then the light. Both are worked out small and applied large, so the weave stays untouched */
  const type = opt.type || kind && kind.p > .6 && kind.type, level = ironFor(type, opt.iron ?? 1), worn = WORN.has(type), even = worn ? .25 : 1, crease = level ? await creases(big, O, w, h) : null, take = new Float32Array(n);
  /* cloth curves away at its outline, and that shade is its shape, not a crease: ease off there or it gets a pale rim */
  const well = gauss(m, gw, gh, Math.max(gw, gh) * .007).map(v => smooth(.62, .97, v)); if (crease) for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const i = y * gw + x; take[i] = crease((x + .5) / gw, (y + .5) / gh) * level * (.3 + .7 * well[i]); }
  /* A logo, a drawstring or a button has a sharp edge and is brighter, darker or another colour than the cloth around it.
     A crease fades in and out, and the model mostly explains it. There, take off only the shading of the cloth beside it and leave the detail itself alone. */
  const sure = Float32Array.from(m, v => v > .9 ? 1 : 0), keep = new Float32Array(n); if (crease) {
    const ch = [new Float32Array(n), new Float32Array(n), new Float32Array(n)]; for (let i = 0; i < n; i++) { const R = Math.log(gd[i * 4] + 10), G = Math.log(gd[i * 4 + 1] + 10), B = Math.log(gd[i * 4 + 2] + 10); ch[0][i] = .3 * R + .59 * G + .11 * B; ch[1][i] = R - G; ch[2][i] = B - G; }
    const ar = ch.map(a => inside(a, sure, gw, gh, Math.max(gw, gh) * .03)), cl = [1, 2].map(k => box(ch[k], gw, gh, 1)), dim = inside(ch[0], sure, gw, gh, 2.4), crisp = box(ch[0].map((v, i) => sure[i] * Math.abs(v - dim[i])), gw, gh, 2); for (let i = 0; i < n; i++) if (sure[i]) { const e = ch[0][i] - ar[0][i], c = Math.hypot(cl[0][i] - ar[1][i], cl[1][i] - ar[2][i]); keep[i] = Math.max(e > 0 ? smooth(.24, .46, e) : smooth(.6, 1, -e), smooth(.1, .2, c) * smooth(2.9, 3.6, ch[0][i])) * smooth(.06, .12, crisp[i]) * well[i] * Math.max(smooth(.75, 1.1, e) /* white on black is never a crease */, 1 - smooth(.2, .5, Math.abs(e) > .05 ? take[i] / e : 0)); }
    /* when a lot of the garment counts as a detail it is a plaid or a print, and the model handles those better alone */
    let some = 0, all = 0; for (let i = 0; i < n; i++) if (sure[i]) { some += keep[i]; all++; } const few = 1 - smooth(.05, .12, some / (all || 1)); for (let i = 0; i < n; i++) keep[i] *= few;
    const wide = box(keep, gw, gh, 1), near = inside(take, sure.map((v, i) => v * (1 - keep[i])), gw, gh, 3); for (let i = 0; i < n; i++) { keep[i] = Math.min(1, Math.max(keep[i], wide[i] * 1.6)); take[i] += (near[i] - take[i]) * keep[i]; }
    if (worn) { const wash = inside(take, sure, gw, gh, Math.max(gw, gh) * .03); for (let i = 0; i < n; i++) take[i] -= wash[i] * .85; }
  }
  const rt = crease && reader(take, gw, gh);
  const lum = new Float32Array(n); for (let i = 0; i < n; i++) lum[i] = Math.log(.3 * gd[i * 4] + .59 * gd[i * 4 + 1] + .11 * gd[i * 4 + 2] + 10) - take[i]; const S = Math.max(gw, gh), core = Float32Array.from(m, v => v > .9 ? 1 : 0), slow = inside(lum, core, gw, gh, S * .15), mid = inside(lum, core, gw, gh, S * .045), fine = crease ? box(lum, gw, gh, 1).map((v, i) => well[i] > .5 ? v : lum[i]) : inside(lum, core, gw, gh, 1.4); let mean = 0, mn = 0, busy = 0; for (let i = 0; i < n; i++) if (core[i]) { mean += slow[i]; mn++; busy += Math.abs(fine[i] - mid[i]); } mean /= mn || 1; busy /= mn || 1; let hf = 0; { const b1 = box(lum, gw, gh, 1); for (let i = 0; i < n; i++) if (core[i] && well[i] > .9) hf += Math.abs(lum[i] - b1[i]); hf /= mn || 1; } /* heather and tweed are speckled all over: much of their detail is tiny. Pressing that would smear it */ const speck = smooth(.31, .4, hf / (busy || 1));
  const plain = opt.pattern && !/solid|heather/.test(opt.pattern) ? .15 : 1 - smooth(.16, .3, busy) * .8, press = (crease ? .3 : .55) * level * plain, fix = new Float32Array(n);
  /* the model leaves thin lines it cannot tell from a seam. Where the cloth around a line is clearly creased, the line
     most likely is too, so press harder there; where the cloth lies flat, a line is a seam and stays. */
  const act = crease && inside(take.map(Math.abs), core, gw, gh, S * .03).map(v => smooth(.02, .075, v)); for (let i = 0; i < n; i++) { const e = fine[i] - mid[i], soft = e * Math.exp(-((e / .34) ** 2)); fix[i] = -clamp(slow[i] - mean, -.42, .42) * .72 * even - clamp(mid[i] - slow[i], -.3, .3) * .4 * plain * level * even - soft * (act ? press + .7 * act[i] * level * plain * (1 - speck * .85) : press) * (.3 + .7 * well[i]) * (1 - keep[i]); }
  /* creases also shift the colour a little: shadows go warm or cool. Even that out, but leave real
     colour changes alone. A deep shadow holds the floor's colour, which turns vivid once it is lifted, so the
     more a spot is brightened the closer it is held to the cloth around it. */
  const pale = 1 - smooth(.08, .2, (Math.max(...raw) - Math.min(...raw)) / Math.max(30, ...raw)) /* white, grey and black cloth shows every reflection */, hueFix = crease ? [0, 2].map(c => { const q = new Float32Array(n); for (let i = 0; i < n; i++) q[i] = Math.log(gd[i * 4 + c] + 8) - Math.log(gd[i * 4 + 1] + 8); const a = inside(q, core, gw, gh, S * .2), b = inside(q, core, gw, gh, 1.4), o = new Float32Array(n); for (let i = 0; i < n; i++) { const e = b[i] - a[i], up = smooth(.14, .42, fix[i] - take[i]), k = Math.exp(-((e / (.11 + .05 * pale)) ** 2)) * level * .85, lim = .055 + .07 * pale + up * .6, in1 = Math.max(well[i], up, pale * .7); o[i] = clamp(-e * (k + (1 - k) * up), -lim, lim) * in1 * (1 - keep[i]); } return reader(gauss(o, gw, gh, 1), gw, gh); }) : null;
  let rf0 = null; if (crease) { const lum0 = Float32Array.from(lum, (v, i) => v + take[i]), slow0 = inside(lum0, core, gw, gh, S * .15), f0 = new Float32Array(n); let m0 = 0; for (let i = 0; i < n; i++) if (core[i]) m0 += slow0[i]; m0 /= mn || 1; for (let i = 0; i < n; i++) f0[i] = -clamp(slow0[i] - m0, -.42, .42) * .6 * even; rf0 = reader(gauss(f0, gw, gh, 1), gw, gh); }
  const rf = reader(crease ? box(fix, gw, gh, 1) : gauss(fix, gw, gh, 1), gw, gh), depth = reader(gauss(m, gw, gh, S * .013), gw, gh);
  /* colour: use the known colour if there is one, otherwise take out part of the room's tint and lift a dim photo */
  const L = .3 * raw[0] + .59 * raw[1] + .11 * raw[2], want = opt.color ? Cutout.rgb(opt.color) : null; let gain; { let bg = [0, 0, 0], bn = 0, hist = new Uint32Array(256), all = 0; for (let i = 0; i < w * h; i++) { const y = .3 * d[i * 4] + .59 * d[i * 4 + 1] + .11 * d[i * 4 + 2]; hist[y | 0]++; all++; if (!O[i]) { for (let c = 0; c < 3; c++) bg[c] += d[i * 4 + c]; bn++; } } let p90 = 255, s = 0; while (p90 > 0 && (s += hist[p90]) < all * .1) p90--; const up = clamp(206 / Math.max(40, p90), 1, 1.42), bl = (.3 * bg[0] + .59 * bg[1] + .11 * bg[2]) / Math.max(1, bn), bs = bn ? (Math.max(...bg) - Math.min(...bg)) / bn / Math.max(20, bl) : 1, /* a wall or a sheet shows the light's colour; a wood floor or a red blanket only shows its own */ tint = .42 * (1 - smooth(.1, .3, bs)); gain = [0, 1, 2].map(c => up * (1 + (clamp(bl / Math.max(20, bg[c] / Math.max(1, bn)), .8, 1.25) - 1) * tint)); if (want) gain = gain.map((v, c) => v * .35 + clamp((want[c] + 8) / (raw[c] + 8), .7, 1.7) * .65); }
  const peak = Math.max(...raw.map((v, i) => v * gain[i])); if (peak > 240) gain = gain.map(v => v * 240 / peak);
  /* the background's colour bleeds into the last few pixels: borrow the fabric's colour from just inside */
  const inn = new Float32Array(n), er = gauss(m, gw, gh, 2); for (let i = 0; i < n; i++) inn[i] = er[i] > .93 ? 1 : 0; const fr = Math.max(3, S * .009), den = gauss(inn, gw, gh, fr), edge = C.map(a => { const t = gauss(mul(a, inn), gw, gh, fr); for (let i = 0; i < n; i++) t[i] = den[i] > .004 ? t[i] / den[i] : a[i]; return reader(t, gw, gh); }), re = reader(er, gw, gh); await breathe();
  const big0 = rf0 ? make(W, H) : null, I0 = big0 ? new ImageData(W, H) : null, D0 = I0 && I0.data, soften = v => v > 232 ? 232 + (v - 232) * .55 : v;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, p = i * 4, a = A[i]; D[p + 3] = a * 255; if (D0) D0[p + 3] = a * 255; if (!a) continue;
    const u = (x + .5) / W, v = (y + .5) / H, room = (.9 + .1 * smooth(.45, 1, depth(u, v))) * (1.025 - .05 * (u * .45 + v * .55)), ironed = Math.exp(rf(u, v) - (rt ? rt(u, v) : 0)) * room, kept = D0 ? Math.exp(rf0(u, v)) * room : 0, t = Math.max((1 - smooth(.62, .95, re(u, v))) * .85, 1 - floorish(u, v));
    for (let c = 0; c < 3; c++) { let q = D[p + c]; if (t > .01) q += (edge[c](u, v) * 255 - q) * t; q *= gain[c]; if (D0) D0[p + c] = soften(q * kept); D[p + c] = soften((q + 8) * ironed * (hueFix && c !== 1 ? Math.exp(hueFix[c ? 1 : 0](u, v)) : 1) - 8); }
  }
  /* a light sharpen, the way a camera would, but not where it would bring back what was just ironed out */
  const calm = act && reader(act, gw, gh); for (const px of D0 ? [D, D0] : [D]) { const y1 = new Float32Array(W * H); for (let i = 0; i < y1.length; i++) y1[i] = .3 * px[i * 4] + .59 * px[i * 4 + 1] + .11 * px[i * 4 + 2]; const bl = box(y1, W, H, 1); for (let i = 0; i < y1.length; i++) if (A[i] > .97) { const q = clamp((y1[i] - bl[i]) * (calm && px === D ? .55 - .95 * level * plain * (1 - speck) * calm((i % W + .5) / W, ((i / W | 0) + .5) / H) : .55), -14, 14); px[i * 4] += q; px[i * 4 + 1] += q; px[i * 4 + 2] += q; } }
  g.putImageData(I, 0, 0); if (big0) big0.getContext('2d').putImageData(I0, 0, 0); await breathe();

  /* straighten, square up and lay on a soft shadow. The untouched photo goes through the same moves,
     so before and after line up exactly when they are compared. */
  const deg = opt.straighten === false ? 0 : Cutout.tilt(O, w, h), t = -deg * Math.PI / 180, bw = M.box[2] * W, bh = M.box[3] * H, mx = (M.box[0] + M.box[2] / 2) * W, my = (M.box[1] + M.box[3] / 2) * H, fw = Math.abs(bw * Math.cos(t)) + Math.abs(bh * Math.sin(t)) + 20, fh = Math.abs(bh * Math.cos(t)) + Math.abs(bw * Math.sin(t)) + 20, pd = 44;
  const wall = Cutout.hex([0, 1, 2].map(c => { let s = 0, t = 0; for (let i = 0; i < w * h; i += 7) if (!O[i]) { s += d[i * 4 + c]; t++; } return t ? s / t : 200; }));
  const turn = (im, x, y, iw, ih, edge = 0) => { const c = make(fw + edge * 2, fh + edge * 2), f = c.getContext('2d'); if (edge) { f.fillStyle = wall; f.fillRect(0, 0, c.width, c.height); } f.imageSmoothingQuality = 'high'; f.translate(c.width / 2, c.height / 2); f.rotate(t); f.drawImage(im, x - mx, y - my, iw, ih); return c; };
  let up = turn(big, 0, 0, W, H), up0 = big0 && turn(big0, 0, 0, W, H), was = turn(src, -x0 * k, -y0 * k, sw * k, sh * k, pd);
  const q = opt.square !== false && M.touch < .05 ? squaring(up) : null; if (q) { up = q(up); up0 = up0 && q(up0); was = q(was, pd); }
  const lay = c => { const fin = make(c.width + pd * 2, c.height + pd * 2), F = fin.getContext('2d'); F.shadowColor = 'rgba(10,12,8,.2)'; F.shadowBlur = 34; F.shadowOffsetY = 16; F.shadowOffsetX = 5; F.drawImage(c, pd, pd); F.shadowColor = 'rgba(10,12,8,.3)'; F.shadowBlur = 7; F.shadowOffsetY = 4; F.shadowOffsetX = 1.5; F.drawImage(c, pd, pd); return fin; };
  const fin = lay(up), r = around(fin), crop = (c, z = 1) => { const o = make(r.w * z, r.h * z), f = o.getContext('2d'); f.imageSmoothingQuality = 'high'; f.drawImage(c, r.x, r.y, r.w, r.h, 0, 0, o.width, o.height); return o; };
  return { canvas: crop(fin), rough: up0 && crop(lay(up0)), before: crop(was, Math.min(1, 720 / Math.max(r.w, r.h))), original: shown, color: want ? opt.color : Cutout.hex(raw.map((v, i) => v * gain[i])), ok: true, check, deg, studio: true, ironed: !!crease, kind };
}
/* the part of a picture that has anything in it, with a small margin */
function around(c) { const w = c.width, h = c.height, d = ctx(c).getImageData(0, 0, w, h).data; let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } if (x1 <= x0) return { x: 0, y: 0, w, h }; const p = 12; x0 = Math.max(0, x0 - p); y0 = Math.max(0, y0 - p); return { x: x0, y: y0, w: Math.min(w, x1 + p) - x0, h: Math.min(h, y1 + p) - y0 }; }
/* Nudges the left and right outlines toward each other, so a shirt laid down a little crooked looks laid flat.
   Skipped when the two sides are too different to be the same shape. */
function squaring(c) {
  const w = c.width, h = c.height, s = 4, d = ctx(c).getImageData(0, 0, w, h).data, R = []; let ax = 0, an = 0; for (let y = 0; y < h; y += s) { let l = -1, r = -1; for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 128) { if (l < 0) l = x; r = x; } R.push(l < 0 ? null : [l, r]); if (l >= 0) { ax += (l + r) / 2 * (r - l); an += r - l; } } if (!an) return null; const mid = ax / an; let off = 0, on = 0; for (const e of R) if (e) { off += Math.abs((mid - e[0]) - (e[1] - mid)); on += e[1] - e[0]; } if (off / on > .17 || off / on < .012) return null;
  const K = R.map(e => { if (!e) return null; const l = Math.max(4, mid - e[0]), r = Math.max(4, e[1] - mid), t = (l + r) / 2; return [clamp(1 + (t / l - 1) * .8, .92, 1.08), clamp(1 + (t / r - 1) * .8, .92, 1.08)]; }), last = K.findIndex(Boolean); let hold = K[last]; for (let i = 0; i < K.length; i++) K[i] ? hold = K[i] : K[i] = hold; const rad = Math.max(3, Math.round(h * .13 / s)), soft = K.map((_, i) => { let a = 0, b = 0, n = 0; for (let j = -rad; j <= rad; j++) { const q = K[clamp(i + j, 0, K.length - 1)], g = rad + 1 - Math.abs(j); a += q[0] * g; b += q[1] * g; n += g; } return [a / n, b / n]; });
  const ex = Math.ceil(w * .07);
  /* p: how much wider the layer is than the garment on every side */
  return (im, p = 0) => { const W = w + ex * 2 + p * 2, o = make(W, im.height), g = o.getContext('2d'), m = mid + p, M = m + ex; g.imageSmoothingQuality = 'high'; for (let y = 0; y < im.height; y++) { const f = clamp(y - p, 0, h - 1) / s, i = Math.min(soft.length - 1, f | 0), j = Math.min(soft.length - 1, i + 1), t = f - i, l = soft[i][0] * (1 - t) + soft[j][0] * t, r = soft[i][1] * (1 - t) + soft[j][1] * t; g.drawImage(im, 0, y, m, 1, M - m * l, y, m * l, 1); g.drawImage(im, m, y, im.width - m, 1, M, y, (im.width - m) * r, 1); } return o; };
}
root.Studio = { ask: call, render, locate, kindOf, warm, ironFor, get on() { return !dead; }, get ready() { return ready || dead; } };
})(self);
