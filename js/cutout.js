/* Cuts a garment out of a photo in the browser. No model download, nothing uploaded.
   Colour clusters for background and garment, then edge-aware smoothing between neighbours,
   repeated a few times (a small cousin of GrabCut). Works best on a plain bed, floor or door. */
(function (root) {
'use strict';
const W = 200;
function lab(d, n) { const o = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const r = d[i * 4] / 255, g = d[i * 4 + 1] / 255, b = d[i * 4 + 2] / 255, y = .3 * r + .59 * g + .11 * b; o[i * 3] = y * .8; o[i * 3 + 1] = (r - y) * 1.5; o[i * 3 + 2] = (b - y) * 1.3; } return o; }
function kmeans(px, idx, k) {
  const c = []; if (!idx.length) return c; for (let i = 0; i < k; i++) { const p = idx[Math.floor((i + .5) * idx.length / k)] * 3; c.push([px[p], px[p + 1], px[p + 2], 1, .01]); }
  for (let it = 0; it < 7; it++) { const s = c.map(() => [0, 0, 0, 0, 0]); for (let q = 0; q < idx.length; q += 2) { const p = idx[q] * 3; let b = 0, bd = 9; for (let j = 0; j < c.length; j++) { const e = (px[p] - c[j][0]) ** 2 + (px[p + 1] - c[j][1]) ** 2 + (px[p + 2] - c[j][2]) ** 2; if (e < bd) { bd = e; b = j; } } const t = s[b]; t[0] += px[p]; t[1] += px[p + 1]; t[2] += px[p + 2]; t[3]++; t[4] += bd; }
    s.forEach((t, j) => { if (t[3]) c[j] = [t[0] / t[3], t[1] / t[3], t[2] / t[3], t[3], Math.max(.0006, t[4] / t[3])]; }); }
  const n = c.reduce((a, b) => a + b[3], 0); return c.map(a => [a[0], a[1], a[2], Math.log(a[3] / n + 1e-3) - 1.5 * Math.log(a[4]), a[4]]);
}
const cost = (px, p, c) => { let m = -1e9; for (const a of c) { const e = a[3] - ((px[p] - a[0]) ** 2 + (px[p + 1] - a[1]) ** 2 + (px[p + 2] - a[2]) ** 2) * 1.5 / a[4]; if (e > m) m = e; } return m; };

function mask(img, w, h) {
  const n = w * h, px = lab(img, n), P = new Float32Array(n), prior = new Float32Array(n), ring = Math.max(3, Math.round(Math.min(w, h) * .045)), bg = [], fg = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, dx = (x / w - .5) * 2, dy = (y / h - .5) * 2, r = Math.hypot(dx, dy * .95), edge = x < ring || y < ring || x >= w - ring || y >= h - ring; prior[i] = edge ? -4 : (.82 - r) * 1.6; if (edge) bg.push(i); else if (r < .45) fg.push(i); }
  let B = bg, F = fg; const nb = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1]; let beta = 0, m = 0; for (let i = w; i < n - 1; i += 3) { beta += (px[i * 3] - px[(i - w) * 3]) ** 2 + (px[i * 3 + 1] - px[(i - w) * 3 + 1]) ** 2; m++; } beta = 1 / (2 * beta / m + 1e-5);
  const wt = new Float32Array(n * 8); for (let i = 0; i < n; i++) { const x = i % w; for (let k = 0; k < 8; k++) { const j = i + nb[k]; if (j < 0 || j >= n || Math.abs(j % w - x) > 1) continue; const p = i * 3, q = j * 3; wt[i * 8 + k] = Math.exp(-beta * .5 * ((px[p] - px[q]) ** 2 + (px[p + 1] - px[q + 1]) ** 2 + (px[p + 2] - px[q + 2]) ** 2)) * (k > 3 ? .7 : 1); } }
  for (let round = 0; round < 5; round++) {
    const cb = kmeans(px, B, 5), cf = kmeans(px, F, 5), U = new Float32Array(n); for (let i = 0; i < n; i++) { U[i] = Math.max(-6, Math.min(6, (cost(px, i * 3, cf) - cost(px, i * 3, cb)) * .55)) + prior[i]; P[i] = 1 / (1 + Math.exp(-U[i])); }
    for (let it = 0; it < 14; it++) for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < 8; k++) { const v = wt[i * 8 + k]; if (v) s += v * (2 * P[i + nb[k]] - 1); } P[i] = 1 / (1 + Math.exp(-(U[i] + s * 1.25))); }
    B = []; F = []; for (let i = 0; i < n; i++) (P[i] > .5 ? F : B).push(i); if (F.length < 40 || B.length < 40) break;
  }
  // keep the largest piece, then fill holes that do not reach the frame
  const lbl = new Int32Array(n), flood = (s, on, id) => { const st = [s]; lbl[s] = id; let c = 0; while (st.length) { const i = st.pop(); c++; for (let k = 0; k < 4; k++) { const j = i + nb[k]; if (j < 0 || j >= n || Math.abs(j % w - i % w) > 1 || lbl[j] || (P[j] > .5) !== on) continue; lbl[j] = id; st.push(j); } } return c; };
  let id = 0, best = 0, bc = 0; for (let i = 0; i < n; i++) if (!lbl[i] && P[i] > .5) { const c = flood(i, true, ++id); if (c > bc) { bc = c; best = id; } }
  const out = new Uint8Array(n); for (let i = 0; i < n; i++) if (lbl[i] === best && best) out[i] = 1;
  const L2 = new Uint8Array(n), st = []; for (let i = 0; i < n; i++) { const x = i % w, y = (i / w) | 0; if ((x === 0 || y === 0 || x === w - 1 || y === h - 1) && !out[i]) { L2[i] = 1; st.push(i); } } while (st.length) { const i = st.pop(); for (let k = 0; k < 4; k++) { const j = i + nb[k]; if (j < 0 || j >= n || Math.abs(j % w - i % w) > 1 || L2[j] || out[j]) continue; L2[j] = 1; st.push(j); } }
  let area = 0; for (let i = 0; i < n; i++) { if (!L2[i]) out[i] = 1; area += out[i]; } return { out, area: area / n };
}
/* most common garment colour, ignoring edges and deep shadow */
function mainColor(d, m, w, h) { const bins = new Map(); for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x; if (!m[i] || !m[i - 2] || !m[i + 2] || !m[i - 2 * w] || !m[i + 2 * w]) continue; const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], k = (r >> 5) << 6 | (g >> 5) << 3 | b >> 5, t = bins.get(k) || [0, 0, 0, 0]; t[0] += r; t[1] += g; t[2] += b; t[3]++; bins.set(k, t); }
  const top = [...bins.values()].sort((a, b) => b[3] - a[3]).slice(0, 4); if (!top.length) return '#888888'; const s = top.reduce((a, t) => a.map((v, i) => v + t[i]), [0, 0, 0, 0]); return '#' + s.slice(0, 3).map(v => Math.round(v / s[3]).toString(16).padStart(2, '0')).join(''); }

/* source: canvas or bitmap. box: {x,y,w,h} as 0..1 fractions of the photo. */
function cut(src, box, max = 640) {
  const sw = src.width, sh = src.height, b = box || { x: 0, y: 0, w: 1, h: 1 }, pad = box ? .05 : 0; let x0 = Math.max(0, (b.x - b.w * pad) * sw), y0 = Math.max(0, (b.y - b.h * pad) * sh), x1 = Math.min(sw, (b.x + b.w * (1 + pad)) * sw), y1 = Math.min(sh, (b.y + b.h * (1 + pad)) * sh); if (!(x1 - x0 > 8 && y1 - y0 > 8)) { x0 = y0 = 0; x1 = sw; y1 = sh; }
  const cw = x1 - x0, ch = y1 - y0, k = Math.min(1, max / Math.max(cw, ch)), big = document.createElement('canvas'); big.width = Math.round(cw * k); big.height = Math.round(ch * k); const g = big.getContext('2d', { willReadFrequently: true }); g.drawImage(src, x0, y0, cw, ch, 0, 0, big.width, big.height);
  const q = W / Math.max(big.width, big.height), sm = document.createElement('canvas'); sm.width = Math.max(16, Math.round(big.width * q)); sm.height = Math.max(16, Math.round(big.height * q)); const gs = sm.getContext('2d', { willReadFrequently: true }); gs.imageSmoothingQuality = 'high'; gs.drawImage(big, 0, 0, sm.width, sm.height); const d = gs.getImageData(0, 0, sm.width, sm.height), { out, area } = mask(d.data, sm.width, sm.height), color = mainColor(d.data, out, sm.width, sm.height), ok = area > .1 && area < .93;
  const plain = document.createElement('canvas'); plain.width = big.width; plain.height = big.height; plain.getContext('2d').drawImage(big, 0, 0); if (!ok) return { canvas: plain, plain, color, ok };
  const mk = gs.createImageData(sm.width, sm.height); for (let i = 0; i < out.length; i++) mk.data[i * 4 + 3] = out[i] * 255; gs.putImageData(mk, 0, 0);
  const soft = document.createElement('canvas'); soft.width = big.width; soft.height = big.height; const f = soft.getContext('2d', { willReadFrequently: true }); f.imageSmoothingQuality = 'high'; f.drawImage(sm, 0, 0, big.width, big.height); const a = f.getImageData(0, 0, big.width, big.height), I = g.getImageData(0, 0, big.width, big.height); let mx = 1e9, my = 1e9, Mx = 0, My = 0;
  for (let i = 0; i < a.data.length; i += 4) { let v = (a.data[i + 3] / 255 - .42) / .3; v = v < 0 ? 0 : v > 1 ? 1 : v; v = v * v * (3 - 2 * v); I.data[i + 3] = v * 255; if (v > .3) { const p = i / 4, x = p % big.width, y = (p / big.width) | 0; if (x < mx) mx = x; if (x > Mx) Mx = x; if (y < my) my = y; if (y > My) My = y; } } g.putImageData(I, 0, 0);
  const fin = document.createElement('canvas'); fin.width = Mx - mx + 13; fin.height = My - my + 13; fin.getContext('2d').drawImage(big, -mx + 6, -my + 6); return { canvas: fin, plain, color, ok };
}
root.Cutout = { cut, mask };
})(typeof self !== 'undefined' ? self : globalThis);
