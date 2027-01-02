/* A painted person, and painted clothes laid flat, for the tests. Nobody real. Runs in node and in the page.
   Everything is known exactly: where each joint is, and what every pixel is. */
(function (root) {
'use strict';
const KINDS = { room: 0, hair: 1, skin: 2, face: 3, clothes: 4 };
/* scale: pixels per centimetre. lean: one shoulder higher than the other, in centimetres. */
function person({ scale = 4, lean = 0, skin = [176, 128, 98], shirt = [205, 205, 205], jeans = [70, 90, 130], stripes = false, slim = 1, room = [150, 160, 165], arms = null } = {}) {
  const w = Math.round(130 * scale), h = Math.round(205 * scale), data = new Uint8ClampedArray(w * h * 4), kind = new Uint8Array(w * h), cx = 65, top = 12, at = (x, y) => ({ x: (cx + x) * scale, y: (top + y) * scale });
  const S = 35.5, half = 18 * slim, sh = [[-half, S - lean / 2], [half, S + lean / 2]], [L, R] = arms || [[[-half - 7, 65], [-half - 13, 89]], [[half + 7, 65], [half + 13, 89]]];
  const limbs = [[sh[0], L[0], L[1]], [sh[1], R[0], R[1]]], legs = [[[-9.5 * slim, 91], [-9.6, 132], [-9.4, 171]], [[9.5 * slim, 91], [9.6, 132], [9.4, 171]]];
  const near = (line, x, y) => { let b = 1e9, a = 0, s = 0; for (let i = 1; i < line.length; i++) { const [ax, ay] = line[i - 1], [bx, by] = line[i], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy), t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (l * l))), d = Math.hypot(x - ax - dx * t, y - ay - dy * t); if (d < b) { b = d; a = s + t * l; } s += l; } return [b, a]; };
  const what = (x, y) => {
    for (const a of limbs) { const [[wx, wy], [ex, ey]] = [a[2], a[1]], l = Math.hypot(wx - ex, wy - ey), dx = (wx - ex) / l, dy = (wy - ey) / l, q = (x - wx) * dx + (y - wy) * dy, t = Math.abs((x - wx) * dy - (y - wy) * dx); if (q > 0 && q < 17 && t < 4) return ['skin', skin]; }
    if (Math.hypot(x / 7.2, (y - 13) / 10.5) < 1) return y < 9 ? ['hair', [45, 34, 28]] : ['face', skin];
    for (const a of limbs) { const [d, q] = near(a, x, y); if (d < 5.2 - q * .03) return q < 20 ? ['clothes', shirt] : ['skin', skin]; }
    if (Math.abs(x) < 5.4 && y > 20 && y < 33) return ['skin', skin];
    const slope = S - 6 + Math.max(0, Math.abs(x) - 5) * .28 + lean * x / (2 * half);
    if (y > slope && y < 88 && Math.abs(x) < (half - 1) * (y < 50 ? 1 : 1 - .12 * Math.sin(Math.min(1, (y - 50) / 38) * Math.PI))) return ['clothes', stripes && (Math.floor(y / 4) & 1) ? [30, 30, 90] : shirt];
    for (const l of legs) { const [d, q] = near(l, x, y); if (d < 9 - q * .055 && y > 82) return y < 168 ? ['clothes', jeans] : ['skin', [60, 50, 45]]; }
    if (Math.abs(x) < 16 * slim && y >= 86 && y < 98) return ['clothes', jeans];
    return ['room', room];
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [k, c] = what((x + .5) / scale - cx, (y + .5) / scale - top), i = (y * w + x) * 4, f = k === 'room' ? 1 + .06 * Math.sin(x / 31) + .05 * Math.cos(y / 23) : 1;
    data[i] = c[0] * f; data[i + 1] = c[1] * f; data[i + 2] = c[2] * f; data[i + 3] = 255; kind[y * w + x] = KINDS[k];
  }
  const pt = ([x, y]) => at(x, y), points = { shoulders: sh.map(pt), hips: [at(-9.5 * slim, 91), at(9.5 * slim, 91)], ankles: [at(-9.2, 171), at(9.2, 171)], knees: [at(-9.6, 132), at(9.6, 132)], arms: [L, R].map(([e, k]) => { const l = Math.hypot(k[0] - e[0], k[1] - e[1]); return { elbow: pt(e), wrist: pt(k), hand: at(k[0] + (k[0] - e[0]) / l * 9, k[1] + (k[1] - e[1]) / l * 9), seen: .95 }; }) };
  /* what the second model would say, as one look at the whole picture */
  const size = h * 1.05, left = w / 2 - size / 2, up = h / 2 - size / 2, kinds = new Uint8ClampedArray(256 * 256 * 6);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const px = Math.floor(left + (x + .5) * size / 256), py = Math.floor(up + (y + .5) * size / 256), k = px >= 0 && py >= 0 && px < w && py < h ? kind[py * w + px] : 0; kinds[(y * 256 + x) * 6 + k] = 255; }
  return { photo: { width: w, height: h, data }, kind, points, looks: [{ kinds, left, top: up, size }], cm: scale, at };
}

/* a garment on a table. Dots mark places to find again afterwards: { name: [cm from the middle, cm from the collar, colour] } */
function garment({ length = 70, half = 26, sleeve = 'long', color = [200, 200, 200], dots = {}, k = 6, spread = .62, legs = false } = {}) {
  const w = Math.round((legs ? 90 : 170) * k), h = Math.round((length + 8) * k), data = new Uint8ClampedArray(w * h * 4), cx = w / 2 / k, top = 4;
  const long = sleeve === 'none' ? 0 : sleeve === 'short' ? 18 : 58, inside = (u, v) => {
    if (v < 0 || v > length) return false;
    const a = Math.abs(u);
    if (legs) { const t = v / length; return v < 28 ? a < 20 + 4 * t : a > 1.2 + 12 * (t - .27) && a < 21 + 13 * t; }
    if (a < half && v > Math.max(0, (a - 8) * .22)) return true;
    /* the sleeve leaves the shoulder at an angle */
    const su = a - (half - 5), sv = v - 12, c = Math.cos(spread), s = Math.sin(spread), q = su * c + sv * s, t = -su * s + sv * c;
    return q > 0 && q < long && Math.abs(t) < 9 - q * .06;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + .5) / k - cx, v = (y + .5) / k - top, i = (y * w + x) * 4;
    if (!inside(u, v)) continue;
    let c = color;
    for (const [du, dv, dc, size = 3] of Object.values(dots)) if (Math.abs(u - du) < size && Math.abs(v - dv) < size) c = dc;
    data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255;
  }
  return { width: w, height: h, data };
}
/* the box round every pixel close to a colour */
function find({ width: w, height: h, data }, [r, g, b], near = 60) {
  let l = 1e9, t = 1e9, x1 = -1, y1 = -1, n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (data[i + 3] > 128 && Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - b) < near) { n++; l = Math.min(l, x); x1 = Math.max(x1, x); t = Math.min(t, y); y1 = Math.max(y1, y); } }
  return n ? { left: l, right: x1, top: t, bottom: y1, width: x1 - l + 1, height: y1 - t + 1, count: n } : null;
}
const Person = { person, garment, find, KINDS };
if (typeof module !== 'undefined' && module.exports) module.exports = Person;
root.Person = Person;
})(typeof self !== 'undefined' ? self : globalThis);
