/* The realistic preview: your own clothes, bent to your own pose, lit like your own photo.
   Pure arithmetic on pixels, so it runs in a worker (js/tryon.worker.js) and in the tests.

   Two models have already said where your joints are and which pixels are hair, face, skin and clothes. From that:
   1. each garment is bent to the pose (js/drape.js),
   2. it takes on the photo's light: brightness, tint, which side is lit, and the folds of what you had on,
   3. shadows fall where one layer lies over another,
   4. your hair, face, neck, arms and hands go back in front, copied from the photo,
   5. the result is checked, and turned down if anything went wrong.

   It cannot add anything of its own. Every pixel is the photo, or the photo of a garment, or nearby background where
   the edge of your old clothes stuck out. */
(function (root) {
'use strict';
const D = root.Drape || require('./drape.js'), { clamp, mix, ramp } = D;
const HAIR = 1, SKIN = 2, FACE = 3, CLOTHES = 4;

/* ---------- small tools on plain arrays ---------- */
/* Arrays this size are the whole memory bill, and a phone closes a page that runs it up. So they are handed back and
   used again rather than left for the browser to clear away in its own time. */
const spare = [];
const take = n => { const i = spare.findIndex(a => a.length === n); return i < 0 ? new Float32Array(n) : spare.splice(i, 1)[0]; }, give = (...list) => { for (const a of list) if (spare.length < 12) spare.push(a); };
function box(a, w, h, r, o = take(w * h)) {
  r = Math.max(1, Math.round(r));
  const t = take(w * h), col = new Float32Array(w);
  for (let y = 0; y < h; y++) { const q = y * w; let s = 0; for (let x = 0; x <= r && x < w; x++) s += a[q + x]; for (let x = 0; x < w; x++) { t[q + x] = s / (Math.min(w - 1, x + r) - Math.max(0, x - r) + 1); if (x + r + 1 < w) s += a[q + x + r + 1]; if (x - r >= 0) s -= a[q + x - r]; } }
  for (let y = 0; y <= r && y < h; y++) for (let x = 0; x < w; x++) col[x] += t[y * w + x];
  for (let y = 0; y < h; y++) { const n = Math.min(h - 1, y + r) - Math.max(0, y - r) + 1, q = y * w, add = y + r + 1 < h ? (y + r + 1) * w : -1, sub = y - r >= 0 ? (y - r) * w : -1; for (let x = 0; x < w; x++) { o[q + x] = col[x] / n; if (add >= 0) col[x] += t[add + x]; if (sub >= 0) col[x] -= t[sub + x]; } }
  give(t);
  return o;
}
const soft = (a, w, h, r) => { const t = box(a, w, h, r), o = box(t, w, h, r); give(t); return o; };
/* fits a rough outline to the real edges in the picture (guided filter, He et al.) */
function fit(guide, p, w, h, r, eps) {
  const n = w * h, m = take(n), mI = box(guide, w, h, r), mp = box(p, w, h, r);
  for (let i = 0; i < n; i++) m[i] = guide[i] * p[i];
  const a = box(m, w, h, r);
  for (let i = 0; i < n; i++) m[i] = guide[i] * guide[i];
  const ii = box(m, w, h, r);
  for (let i = 0; i < n; i++) { a[i] = (a[i] - mI[i] * mp[i]) / (ii[i] - mI[i] * mI[i] + eps); mp[i] -= a[i] * mI[i]; }
  const A = box(a, w, h, r, mI), B = box(mp, w, h, r, ii);
  for (let i = 0; i < n; i++) m[i] = clamp(A[i] * guide[i] + B[i], 0, 1);
  give(mI, mp, a, ii);
  return m;
}
/* fills the holes in a picture from what is round them, coarse to fine. have: 1 where a pixel is known. */
function fill(rgb, have, w, h) {
  const levels = [{ rgb, have, w, h }];
  while (levels[levels.length - 1].w > 2 && levels[levels.length - 1].h > 2) {
    const L = levels[levels.length - 1], W = L.w + 1 >> 1, H = L.h + 1 >> 1, c = new Float32Array(W * H * 3), n = new Float32Array(W * H);
    for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) { const i = y * L.w + x, v = L.have[i]; if (!v) continue; const j = (y >> 1) * W + (x >> 1); n[j] += v; for (let k = 0; k < 3; k++) c[j * 3 + k] += L.rgb[i * 3 + k] * v; }
    for (let j = 0; j < n.length; j++) if (n[j]) { for (let k = 0; k < 3; k++) c[j * 3 + k] /= n[j]; n[j] = Math.min(1, n[j]); }
    levels.push({ rgb: c, have: n, w: W, h: H });
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const L = levels[l], U = levels[l + 1];
    for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
      const i = y * L.w + x, v = L.have[i];
      if (v >= 1) continue;
      const fx = clamp(x / 2 - .25, 0, U.w - 1), fy = clamp(y / 2 - .25, 0, U.h - 1), ix = fx | 0, iy = fy | 0, jx = Math.min(U.w - 1, ix + 1), jy = Math.min(U.h - 1, iy + 1), a = fx - ix, b = fy - iy;
      for (let k = 0; k < 3; k++) { const e = (U.rgb[(iy * U.w + ix) * 3 + k] * (1 - a) + U.rgb[(iy * U.w + jx) * 3 + k] * a) * (1 - b) + (U.rgb[(jy * U.w + ix) * 3 + k] * (1 - a) + U.rgb[(jy * U.w + jx) * 3 + k] * a) * b; L.rgb[i * 3 + k] = L.rgb[i * 3 + k] * v + e * (1 - v); }
      L.have[i] = 1;
    }
  }
  return rgb;
}
/* distance from a point to a line of joints, and how far along it that is */
function onLine(line, x, y) {
  let best = 1e9, at = 0, sum = 0;
  for (let i = 1; i < line.length; i++) { const [ax, ay] = line[i - 1], [bx, by] = line[i], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, t = clamp(((x - ax) * dx + (y - ay) * dy) / (L * L), 0, 1), d = Math.hypot(x - ax - dx * t, y - ay - dy * t); if (d < best) { best = d; at = sum + t * L; } sum += L; }
  return [best, at];
}
/* the same speck for the same pixel every time, so drawing twice gives the same picture */
const speck = (x, y) => { let n = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263); n = Math.imul(n ^ n >>> 13, 1274126177); const a = (n >>> 16 & 255) + (n >>> 8 & 255) + (n & 255); return (a - 382.5) / 128; };

/* ---------- reading the photo ---------- */
/* the part of the photo that can change, and what each of its pixels is */
function study(photo, looks, P) {
  const { width: W, height: H, data } = photo, [x0, y0] = P.to(-Math.max(44, ...P.arms.map(a => Math.abs(a.wrist[0]) + 18)), -44), [x1, y1] = P.to(Math.max(44, ...P.arms.map(a => Math.abs(a.wrist[0]) + 18)), Math.max(...P.legs.map(l => l.ankle[1])) + 14);
  const X = clamp(Math.floor(x0), 0, W - 1), Y = clamp(Math.floor(y0), 0, H - 1), w = clamp(Math.ceil(x1), X + 1, W) - X, h = clamp(Math.ceil(y1), Y + 1, H) - Y, n = w * h;
  const lum = new Float32Array(n), kinds = Array.from({ length: 6 }, () => new Float32Array(n)), [far, near] = looks;
  const read = (L, x, y) => { const k = 256 / L.size, fx = clamp((x - L.left) * k - .5, 0, 254.99), fy = clamp((y - L.top) * k - .5, 0, 254.99), ix = fx | 0, iy = fy | 0; return [(iy * 256 + ix) * 6, fx - ix, fy - iy]; };
  const pick = (K, [o, a, b], c) => ((K[o + c] * (1 - a) + K[o + 6 + c] * a) * (1 - b) + (K[o + 1536 + c] * (1 - a) + K[o + 1542 + c] * a) * b) / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, p = ((y + Y) * W + x + X) * 4;
    lum[i] = (data[p] * .299 + data[p + 1] * .587 + data[p + 2] * .114) / 255;
    const a = read(far, x + X, y + Y);
    /* the closer look wins wherever it reaches, and fades out at its edge */
    let t = 0, b;
    if (near) { const e = Math.min(x + X - near.left, y + Y - near.top, near.left + near.size - x - X, near.top + near.size - y - Y) / near.size; t = ramp(.02, .08, e); if (t) b = read(near, x + X, y + Y); }
    for (let c = 0; c < 6; c++) kinds[c][i] = t ? mix(pick(far.kinds, a, c), pick(near.kinds, b, c), t) : pick(far.kinds, a, c);
  }
  return { X, Y, w, h, lum, kinds };
}
/* brightness, tint, grain, and how much brighter one side of you is than the other */
function lightOf(photo, R, P) {
  const { data, width: W, height: H } = photo, step = Math.max(1, Math.round(Math.sqrt(W * H / 60000))), lums = [], sum = [0, 0, 0];
  /* the tint is read from things that are nearly grey already: walls, floors, doors. A purple shirt is not a tint. */
  let grey0 = 0;
  for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) { const p = (y * W + x) * 4; lums.push(data[p] * .299 + data[p + 1] * .587 + data[p + 2] * .114); const hi = Math.max(data[p], data[p + 1], data[p + 2]), lo = Math.min(data[p], data[p + 1], data[p + 2]); if (hi > 40 && hi - lo < hi * .24) { grey0++; for (let c = 0; c < 3; c++) sum[c] += data[p + c] / 255; } }
  lums.sort((a, b) => a - b);
  const bright = lums[Math.floor(lums.length * .992)], grey = grey0 > lums.length * .03 ? sum : [1, 1, 1], mean = (grey[0] + grey[1] + grey[2]) / 3 || 1;
  const gain = clamp(bright / 242, .5, 1.02), tint = grey.map(g => mix(1, clamp(g / mean, .8, 1.2), .55)), { X, Y, w, h, lum, kinds } = R;
  /* which side the light is on: the same cloth, left against right */
  const side = [[], []];
  for (let y = 4; y < P.hips * .9; y += 1.2) for (let u = 5; u < P.chest; u += 1.2) { const pair = [-1, 1].map(s => { const [px, py] = P.to(s * u + P.sway * y / P.hips, y), i = Math.round(py - Y) * w + Math.round(px - X); return kinds[CLOTHES][i] > .7 ? lum[i] : 0; }); if (pair[0] && pair[1]) { side[0].push(pair[0]); side[1].push(pair[1]); } }
  const mid = a => a.sort((p, q) => p - q)[a.length >> 1] || 0, [l, r] = side.map(mid), lean = l && r && side[0].length > 40 ? clamp(Math.log((r + .04) / (l + .04)), -.3, .3) : 0;
  /* grain: how much neighbouring pixels of plain background disagree */
  const rough = [];
  for (let y = 2; y < h - 2; y += 3) for (let x = 2; x < w - 2; x += 3) { const i = y * w + x; if (kinds[0][i] > .95) rough.push(Math.abs(lum[i] * 4 - lum[i - 1] - lum[i + 1] - lum[i - w] - lum[i + w])); }
  rough.sort((a, b) => a - b);
  return { gain, tint, lean, grain: clamp((rough[rough.length >> 1] || 0) / 3, 0, .02), dark: lums[lums.length >> 1] };
}
/* The folds of what you had on follow your body, so a plain shirt lends them to the new one. Anything printed on it
   would come along too, and lettering you never wore must not appear. So one patch of another colour, or one sharp
   change, and no folds are borrowed at all. */
function foldsOf(photo, R, P) {
  /* folds are wide, so half the pixels in each direction are plenty, and a quarter of the memory */
  const z = P.cm > 3 ? 2 : 1, { X, Y } = R, w = Math.ceil(R.w / z), h = Math.ceil(R.h / z), n = w * h, k = P.cm / z, W = photo.width, m = new Float32Array(n), a = new Float32Array(n), red = new Float32Array(n), blue = new Float32Array(n);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const j = Math.min(R.h - 1, y * z) * R.w + Math.min(R.w - 1, x * z), p = ((Math.min(R.h - 1, y * z) + Y) * W + Math.min(R.w - 1, x * z) + X) * 4, all = photo.data[p] + photo.data[p + 1] + photo.data[p + 2] + 24; if (R.kinds[CLOTHES][j] <= .75) continue; m[i] = 1; a[i] = Math.log(R.lum[j] + .06); red[i] = photo.data[p] / all; blue[i] = photo.data[p + 2] / all; }
  const under = soft(m, w, h, 3.2 * k), near = soft(m, w, h, .25 * k), inside = soft(m, w, h, 1.2 * k), level = (v, r, c) => { const t = soft(v, w, h, r); for (let i = 0; i < n; i++) t[i] = c[i] > .02 ? t[i] / c[i] : 0; return t; };
  const wide = level(a, 3.2 * k, under), odd = new Uint8Array(n), mark = (v, most, big = level(v, 3.2 * k, under)) => { const thin = level(v, .25 * k, near); for (let i = 0; i < n; i++) if (Math.abs(thin[i] - big[i]) > most) odd[i] = 1; give(thin); if (big !== wide) give(big); };
  mark(a, .3, wide); mark(red, .017); mark(blue, .017);
  /* upper half and lower half are judged on their own: patterned trousers say nothing about the shirt */
  const half = [[0, 0], [0, 0]], waist = P.hips - 11, side = y => P.from({ x: 0, y: y * z + Y })[1] < waist ? 0 : 1, out = new Float32Array(n).fill(1);
  for (let y = 0, i = 0; y < h; y++) { const s = side(y); for (let x = 0; x < w; x++, i++) if (inside[i] > .97) { half[s][0]++; half[s][1] += odd[i]; } }
  const plain = half.map(([all, bad]) => all > 60 * k * k && bad / all < .012);
  if (plain[0] || plain[1]) { const fine = level(a, k, soft(m, w, h, k)); for (let y = 0, i = 0; y < h; y++) { const s = side(y); for (let x = 0; x < w; x++, i++) if (plain[s]) out[i] = Math.exp(clamp(fine[i] - wide[i], -.2, .14) * .62 * ramp(.9, 1, inside[i])); } }
  give(m, a, red, blue, under, near, inside, wide);
  return { plain, at: (x, y) => out[(y / z | 0) * w + (x / z | 0)] };
}

/* ---------- making the picture ---------- */
/* job: { photo, looks, points, pieces: { top, mid, outer, bottom: { img, type } }, belt, how }.
   tick(share, what) is told how far along it is. */
function render(job, tick = () => { }) {
  const { photo, looks, pieces, how = {} } = job, W = photo.width;
  let P = D.pose(job.points);
  tick(.05, 'Looking at your photo');
  const R = study(photo, looks, P), { X, Y, w, h, kinds, lum } = R, n = w * h;
  const person = (x, y) => { const px = Math.round(x) - X, py = Math.round(y) - Y; return px >= 0 && py >= 0 && px < w && py < h && kinds[0][py * w + px] + kinds[HAIR][py * w + px] < .5; };
  P = D.pose({ ...job.points, size: D.sizeUp(job.points, person) });
  const light = lightOf(photo, R, P), folds = foldsOf(photo, R, P);

  /* what stays in front of the clothes: hair, face, and the hands past the cuff. Fitted to the photo's own edges. */
  tick(.25, 'Finding your face and hands');
  const arms = P.arms.map(a => [a.shoulder, a.elbow, a.wrist]), limbs = [...arms, ...P.legs.map(l => [l.hip, l.knee, l.ankle])], lines = limbs.map(([a, b, c]) => D.armLine({ shoulder: a, elbow: b, wrist: c }));
  const reach = P.arms.map((a, i) => { const dx = a.wrist[0] - a.elbow[0], dy = a.wrist[1] - a.elbow[1], L = Math.hypot(dx, dy) || 1, hand = job.points.arms && job.points.arms[i].hand; let d = [dx / L, dy / L]; if (hand) { const q = P.from(hand), hx = q[0] - a.wrist[0], hy = q[1] - a.wrist[1], M = Math.hypot(hx, hy); if (M > 3) d = [hx / M, hy / M]; } return { a: a.wrist, d }; });
  const front = new Float32Array(n), bare = new Float32Array(n), arm = new Float32Array(n), along = new Float32Array(n), body = new Uint8Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, [cx, cy] = P.from({ x: x + X, y: y + Y });
    /* long hair falls on the chest, not on the arms. A black sleeve out there is a sleeve. */
    const wild = cy > -2 ? ramp(15, 19, Math.abs(cx)) : 0;
    let keep = (kinds[HAIR][i] + kinds[FACE][i]) * (1 - wild), here = 0;
    if (wild) { kinds[CLOTHES][i] += kinds[HAIR][i] * wild; kinds[HAIR][i] *= 1 - wild; }
    for (const { a, d } of reach) { const q = (cx - a[0]) * d[0] + (cy - a[1]) * d[1], t = Math.abs((cx - a[0]) * d[1] - (cy - a[1]) * d[0]); if (q > -2 && q < 22 && t < 9.5) here = Math.max(here, ramp(1.2, 2.4, q)); }
    if (here) keep += here * (kinds[SKIN][i] + kinds[5][i] * .8);
    front[i] = Math.min(1, keep);
    for (let k = 0; k < limbs.length; k++) { const [q, at] = onLine(limbs[k], cx, cy), legs = k > 1, A = lines[k]; if (q < (legs ? D.LEG(at, A) * P.legScale[k - 2] : D.ARM(at, A) * P.armScale[k]) * .98) body[i] = 1; if (!legs && at > 6) arm[i] = Math.max(arm[i], ramp(7.6, 5.6, q / Math.max(1, P.armScale[k])) * ramp(6, 11, at)); if (!legs) along[i] = Math.max(along[i], q / Math.max(1, P.armScale[k]) < 7.6 ? at + .01 : 0); }
    if (Math.abs(cx - P.sway * clamp(cy / P.hips, 0, 1)) < (cy < 9 ? P.out[cx < 0 ? 0 : 1] + 1 : D.girth(P, cy) * .97) && cy > P.rim[0][0] - 3 && cy < P.hips + 12) body[i] = 1;
    bare[i] = kinds[SKIN][i];
  }
  const r = Math.max(1, Math.round(P.cm * .7)), empty = fit(lum, kinds[0], w, h, Math.max(2, Math.round(P.cm * 1.5)), 8e-4), keep = fit(lum, front, w, h, r, 4e-4), skin = fit(lum, bare, w, h, r, 4e-4);
  for (let i = 0; i < n; i++) { keep[i] = ramp(.25, .75, keep[i]); skin[i] = ramp(.25, .75, skin[i]); }

  /* ---- the clothes, one layer at a time, from the inside out ---- */
  const worn = {};
  for (const k of ['top', 'mid', 'outer', 'bottom']) if (pieces[k]) { const G = k === 'bottom' ? D.readLower(pieces[k].img, pieces[k].type) : D.read(pieces[k].img, pieces[k].type); if (G) worn[k] = { img: pieces[k].img, type: pieces[k].type, G }; }
  if (job.belt) worn.belt = job.belt;
  const steps = D.plan(worn, P, { ...how, neck: 'photo' }), to = (x, y) => { const p = P.to(x, y); return [p[0] - X, p[1] - Y]; };
  const rgb = new Float32Array(n * 3), cover = new Float32Array(n), seen = {}, lit = Math.exp(light.lean / 2), glow = light.tint.map(t => t * light.gain);
  const original = i => { const x = i % w, y = (i - x) / w; return ((y + Y) * W + x + X) * 4; };
  const over = (i, r0, g0, b0, a) => { const was = cover[i] * (1 - a), all = a + was; if (all < 1e-4) return; rgb[i * 3] = (r0 * a + rgb[i * 3] * was) / all; rgb[i * 3 + 1] = (g0 * a + rgb[i * 3 + 1] * was) / all; rgb[i * 3 + 2] = (b0 * a + rgb[i * 3 + 2] * was) / all; cover[i] = all; };
  /* your own pixels again, over whatever has been put down so far */
  const again = (i, a) => { if (a <= 0 || !cover[i]) return; cover[i] *= 1 - a; };
  steps.forEach((step, s) => {
    tick(.3 + .5 * s / steps.length, 'Fitting the clothes');
    const groups = [step.sheets.filter(t => t.name !== 'sleeve'), step.sheets.filter(t => t.name === 'sleeve')];
    groups.forEach((sheets, g) => {
      if (!sheets.length) return;
      const L = D.layer({ ...step, sheets }, to, w, h, .8);
      if (!L) return;
      /* the shadow it throws on the clothes underneath: below it, and away from the light */
      const pad = Math.ceil(P.cm * 3), bx = Math.max(0, L.x - pad), by = Math.max(0, L.y - pad), bw = Math.min(w, L.x + L.width + pad) - bx, bh = Math.min(h, L.y + L.height + pad) - by, a = new Float32Array(bw * bh), dx = Math.round(-Math.sign(light.lean || 0) * P.cm * .5), dy = Math.round(P.cm * .7);
      for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) { const u = x + L.x - bx + dx, v = y + L.y - by + dy; if (u >= 0 && v >= 0 && u < bw && v < bh) a[v * bw + u] = L.data[(y * L.width + x) * 4 + 3] / 255; }
      const dark = soft(a, bw, bh, P.cm * .8), deep = g ? .2 : .36;
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = (y + by) * w + x + bx, q = dark[y * bw + x]; if (q > .01 && cover[i] > .01) { const f = 1 - deep * q; rgb[i * 3] *= f; rgb[i * 3 + 1] *= f; rgb[i * 3 + 2] *= f; } }
      for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) {
        const j = (y * L.width + x) * 4, al = L.data[j + 3] / 255;
        if (al < .004) continue;
        const i = (y + L.y) * w + x + L.x, across = clamp(P.from({ x: x + L.x + X, y: 0 })[0] / (P.half * 1.3), -1, 1), f = Math.pow(lit, across) * folds.at(x + L.x, y + L.y);
        over(i, L.data[j] * f * glow[0], L.data[j + 1] * f * glow[1], L.data[j + 2] * f * glow[2], al);
      }
      if (!g) {
        (seen[step.slot] = seen[step.slot] || []).push(L);
        /* the neck stands in front of the back of the collar, and an arm in front of the side of the body */
        if (step.neck) { const N = D.layer({ ...step, sheets: [step.neck] }, to, w, h, 0); if (N) for (let y = 0; y < N.height; y++) for (let x = 0; x < N.width; x++) { const i = (y + N.y) * w + x + N.x; again(i, N.data[(y * N.width + x) * 4 + 3] / 255 * Math.max(skin[i], keep[i])); } }
        const hides = { none: -5, short: 15, long: 1e9 }[step.slot === 'bottom' ? 'none' : D.sleevesOf(worn[step.slot] ? worn[step.slot].type : 'vest')];
        if (hides < 100) for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) { const i = (y + L.y) * w + x + L.x; if (arm[i]) again(i, skin[i] * arm[i] * ramp(hides, hides + 3, along[i])); }
      }
    });
  });

  /* ---- what is left of the clothes in the photo ----
     A thin strip that shows inside your outline is taken over by the new garment beside it. One that stuck out past
     your outline becomes the room behind it. Anything bigger stays as it was, and is mentioned. */
  tick(.85, 'Tidying the edges');
  const solid = Float32Array.from(cover, c => c > .9 ? 1 : 0), close = soft(solid, w, h, 3 * P.cm), by = box(solid, w, h, 7 * P.cm), left = new Uint8Array(n), strip = new Uint8Array(n), long = ['top', 'mid', 'outer'].some(k => worn[k] && D.sleevesOf(worn[k].type) === 'long');
  /* how far down the arm the new sleeves reach, and how far down the leg shorts do */
  const sleeve = long ? Math.min(lines[0].length, lines[1].length) - 2 : ['top', 'mid', 'outer'].some(k => worn[k] && D.sleevesOf(worn[k].type) === 'short') ? 12 : -1, hem = worn.bottom && worn.bottom.G.short ? P.hips - 13 + worn.bottom.G.length - 2 : 1e9;
  const foot = Math.min(...P.legs.map(l => l.ankle[1])) + 1;
  let stray = 0, sleeves = 0, legs = 0, strips = 0, lefts = 0;
  for (let i = 0; i < n; i++) {
    /* an arm that a long sleeve should have hidden counts as well */
    const elbow = along[i] > 0 && along[i] < sleeve && kinds[SKIN][i] + kinds[CLOTHES][i] > .45 && kinds[SKIN][i] > .15;
    const cloth = kinds[CLOTHES][i] > .4 || empty[i] < .5 && kinds[CLOTHES][i] > .12 && kinds[CLOTHES][i] >= Math.max(kinds[HAIR][i], kinds[SKIN][i], kinds[FACE][i], kinds[5][i]);
    if (!cloth && !elbow || cover[i] > .9 || keep[i] > .5) continue;
    const c = P.from({ x: i % w + X, y: (i - i % w) / w + Y }), upper = c[1] < P.hips - 8;
    if (!(upper ? pieces.top || pieces.mid || pieces.outer : pieces.bottom || c[1] < P.hips + 6)) continue;
    /* shoes are often taken for clothes. They were never going to change. */
    if (c[1] > foot) continue;
    if (c[1] > hem) { if (body[i]) legs++; continue; }
    const limb = upper && arm[i] > .3 && along[i] > sleeve && !long;
    if (!limb && (body[i] || elbow) && close[i] > .03) { strip[i] = 1; strips++; continue; }
    if (cover[i] > .5) continue;
    if (limb) sleeves++; else if (body[i]) { if (!upper) legs++; else stray++; } else if (by[i] > .004) { left[i] = 1; lefts++; } else if (kinds[CLOTHES][i] > .8) stray++;
  }
  const out = new Uint8ClampedArray(photo.data), area = P.cm * P.cm;
  if (strips) {
    const cloth = rgb.slice();
    for (let i = 0; i < n; i++) if (!solid[i]) cloth[i * 3] = cloth[i * 3 + 1] = cloth[i * 3 + 2] = 0;
    fill(cloth, solid, w, h);
    const edge = box(Float32Array.from(strip), w, h, 1);
    for (let i = 0; i < n; i++) if (strip[i]) over(i, cloth[i * 3] * .93, cloth[i * 3 + 1] * .93, cloth[i * 3 + 2] * .93, 1 - cover[i] > 0 ? Math.min(1, edge[i] * 1.6) : 0);
  }
  if (lefts) {
    /* grow it a little to catch the blurred edge, then carry the room in over it */
    const wider = box(Float32Array.from(left), w, h, Math.max(1, P.cm * .45)), known = new Float32Array(n), room = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const p = original(i), use = kinds[0][i] > .9 && empty[i] > .85 && wider[i] < .01; known[i] = use ? 1 : 0; for (let c = 0; c < 3; c++) room[i * 3 + c] = use ? out[p + c] : 0; }
    fill(room, known, w, h);
    for (let i = 0; i < n; i++) { const a = ramp(.02, .3, wider[i]) * (1 - ramp(.3, .7, kinds[SKIN][i])) * (1 - keep[i]) * (body[i] && !left[i] ? 0 : 1); if (a > 0) { const p = original(i), x = i % w, g = speck(x, (i - x) / w) * light.grain * 255; for (let c = 0; c < 3; c++) out[p + c] = mix(out[p + c], room[i * 3 + c] + g, a); } }
  }

  /* ---- and together. Where nothing was put down, or it is you in front, the photo's own bytes stay. ---- */
  let kept = 0, changed = 0, hand = 0, lost = 0;
  for (let i = 0; i < n; i++) {
    const p = original(i), a = cover[i] * (1 - keep[i]), x = i % w, y = (i - x) / w;
    if (a > .003) { const g = speck(x, y) * light.grain * 255; for (let c = 0; c < 3; c++) out[p + c] = mix(out[p + c], rgb[i * 3 + c] + g, a); }
    if (keep[i] === 1) { kept++; if (out[p] !== photo.data[p] || out[p + 1] !== photo.data[p + 1] || out[p + 2] !== photo.data[p + 2]) changed++; }
  }
  for (const { a, d } of reach) for (let q = 4; q < 17; q += .6) for (let t = -6; t <= 6; t += .6) { const [px, py] = P.to(a[0] + d[0] * q + d[1] * t, a[1] + d[1] * q - d[0] * t), i = Math.round(py - Y) * w + Math.round(px - X); if (px >= X && px < X + w && py >= Y && py < Y + h && kinds[SKIN][i] > .7) { hand++; if (cover[i] * (1 - keep[i]) > .5) lost++; } }

  /* ---- is it any good? ---- */
  let torso = 0, filled = 0;
  for (let y = 6; y < P.hips * .78; y += 1.5) for (let u = -P.chest * .8; u <= P.chest * .8; u += 1.5) { const [px, py] = P.to(u + P.sway * y / P.hips, y), i = Math.round(py - Y) * w + Math.round(px - X); if (px < X || px >= X + w || py < Y || py >= Y + h) continue; torso++; if (cover[i] + keep[i] + skin[i] * (arm[i] ? 1 : 0) > .6) filled++; }
  const tops = pieces.top || pieces.mid || pieces.outer, wrong = [];
  if (changed) wrong.push('Your face or hands would have changed.');
  if (hand && lost / hand > .3) wrong.push('A hand would have been covered.');
  if (tops && torso && filled / torso < .82) wrong.push('The clothes did not bend to your pose.');
  if (worn.bottom && !worn.bottom.G.short && legs / area > 260) wrong.push('The trousers did not cover what you had on.');
  for (const k of ['top', 'mid', 'outer', 'bottom']) if (pieces[k] && !worn[k]) wrong.push('One of the pictures could not be read.');
  const notes = [];
  if (sleeves / area > 60) notes.push('The sleeves you wore in the photo still show. A photo in a T-shirt or tank top works best.');
  if (legs / area > 90) notes.push('The trousers you wore in the photo still show.');
  if (stray / area > 50) notes.push('Some of what you wore in the photo sticks out past the new clothes. A photo in closer-fitting clothes works best.');
  tick(1, 'Done');
  return { width: W, height: photo.height, data: out, wrong, notes, facts: { kept, changed, hand, lost, filled: torso ? filled / torso : 1, folds: folds.plain, light, stray: stray / area, sleeves: sleeves / area } };
}

const TryOn = { render, study, lightOf, foldsOf, fill, fit, box };
if (typeof module !== 'undefined' && module.exports) module.exports = TryOn;
root.TryOn = TryOn;
})(typeof self !== 'undefined' ? self : globalThis);
