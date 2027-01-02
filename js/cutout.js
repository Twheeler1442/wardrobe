/* Cleans up a clothing photo in the browser: finds the garment, removes the background,
   straightens it, evens out the light and lays it on a soft shadow. No model download,
   nothing uploaded. Also checks a photo and says what is wrong with it.

   The mask comes from colour clusters for garment and background plus edge-aware smoothing
   between neighbours, repeated a few times (a small cousin of GrabCut). */
(function (root) {
'use strict';
const W = 224, make = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }, ctx = c => c.getContext('2d', { willReadFrequently: true });
function lab(d, n) { const o = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const r = Math.sqrt(d[i * 4] / 255), g = Math.sqrt(d[i * 4 + 1] / 255), b = Math.sqrt(d[i * 4 + 2] / 255), y = .3 * r + .59 * g + .11 * b; o[i * 3] = y * .75; o[i * 3 + 1] = (r - y) * 2.1; o[i * 3 + 2] = (b - y) * 1.7; } return o; }
function kmeans(px, idx, k) {
  const c = []; if (!idx.length) return c; for (let i = 0; i < k; i++) { const p = idx[Math.floor((i + .5) * idx.length / k)] * 3; c.push([px[p], px[p + 1], px[p + 2], 1, .01]); }
  for (let it = 0; it < 7; it++) { const s = c.map(() => [0, 0, 0, 0, 0]); for (let q = 0; q < idx.length; q += 2) { const p = idx[q] * 3; let b = 0, bd = 9; for (let j = 0; j < c.length; j++) { const e = (px[p] - c[j][0]) ** 2 + (px[p + 1] - c[j][1]) ** 2 + (px[p + 2] - c[j][2]) ** 2; if (e < bd) { bd = e; b = j; } } const t = s[b]; t[0] += px[p]; t[1] += px[p + 1]; t[2] += px[p + 2]; t[3]++; t[4] += bd; }
    s.forEach((t, j) => { if (t[3]) c[j] = [t[0] / t[3], t[1] / t[3], t[2] / t[3], t[3], Math.max(.0006, t[4] / t[3])]; }); }
  const n = c.reduce((a, b) => a + b[3], 0); return c.map(a => [a[0], a[1], a[2], Math.log(a[3] / n + 1e-3) - 1.5 * Math.log(a[4]), a[4]]);
}
const cost = (px, p, c) => { let m = -1e9; for (const a of c) { const e = a[3] - ((px[p] - a[0]) ** 2 + (px[p + 1] - a[1]) ** 2 + (px[p + 2] - a[2]) ** 2) * 1.5 / a[4]; if (e > m) m = e; } return m; };

/* bias above 0 keeps more of the picture, below 0 removes more */
function mask(img, w, h, bias = 0, holes = false, crowd = false, seen0 = null) {
  const n = w * h, px = lab(img, n), P = new Float32Array(n), prior = new Float32Array(n), ring = Math.max(3, Math.round(Math.min(w, h) * .04)), bg = [], fg = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, dx = (x / w - .5) * 2, dy = (y / h - .5) * 2, r = Math.hypot(dx, dy * .95), edge = x < ring || y < ring || x >= w - ring || y >= h - ring; if (seen0) { const p = Math.min(.995, Math.max(.005, seen0[i])); prior[i] = Math.log(p / (1 - p)) * .95 + bias; if (p < .12) bg.push(i); else if (p > .85) fg.push(i); continue; } prior[i] = (edge ? -3.2 : Math.max(-1.2, (.86 - r) * 1.5)) + bias; if (edge) bg.push(i); else if (r < .42) fg.push(i); }
  if (seen0 && (bg.length < 40 || fg.length < 40)) seen0 = null; const trust = seen0 ? .36 : .5;
  let B = bg, F = fg;
  /* The model can be wrong in both directions: floor showing between a sleeve and the body passes for
     cloth, and a sleeve it lost track of passes for floor. Left alone, that sleeve's colour becomes one of
     the floor's colours and every round after that makes it worse. So a "floor" spot that is several times
     closer to the cloth than to anything seen around the edge of the photo is not used to learn the floor. */
  let stray = null, swallowed = null;
  if (seen0) {
    const gap = (L, i) => { let m = 9; for (const a of L) { const e = (px[i * 3] - a[0]) ** 2 * .6 + (px[i * 3 + 1] - a[1]) ** 2 * 1.5 + (px[i * 3 + 2] - a[2]) ** 2 * 1.5; if (e < m) m = e; } return m; };
    const core = fg.filter(i => seen0[i] > .97), rim = bg.filter(i => { const x = i % w, y = (i / w) | 0; return x < ring * 2 || y < ring * 2 || x >= w - ring * 2 || y >= h - ring * 2; });
    if (core.length > 60 && rim.length > 60) {
      const cloth = kmeans(px, core, 5), C = kmeans(px, rim, 6), held = C.map(() => 0); for (const i of rim) { let m = 9, k = 0; C.forEach((a, q) => { const e = gap([a], i); if (e < m) { m = e; k = q; } }); held[k]++; }
      const floor = C.filter((a, q) => held[q] > rim.length * .08), part = cloth.map(() => 0); for (const i of core) { let m = 9, k = 0; cloth.forEach((a, q) => { const e = gap([a], i); if (e < m) { m = e; k = q; } }); part[k]++; }
      const main = cloth.filter((a, q) => part[q] > core.length * .07); if (floor.length && main.length) { swallowed = new Uint8Array(n); /* floor in a garment's shadow is darker but keeps its hue */ const dim = (L, i) => { let m = 9; for (const a of L) { const l = px[i * 3] - a[0], e = l * l * (l < 0 ? .12 : .6) + (px[i * 3 + 1] - a[1]) ** 2 * 1.5 + (px[i * 3 + 2] - a[2]) ** 2 * 1.5; if (e < m) m = e; } return m; }; for (let i = 0; i < n; i++) { const f = dim(floor, i); const c = dim(main, i); if (f < .04 && f * 2.5 < c) swallowed[i] = f < .03 && f * 5 < c ? 2 : 1; } }
      if (floor.length) { stray = new Uint8Array(n); for (let i = 0; i < n; i++) { const c = gap(cloth, i); if (c < .03 && c * 5 < gap(floor, i)) stray[i] = 1; } const clean = bg.filter(i => !stray[i]); if (clean.length > bg.length * .7 && clean.length > 40) B = clean; else stray = null; }
    }
    const far = kmeans(px, B, 6), own = fg.filter(i => !far.some(a => gap([a], i) < Math.max(.0016, a[4] * 1.2))); if (own.length > fg.length * .72 && own.length > 40) F = own;
  }
  const nb = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1]; let beta = 0, m = 0; for (let i = w; i < n - 1; i += 3) { for (let k = 0; k < 3; k++) beta += (px[i * 3 + k] - px[(i - w) * 3 + k]) ** 2; m++; } beta = 1 / (2 * beta / m + 1e-5);
  const wt = new Float32Array(n * 8); for (let i = 0; i < n; i++) { const x = i % w; for (let k = 0; k < 8; k++) { const j = i + nb[k]; if (j < 0 || j >= n || Math.abs(j % w - x) > 1) continue; const p = i * 3, q = j * 3; wt[i * 8 + k] = Math.exp(-beta * .5 * ((px[p] - px[q]) ** 2 + (px[p + 1] - px[q + 1]) ** 2 + (px[p + 2] - px[q + 2]) ** 2)) * (k > 3 ? .7 : 1); } }
  let cf, cb; for (let round = 0; round < 5; round++) {
    cb = kmeans(px, B, 6); cf = kmeans(px, F, 5); const U = new Float32Array(n); for (let i = 0; i < n; i++) { U[i] = Math.max(-6, Math.min(6, (cost(px, i * 3, cf) - cost(px, i * 3, cb)) * trust)) + prior[i]; P[i] = 1 / (1 + Math.exp(-U[i])); }
    for (let it = 0; it < 16; it++) for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < 8; k++) { const v = wt[i * 8 + k]; if (v) s += v * (2 * P[i + nb[k]] - 1); } P[i] = 1 / (1 + Math.exp(-(U[i] + s * 1.35))); }
    B = []; F = []; for (let i = 0; i < n; i++) if (P[i] > .5) F.push(i); else if (!stray || !stray[i]) B.push(i); if (F.length < 40 || B.length < 40) break;
  }
  // smooth the outline (majority vote), keep the biggest piece plus anything close to its size, fill holes that do not reach the frame
  let bin = new Uint8Array(n); for (let i = 0; i < n; i++) bin[i] = P[i] > .5 ? 1 : 0;
  for (let it = 0; it < 2; it++) { const q = bin.slice(); for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { let s = 0; for (let v = -2; v < 3; v++) for (let u = -2; u < 3; u++) s += bin[(y + v) * w + x + u]; q[y * w + x] = s > 12 ? 1 : 0; } bin = q; }
  // cut thin bridges, so a neighbour on the rail or a strip of shadow does not hang on
  const full = bin; if (!holes) { const R = 3, sum = new Int32Array((w + 1) * (h + 1)); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sum[(y + 1) * (w + 1) + x + 1] = bin[y * w + x] + sum[y * (w + 1) + x + 1] + sum[(y + 1) * (w + 1) + x] - sum[y * (w + 1) + x]; const q = new Uint8Array(n); for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) q[y * w + x] = sum[(y + R + 1) * (w + 1) + x + R + 1] - sum[(y - R) * (w + 1) + x + R + 1] - sum[(y + R + 1) * (w + 1) + x - R] + sum[(y - R) * (w + 1) + x - R] >= (2 * R + 1) ** 2 - 1 ? 1 : 0; bin = q; }
  const lbl = new Int32Array(n), size = [0]; let id = 0; for (let i = 0; i < n; i++) if (!lbl[i] && bin[i]) { const st = [i]; lbl[i] = ++id; let c = 0; while (st.length) { const a = st.pop(); c++; for (let k = 0; k < 4; k++) { const j = a + nb[k]; if (j < 0 || j >= n || Math.abs(j % w - a % w) > 1 || lbl[j] || !bin[j]) continue; lbl[j] = id; st.push(j); } } size.push(c); }
  const top = Math.max(...size), out = new Uint8Array(n); for (let i = 0; i < n; i++) if (lbl[i] && size[lbl[i]] > top * (crowd ? .7 : .3)) out[i] = 1;
  if (!holes) for (let it = 0; it < 4; it++) { const q = out.slice(); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!out[i] && full[i] && (out[i - 1] || out[i + 1] || out[i - w] || out[i + w])) q[i] = 1; } out.set(q); }
  if (seen0 && cf.length && cb.length) reclaim(out, px, cf, cb, w, h); if (swallowed) release(out, swallowed, w, h);
  const seen = new Uint8Array(n), st = []; for (let i = 0; i < n; i++) { const x = i % w, y = (i / w) | 0; if ((x === 0 || y === 0 || x === w - 1 || y === h - 1) && !out[i]) { seen[i] = 1; st.push(i); } } while (st.length) { const i = st.pop(); for (let k = 0; k < 4; k++) { const j = i + nb[k]; if (j < 0 || j >= n || Math.abs(j % w - i % w) > 1 || seen[j] || out[j]) continue; seen[j] = 1; st.push(j); } }
  let area = 0, side = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; for (let i = 0; i < n; i++) { if (!seen[i] && !holes) out[i] = 1; if (out[i]) { area++; const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  const e = ring + 2; for (let y = e; y < h - e; y++) side += out[y * w + e] + out[y * w + w - 1 - e]; for (let x = e; x < w - e; x++) side += out[e * w + x] + out[(h - 1 - e) * w + x];
  return { out, floorish: swallowed, area: area / n, touch: side / (2 * (w + h - 4 * e)), box: [x0 / w, y0 / h, (x1 - x0) / w, (y1 - y0) / h] };
}
/* The model sometimes stops short of a cuff or a hem. Walk outward from the outline over anything that is
   clearly the garment's colour and clearly not the background's, and keep what was found if it is solid. */
function reclaim(out, px, cf, cb, w, h) {
  const n = w * h, like = new Uint8Array(n), add = new Uint8Array(n), st = []; let area = 0;
  for (let i = 0; i < n; i++) { if (out[i]) { area++; st.push(i); } else if (cost(px, i * 3, cf) - cost(px, i * 3, cb) > 3.2) like[i] = 1; }
  /* ignore stray dots: a spot counts when most of its surroundings agree */
  const solid = new Uint8Array(n); for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { let s = 0; for (let v = -2; v < 3; v++) for (let u = -2; u < 3; u++) { const j = (y + v) * w + x + u; s += like[j] | out[j]; } if (s > 15) solid[y * w + x] = 1; }
  let found = 0; while (st.length) { const i = st.pop(), x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !out[j] && !add[j] && solid[j]) { add[j] = 1; found++; st.push(j); } }
  if (found > area * .004 && found < area * .35) for (let i = 0; i < n; i++) if (add[i]) out[i] = 1;
}
/* Is this patch of floor colour the space beside a sleeve, or a part of the garment? The space is tall, narrow and off to
   one side. A zip is thinner and in the middle, and a print is not tall. */
function isGap(L, w, [x0, y0, x1, y1]) { let t = 1e9, b = 0, sx = 0; for (const i of L) { const y = (i / w) | 0; sx += i % w; if (y < t) t = y; if (y > b) b = y; } const tall = b - t + 1, wide = L.length / tall, side = Math.abs((sx / L.length - x0) / Math.max(1, x1 - x0) - .5); return tall > (y1 - y0) * .1 && tall > wide * 2.5 && wide > w * .009 && side > .17; }
/* The other way round: a wedge of floor between a sleeve and a hem that the model took for cloth. Walk inward from
   the outline over what is plainly the floor's colour. A white logo on a white bed is safe, as it does not touch the edge. */
function release(out, floor, w, h) {
  const n = w * h, gone = new Uint8Array(n), st = []; let area = 0, lost = 0; for (let i = 0; i < n; i++) if (out[i]) area++; else st.push(i);
  while (st.length) { const i = st.pop(), x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && out[j] && floor[j] > 1 && !gone[j]) { gone[j] = 1; lost++; st.push(j); } }
  if (lost && lost < area * .08) for (let i = 0; i < n; i++) if (gone[i]) out[i] = 0;
  /* a gap closed off by a cuff resting on the hem touches nothing outside */
  let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let i = 0; i < n; i++) if (out[i]) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const seen = new Uint8Array(n); for (let s = 0; s < n; s++) if (out[s] && floor[s] && !seen[s]) {
    const L = [s]; seen[s] = 1; for (let q = 0; q < L.length; q++) { const i = L[q], x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && out[j] && floor[j] && !seen[j]) { seen[j] = 1; L.push(j); } }
    if (isGap(L, w, [x0, y0, x1, y1])) for (const i of L) out[i] = 0;
  }
}
/* most common garment colour, ignoring edges, highlights and deep shadow */
function mainColor(d, m, w, h) { const bins = new Map(); for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x; if (!m[i] || !m[i - 2] || !m[i + 2] || !m[i - 2 * w] || !m[i + 2 * w]) continue; const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], k = (r >> 5) << 6 | (g >> 5) << 3 | b >> 5, t = bins.get(k) || [0, 0, 0, 0]; t[0] += r; t[1] += g; t[2] += b; t[3]++; bins.set(k, t); }
  const top = [...bins.values()].sort((a, b) => b[3] - a[3]).slice(0, 4); if (!top.length) return [136, 136, 136]; const s = top.reduce((a, t) => a.map((v, i) => v + t[i]), [0, 0, 0, 0]); return s.slice(0, 3).map(v => v / s[3]); }
const hex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join(''), rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

/* tilt in degrees that makes the outline most symmetrical, so clothes come out upright */
function tilt(out, w, h) { let sx = 0, sy = 0, n = 0; for (let i = 0; i < out.length; i += 3) if (out[i]) { sx += i % w; sy += (i / w) | 0; n++; } if (n < 60) return 0; const cx = sx / n, cy = sy / n, at = (x, y) => { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < w && y < h && out[y * w + x]; }; let best = 0, bs = -1, flat = 0; for (let d = -10; d <= 10; d += 1) { const c = Math.cos(d * Math.PI / 180), s = Math.sin(d * Math.PI / 180); let hit = 0, all = 0; for (let v = -h / 2; v < h / 2; v += 4) for (let u = 2; u < w / 2; u += 4) { const a = at(cx + u * c - v * s, cy + u * s + v * c), b = at(cx - u * c - v * s, cy - u * s + v * c); if (a || b) { all++; if (a && b) hit++; } } const q = hit / (all || 1) - Math.abs(d) * .0015; if (!d) flat = q; if (q > bs) { bs = q; best = d; } } return bs > .74 && bs - flat > .022 ? best : 0; }

/* With no box to go on, find the thing that does not look like the border of the photo. */
function autoBox(src) {
  const k = 110 / Math.max(src.width, src.height), c = make(src.width * k, src.height * k), g = ctx(c); g.drawImage(src, 0, 0, c.width, c.height); const w = c.width, h = c.height, n = w * h, px = lab(g.getImageData(0, 0, w, h).data, n), ring = [], r = Math.round(Math.min(w, h) * .12); for (let i = 0; i < n; i++) { const x = i % w, y = (i / w) | 0; if (x < r || y < r || x >= w - r || y >= h - r) ring.push(i); }
  const cb = kmeans(px, ring, 6), v = new Float32Array(n); for (let i = 0; i < n; i++) { let b = 9; for (const a of cb) { const e = Math.sqrt(((px[i * 3] - a[0]) ** 2 * .5 + (px[i * 3 + 1] - a[1]) ** 2 * 1.6 + (px[i * 3 + 2] - a[2]) ** 2 * 1.6)); if (e < b) b = e; } v[i] = b; }
  const s = Float32Array.from(ring, i => v[i]).sort(), th = Math.max(.045, s[Math.floor(s.length * .97)] * 1.25), on = new Uint8Array(n); for (let i = 0; i < n; i++) on[i] = v[i] > th ? 1 : 0;
  const seen = new Uint8Array(n); let best = null; for (let i = 0; i < n; i++) if (on[i] && !seen[i]) { const st = [i]; seen[i] = 1; let c = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; while (st.length) { const a = st.pop(), x = a % w, y = (a / w) | 0; c++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; for (let dy = -2; dy < 3; dy++) for (let dx = -2; dx < 3; dx++) { const X = x + dx, Y = y + dy, j = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && on[j] && !seen[j]) { seen[j] = 1; st.push(j); } } } if (!best || c > best.c) best = { c, x0, x1, y0, y1 }; }
  if (!best || best.c < n * .004) return null; const b = { x: best.x0 / w, y: best.y0 / h, w: (best.x1 - best.x0 + 1) / w, h: (best.y1 - best.y0 + 1) / h }; if (!(b.w * b.h < .62 && b.w > .06 && b.h > .06)) return null;
  // use it only if its outline sits on stronger edges than the plain attempt's
  return outline(src, b, .14) > outline(src, null, 0) * 1.05 ? b : null;
}
/* how clearly the colour changes across a mask's outline; the weak third is what gives a bad cut away */
function outline(src, b, pad) {
  const sw = src.width, sh = src.height, r = b || { x: 0, y: 0, w: 1, h: 1 }, x0 = Math.max(0, (r.x - r.w * pad) * sw), y0 = Math.max(0, (r.y - r.h * pad) * sh), cw = Math.min(sw, (r.x + r.w * (1 + pad)) * sw) - x0, ch = Math.min(sh, (r.y + r.h * (1 + pad)) * sh) - y0, k = W / Math.max(cw, ch), f = make(cw * k, ch * k), g = ctx(f); g.imageSmoothingQuality = 'high'; g.drawImage(src, x0, y0, cw, ch, 0, 0, f.width, f.height);
  const w = f.width, h = f.height, d = g.getImageData(0, 0, w, h).data, px = lab(d, w * h), { out } = mask(d, w, h), L = []; for (let y = 5; y < h - 5; y += 1) for (let x = 5; x < w - 5; x += 1) { const i = y * w + x; if (!out[i] || (out[i - 1] && out[i + 1] && out[i - w] && out[i + w])) continue; let nx = 0, ny = 0; for (let v = -2; v < 3; v++) for (let u = -2; u < 3; u++) if (out[i + v * w + u]) { nx += u; ny += v; } const n = Math.hypot(nx, ny); if (!n) continue; nx /= n; ny /= n; const p = (Math.round(y + ny * 4) * w + Math.round(x + nx * 4)) * 3, q = (Math.round(y - ny * 4) * w + Math.round(x - nx * 4)) * 3; L.push(Math.hypot((px[p] - px[q]) * .8, (px[p + 1] - px[q + 1]) * 1.3, (px[p + 2] - px[q + 2]) * 1.3)); } if (L.length < 40) return 0; L.sort((m, n) => m - n); return L[Math.floor(L.length * .3)];
}

/* What is wrong with this photo, in the order worth fixing. */
function inspect(src, m) {
  const k = 240 / Math.max(src.width, src.height), c = make(src.width * k, src.height * k), g = ctx(c); g.drawImage(src, 0, 0, c.width, c.height); const d = g.getImageData(0, 0, c.width, c.height).data, w = c.width, h = c.height, y = new Float32Array(w * h); let sum = 0; for (let i = 0; i < y.length; i++) sum += y[i] = .3 * d[i * 4] + .59 * d[i * 4 + 1] + .11 * d[i * 4 + 2];
  let e = [], mean = sum / y.length; for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const p = j * w + i; e.push(Math.abs(4 * y[p] - y[p - 1] - y[p + 1] - y[p - w] - y[p + w])); } e.sort((a, b) => a - b); const sharp = e[Math.floor(e.length * .985)] / Math.sqrt(Math.max(12, mean)); const f = [];
  if (mean < 48) f.push('dark'); if (sharp < 2.3 && mean >= 30) f.push('blur'); if (m) { if (m.touch > .16) f.push('crop'); if (m.share < .07) f.push('far'); if (!m.ok) f.push('busy'); } return { flags: f, sharp, mean };
}

/* src: canvas or bitmap. box: {x,y,w,h} as 0..1 fractions of the photo.
   Returns the cleaned picture, the original crop, the colour and the checks. */
function cut(src, box, opt = {}) {
  const max = opt.max || 760, sw = src.width, sh = src.height, given = !!box; if (!box && !opt.whole) box = autoBox(src); const b = box || { x: 0, y: 0, w: 1, h: 1 }, pad = box ? given ? .09 : .14 : 0; let x0 = Math.max(0, (b.x - b.w * pad) * sw), y0 = Math.max(0, (b.y - b.h * pad) * sh), x1 = Math.min(sw, (b.x + b.w * (1 + pad)) * sw), y1 = Math.min(sh, (b.y + b.h * (1 + pad)) * sh); if (!(x1 - x0 > 8 && y1 - y0 > 8)) { x0 = y0 = 0; x1 = sw; y1 = sh; }
  const cw = x1 - x0, ch = y1 - y0, k = Math.min(1, max / Math.max(cw, ch)), big = make(cw * k, ch * k), g = ctx(big); g.drawImage(src, x0, y0, cw, ch, 0, 0, big.width, big.height); const original = make(big.width, big.height); original.getContext('2d').drawImage(big, 0, 0); let shown = original; if (!given && box) { const z = Math.min(1, max / Math.max(sw, sh)); shown = make(sw * z, sh * z); shown.getContext('2d').drawImage(src, 0, 0, shown.width, shown.height); }
  const q = W / Math.max(big.width, big.height), sm = make(big.width * q, big.height * q), gs = ctx(sm); gs.imageSmoothingQuality = 'high'; gs.drawImage(big, 0, 0, sm.width, sm.height); const d = gs.getImageData(0, 0, sm.width, sm.height), M = mask(d.data, sm.width, sm.height, (opt.bias || 0) - (opt.several ? .55 : 0), opt.holes, opt.several), raw = mainColor(d.data, M.out, sm.width, sm.height); M.share = given && opt.several ? 1 : M.area * cw * ch / (sw * sh); if (given || box) M.touch *= x0 < 4 || y0 < 4 || x1 > sw - 4 || y1 > sh - 4 ? 1 : .2; M.ok = M.area > .035 && M.area < .9 && M.touch < .5;
  const check = inspect(given ? original : src, M), color = hex(raw); if (!M.ok) return { canvas: original, original: shown, color, ok: false, check };
  const mk = gs.createImageData(sm.width, sm.height); for (let i = 0; i < M.out.length; i++) mk.data[i * 4 + 3] = M.out[i] * 255; gs.putImageData(mk, 0, 0); const soft = make(big.width, big.height), f = ctx(soft); f.imageSmoothingQuality = 'high'; f.drawImage(sm, 0, 0, big.width, big.height); const a = f.getImageData(0, 0, big.width, big.height).data, I = g.getImageData(0, 0, big.width, big.height), D = I.data;
  // light: pull the fabric toward its true colour if known, otherwise lift a dim photo and remove the room's tint a little
  const lum = c => .3 * c[0] + .59 * c[1] + .11 * c[2], want = opt.color ? rgb(opt.color) : null, L = lum(raw); let gain; if (want) gain = raw.map((v, i) => Math.max(.7, Math.min(1.9, (want[i] + 8) / (v + 8)))); else { let bg = [0, 0, 0], n = 0; for (let i = 0; i < M.out.length; i += 5) if (!M.out[i]) { for (let c = 0; c < 3; c++) bg[c] += d.data[i * 4 + c]; n++; } bg = bg.map(v => v / Math.max(1, n)); const bl = lum(bg), up = Math.max(1, Math.min(1.7, 188 / Math.max(60, bl))); gain = bg.map(v => up * (1 + (Math.max(.8, Math.min(1.25, bl / Math.max(20, v))) - 1) * .55)); }
  const peak = Math.max(...raw.map((v, i) => v * gain[i])); if (!want && peak > 238) gain = gain.map(v => v * 238 / peak);
  // and even out how brightness falls off across the photo
  const col = [], row = []; { const gx = [0, 0], gy = [0, 0], nx = [0, 0], ny = [0, 0]; for (let i = 0; i < M.out.length; i += 2) if (M.out[i]) { const x = i % sm.width / sm.width, y = ((i / sm.width) | 0) / sm.height, v = .3 * d.data[i * 4] + .59 * d.data[i * 4 + 1] + .11 * d.data[i * 4 + 2]; gx[x > .5 | 0] += v; nx[x > .5 | 0]++; gy[y > .5 | 0] += v; ny[y > .5 | 0]++; } const s = (p, n) => { const a = p[0] / (n[0] || 1), b = p[1] / (n[1] || 1); return Math.max(-.3, Math.min(.3, (b - a) / (a + b + 1) * 1.1)); }, sx = s(gx, nx), sy = s(gy, ny) * .7; for (let x = 0; x < big.width; x++) col.push(1 - sx * (x / big.width - .5) * 2); for (let y = 0; y < big.height; y++) row.push(1 - sy * (y / big.height - .5) * 2); }
  const tgt = L * lum(gain) ; for (let i = 0; i < D.length; i += 4) { const p = i / 4, x = p % big.width, y = (p / big.width) | 0; let v = (a[i + 3] / 255 - .46) / .26; v = v < 0 ? 0 : v > 1 ? 1 : v; D[i + 3] = v * v * (3 - 2 * v) * 255; if (!v) continue; const s = col[x] * row[y]; for (let c = 0; c < 3; c++) { let t = D[i + c] * gain[c] * s; const ref = Math.min(250, tgt * raw[c] / Math.max(1, L)); t = t < ref ? ref - (ref - t) * .8 : t; D[i + c] = t > 235 ? 235 + (t - 235) * .5 : t; } } g.putImageData(I, 0, 0);
  // straighten, crop, lay on a soft shadow
  const deg = opt.straighten === false ? 0 : tilt(M.out, sm.width, sm.height), t = -deg * Math.PI / 180, bw = (M.box[2] + .02) * big.width, bh = (M.box[3] + .02) * big.height, cx = (M.box[0] + M.box[2] / 2) * big.width, cy = (M.box[1] + M.box[3] / 2) * big.height, fw = Math.abs(bw * Math.cos(t)) + Math.abs(bh * Math.sin(t)), fh = Math.abs(bh * Math.cos(t)) + Math.abs(bw * Math.sin(t)), fin = make(fw + 30, fh + 34), F = fin.getContext('2d'); F.imageSmoothingQuality = 'high'; F.shadowColor = 'rgba(0,0,0,.32)'; F.shadowBlur = 13; F.shadowOffsetX = 3; F.shadowOffsetY = 7; F.translate(fin.width / 2, fin.height / 2 - 3); F.rotate(t); F.drawImage(big, -cx, -cy);
  return { canvas: trim(fin), original: shown, color: want ? opt.color : hex(raw.map((v, i) => v * gain[i])), ok: true, check, deg };
}
function trim(c) { const g = ctx(c), d = g.getImageData(0, 0, c.width, c.height).data; let x0 = c.width, x1 = 0, y0 = c.height, y1 = 0; for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) if (d[(y * c.width + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } if (x1 <= x0) return c; const p = 12, o = make(Math.min(c.width, x1 + p) - Math.max(0, x0 - p), Math.min(c.height, y1 + p) - Math.max(0, y0 - p)); o.getContext('2d').drawImage(c, -Math.max(0, x0 - p), -Math.max(0, y0 - p)); return o; }
root.Cutout = { cut, mask, isGap, inspect, mainColor, tilt, trim, hex, rgb };
})(typeof self !== 'undefined' ? self : globalThis);
