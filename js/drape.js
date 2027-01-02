/* Puts a garment photographed flat onto a body. Pure arithmetic on pixels: no DOM, so it runs in the page, in a
   worker and in the tests.

   read()   finds the collar, shoulders, armpits, sleeves, cuffs, front edges and hem in the flat picture
   upper()  bends a top, layer or coat round the body: the chest like a cylinder, each sleeve along its own arm
   lower()  does the same for trousers, one leg at a time

   Everything is in centimetres on the garment and on the body. Nothing is invented: every pixel that comes out
   was looked up in the person's own picture of the garment. */
(function (root) {
'use strict';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const mix = (a, b, t) => a + (b - a) * t;
const ramp = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const quantile = (list, q) => { const a = Float64Array.from(list).sort(); return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * q))] : 0; };

/* ---------- what each kind of garment is like ---------- */
/* collar or waistband to hem, laid flat, in centimetres */
const LENGTH = {
  tee: 71, tank: 70, longsleeve: 72, henley: 72, polo: 72, oxford: 78, flannel: 76,
  sweater: 69, quarterzip: 70, hoodie: 69, cardigan: 70, blazer: 75,
  denimjacket: 63, bomber: 65, fieldjacket: 78, puffer: 67, vest: 64, shell: 73, parka: 74, overcoat: 104,
  jeans: 103, chinos: 103, trousers: 104, joggers: 101, cargo: 103, shorts: 54, gymshorts: 50,
};
const BARE = new Set(['tank', 'vest']), SHORT = new Set(['tee', 'polo']);
const HOODED = { hoodie: .08, parka: .15, shell: .15, puffer: .15, fieldjacket: .15 };
/* how far the top of the garment stands above the base of the neck: a collar stands up, a crew neck does not */
const STAND = { oxford: 2.6, flannel: 2.6, polo: 2.2, denimjacket: 3, bomber: 2.6, fieldjacket: 3.6, puffer: 3.6, vest: 3, shell: 3.6, parka: 3.4, quarterzip: 3, blazer: 2, overcoat: 2.4, cardigan: .6, sweater: .8, henley: .4, tank: -2.5 };
/* the hole for the neck: half its width and how deep it drops in front */
const HOLE = { tee: [7.2, 4.6], longsleeve: [7.2, 4.4], henley: [7, 4.6], sweater: [7.2, 4.2], hoodie: [6.6, 4], tank: [9, 9], polo: [6.2, 4.8], oxford: [5.8, 4.4], flannel: [5.8, 4.4], quarterzip: [6, 4.4], cardigan: [6.5, 5], denimjacket: [5.4, 3], bomber: [5.6, 3.4], fieldjacket: [5, 2.6], puffer: [5, 2], vest: [5.4, 2.6], shell: [5.4, 3], parka: [6, 3.6], blazer: [6, 5], overcoat: [6, 5] };
/* room between the body and the cloth */
const EASE = { top: .5, mid: 1.1, outer: 1.9 };
const SLOT = { tee: 'top', tank: 'top', longsleeve: 'top', henley: 'top', polo: 'top', oxford: 'top', flannel: 'top', sweater: 'mid', quarterzip: 'mid', hoodie: 'mid', cardigan: 'mid', blazer: 'mid' };
const slotOf = type => SLOT[type] || 'outer';
const sleevesOf = type => BARE.has(type) ? 'none' : SHORT.has(type) ? 'short' : 'long';

/* ---------- reading the picture ---------- */
/* first and last pixel of cloth in each row, and the box round all of it */
function outline({ width: w, height: h, data }) {
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 150, rows = [];
  let top = -1, bottom = 0, left = w, right = 0;
  for (let y = 0; y < h; y++) {
    let l = -1, r = -1;
    for (let x = 0; x < w; x++) if (on(x, y)) { if (l < 0) l = x; r = x; }
    rows.push([l, r]);
    if (r - l <= w * .05) continue;
    if (top < 0) top = y;
    bottom = y; left = Math.min(left, l); right = Math.max(right, r);
  }
  return { w, h, on, rows, top: Math.max(0, top), bottom, left, right };
}
/* a hood stands above the shoulders; the garment itself starts where it suddenly widens */
function collarRow(O, type) {
  const tall = O.bottom - O.top, wide = y => O.rows[y][1] - O.rows[y][0], limit = HOODED[type];
  if (!limit) return O.top;
  const n = Math.round(tall * .12);
  let usual = 0;
  for (let y = Math.round(O.top + n / 2); y < O.top + n; y++) usual = Math.max(usual, wide(y));
  if (usual >= (O.right - O.left) * .45) return O.top;
  for (let y = O.top + n; y < O.top + tall * .45; y++) if (wide(y) > usual * 1.22) return y - O.top > tall * limit ? y : O.top;
  return O.top;
}
/* the stretch of cloth in a row that holds the middle of the garment */
function runAt(O, y, x) {
  x = Math.round(x);
  if (!O.on(x, y)) { let d = 1; while (d < O.w * .06 && !O.on(x - d, y) && !O.on(x + d, y)) d++; if (O.on(x - d, y)) x -= d; else if (O.on(x + d, y)) x += d; else return null; }
  let l = x, r = x;
  while (O.on(l - 1, y)) l--;
  while (O.on(r + 1, y)) r++;
  return [l, r];
}

/* Where a jacket's two front edges are. Closed, they are one line. Photographed open, there is a strip of lining
   between them that is a different colour from the cloth either side. Returns the strip as two straight lines in
   centimetres from the middle, or the middle itself. */
function frontOf(img, G) {
  const { width: w, data } = img, at = (u, v) => { const x = Math.round(G.px(u, v)), y = Math.round(G.py(v)); if (x < 0 || x >= w || y < 0 || y >= img.height) return null; const i = (y * w + x) * 4; return data[i + 3] > 150 ? [data[i], data[i + 1], data[i + 2]] : null; };
  const none = { left: () => 0, right: () => 0, gap: 0 }, rows = [], N = 22;
  for (let k = 0; k < N; k++) {
    const v = G.length * mix(.16, .9, k / (N - 1)), line = [];
    for (let u = -15; u <= 15; u += .5) { const a = [0, 0, 0]; let n = 0; for (const d of [-1, 0, 1]) { const c = at(u, v + d); if (c) { a[0] += c[0]; a[1] += c[1]; a[2] += c[2]; n++; } } line.push(n ? a.map(t => t / n) : null); }
    rows.push(line);
  }
  const mean = (line, a, b) => { const s = [0, 0, 0]; let n = 0; for (let i = Math.max(0, a); i <= Math.min(line.length - 1, b); i++) if (line[i]) { for (let c = 0; c < 3; c++) s[c] += line[i][c]; n++; } return n ? s.map(t => t / n) : null; };
  const far = (a, b) => a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : 0;
  /* try strips of every width and lean; a real one differs from both neighbours in nearly every row */
  let best = null;
  for (let lt = -7; lt <= 1; lt++) for (let lb = -7; lb <= 1; lb += 2) for (let rt = Math.max(-1, lt + 2); rt <= 7; rt++) for (let rb = Math.max(-1, lb + 2); rb <= 7; rb += 2) {
    let score = 0, good = 0;
    for (let k = 0; k < N; k++) {
      const t = k / (N - 1), a = Math.round((mix(lt, lb, t) + 15) * 2), b = Math.round((mix(rt, rb, t) + 15) * 2);
      const inner = mean(rows[k], a + 1, b - 1), one = mean(rows[k], a - 5, a - 2), two = mean(rows[k], b + 2, b + 5), d = Math.min(far(inner, one), far(inner, two)), level = Math.max(30, (one ? one[0] + one[1] + one[2] : 0) / 3);
      if (d > 14 + level * .12) good++;
      score += Math.min(60, d) / level;
    }
    if (good < N * .72) continue;
    score *= .6 + .4 * Math.min(1, (rt - lt + rb - lb) / 8);
    if (!best || score > best.score) best = { score, lt, lb, rt, rb };
  }
  if (!best) return none;
  const line = (a, b) => v => mix(a, b, clamp((v / G.length - .16) / .74, 0, 1));
  return { left: line(best.lt, best.lb), right: line(best.rt, best.rb), gap: (best.rt - best.lt + best.rb - best.lb) / 2 };
}

/* One sleeve: the line down its middle, and how wide it is either side of that line along the way. Found by walking
   outward from the armhole in rings, so it can be straight, bent or lying against the body. */
const BINS = 12;
function sleeveOf(points, J, sign) {
  if (points.length < 60) return null;
  const far = points.map(p => Math.hypot(p[0] - J[0], p[1] - J[1]));
  let reach = quantile(far, .985);
  if (reach < 7) return null;
  /* it ends where the rings run out of cloth. Scraps beyond that belong to something else. */
  const rings = new Float32Array(Math.ceil(reach / 2) + 2);
  for (const r of far) if (r < reach) rings[Math.floor(r / 2)]++;
  const usual = quantile(rings.subarray(1, Math.max(3, Math.floor(reach / 2 * .7))), .5);
  for (let i = Math.ceil(reach / 2 * .55); i < reach / 2 - 1; i++) if (rings[i] < usual * .3 && rings[i + 1] < usual * .3) { reach = i * 2; break; }
  const step = reach > 34 ? 4 : 3, S = { sign, line: null, sum: null, length: 0, out: [], in: [] };
  let keep = points.map((p, i) => far[i] <= reach);
  for (let pass = 0; pass < 2; pass++) {
    const line = [[J[0], J[1]]];
    for (let r = step; r < reach + step * .4; r += step) {
      let x = 0, y = 0, n = 0;
      for (let i = 0; i < points.length; i++) if (keep[i] && Math.abs(far[i] - Math.min(r, reach - 1)) < step * .6) { x += points[i][0]; y += points[i][1]; n++; }
      if (n > 2) line.push([x / n, y / n]);
    }
    if (line.length < 3) return null;
    for (let k = 0; k < 2; k++) for (let i = 1; i < line.length - 1; i++) line[i] = [(line[i - 1][0] + line[i][0] * 2 + line[i + 1][0]) / 4, (line[i - 1][1] + line[i][1] * 2 + line[i + 1][1]) / 4];
    const sum = [0];
    for (let i = 1; i < line.length; i++) sum.push(sum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    S.line = line; S.sum = sum; S.length = sum[sum.length - 1];
    const at = points.map((p, i) => keep[i] ? along(S, p[0], p[1]) : null), ok = at.filter(Boolean);
    S.length = Math.max(S.length, quantile(ok.map(a => a[0]), .985));
    for (const side of [1, -1]) {
      const bins = Array.from({ length: BINS }, () => []), half = [];
      for (const [q, t] of ok) if (t * side > 0) bins[clamp(Math.floor(q / S.length * BINS), 0, BINS - 1)].push(t * side);
      let last = 6;
      for (const b of bins) { if (b.length > 3) last = clamp(quantile(b, .95) * 1.03, 2, 13); half.push(last); }
      /* sleeves get narrower toward the hand. Anything that gets wider has caught a piece of the body. */
      const cap = quantile(half.slice(2, 7), .5) * 1.12;
      for (let i = 4; i < BINS; i++) half[i] = Math.min(half[i], cap);
      for (let k = 0; k < 2; k++) half.forEach((h, i) => { half[i] = (half[Math.max(0, i - 1)] + h * 2 + half[Math.min(BINS - 1, i + 1)]) / 4; });
      S[side > 0 ? 'out' : 'in'] = half;
    }
    keep = points.map((p, i) => { const a = at[i]; return !!a && Math.abs(a[1]) < halfAt(S, a[0], a[1]) * 1.15; });
  }
  return S;
}
/* a spot on the garment as: how far down the sleeve, and how far to its outer side */
function along(S, x, y) {
  let best = 1e9, out = [0, 0];
  for (let i = 1; i < S.line.length; i++) {
    const [ax, ay] = S.line[i - 1], [bx, by] = S.line[i], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1;
    let t = ((x - ax) * dx + (y - ay) * dy) / (L * L);
    if (i > 1) t = Math.max(0, t);
    if (i < S.line.length - 1) t = Math.min(1, t);
    const px = ax + dx * t, py = ay + dy * t, d = Math.hypot(x - px, y - py);
    /* outer side: away from the body when the sleeve hangs straight down */
    if (d < best) { best = d; out = [S.sum[i - 1] + t * L, ((x - px) * dy - (y - py) * dx) / L * S.sign]; }
  }
  return out;
}
const halfAt = (S, s, t) => { const H = t < 0 ? S.in : S.out, q = clamp(s / S.length * BINS - .5, 0, BINS - 1), i = Math.floor(q); return mix(H[i], H[Math.min(BINS - 1, i + 1)], q - i); };

/* Where the body of the garment ends and a sleeve begins, all the way down one side. Between them there is often a
   gap to see. Where the sleeve lies against the body there is at least a crease, and the crease is followed. */
function sideOf(img, O, G, s) {
  const { k, from, length, cx } = G, V = .5, n = Math.floor(length / V), run = new Float32Array(n + 1);
  const long = G.kind === 'long', deep = length > 90 ? 25 : slotOf(G.type) === 'top' ? 22.5 : 24;
  for (let i = 0; i <= n; i++) { const r = runAt(O, Math.min(O.bottom, Math.round(G.py(i * V))), cx + s * 4 * k); run[i] = r ? (s < 0 ? cx - r[0] : r[1] - cx) / k : 0; }
  /* the narrowest it gets below the arms. If that is narrow enough to be a body, rows like it are trusted. */
  const low = [];
  let usual = G.usual;
  for (let i = Math.round(length * .36 / V); i < length * .97 / V; i++) if (run[i] > usual * .55) low.push(run[i]);
  const least = low.length ? quantile(low, .06) : usual, body = G.kind === 'none' || G.kind === 'short' ? Math.max(least, quantile(low, .5)) : least;
  let sure = body < usual * 1.3;
  const edge = new Float32Array(n + 1).fill(-1), limit = long ? body * 1.13 + .5 : body * (G.kind === 'none' ? 1.3 : 1.09);
  /* the sleeves have to have been seen first: a sloping shoulder is as narrow as a body for a while */
  let begun = G.kind === 'none' ? Math.round(length * .25 / V) : 0;
  while (begun < length * .5 / V && begun > -1 && G.kind !== 'none' && run[begun] < Math.max(limit, body + 2)) begun++;
  const hidden = begun >= length * .5 / V;
  /* both sleeves folded in flat against the body: one plain shape, so the body is the middle part of it */
  if (hidden && long) { sure = false; usual = Math.min(usual, body * .76); }
  if (hidden) begun = Math.round(17 / V);
  if (sure) for (let i = begun; i <= n; i++) if (run[i] < limit && run[i] > body * .7) edge[i] = run[i];
  let first = edge.findIndex(e => e > 0);
  /* one good row is not a body yet */
  while (first > 0 && first < n - 5 && edge.slice(first, first + 5).some(e => e < 0)) { edge[first] = -1; first = edge.findIndex(e => e > 0); }
  const firm = first > 0 && edge.slice(first).filter(e => e > 0).length > 6, wide = firm ? edge[Math.min(n, first + 2)] * (hidden && !long && G.kind !== 'none' ? .8 : 1) : Math.min(usual, body), pit = Math.round(clamp(firm ? Math.min(first * V, deep) : deep, 15, length * .46) / V);
  const own = edge.map((e, i) => i >= pit && e > 0 ? 1 : 0), split = Float32Array.from(edge);
  /* the very last rows are only the curve of the hem. On their own they say nothing. */
  for (let i = Math.round(n * .95); i <= n; i++) if (own[i] && !own.slice(Math.round(n * .85), Math.round(n * .95)).some(Boolean)) { own[i] = 0; edge[i] = split[i] = -1; }
  /* the side of the body: straight between the rows that are sure */
  for (let i = pit, was = -1; i <= n; i++) if (own[i]) { const a = was < 0 ? wide : edge[was], from = was < 0 ? pit : was; for (let j = from; j < i; j++) if (!own[j]) edge[j] = mix(a, edge[i], (j - from) / (i - from)); was = i; }
  /* past the last sure row, a sleeve is touching the hem. The side carries on the way it was going. */
  const last = own.lastIndexOf(1);
  if (last < 0) edge.fill(wide, pit);
  else { const back = Math.max(first, last - 14), lean = last - back > 5 ? clamp((edge[last] - edge[back]) / (last - back), -.05, .2) : 0; for (let i = last + 1; i <= n; i++) { edge[i] = Math.min(edge[last] + lean * (i - last), run[i] > body * .7 ? run[i] : 99); if (i > last + 6 && run[i] && Math.abs(run[i] - edge[i]) < .8) own[i] = 1; } }
  /* where there is no gap to see, follow the darkest or sharpest line near where the side should be */
  for (let top = pit; top <= n && long; top++) {
    if (own[top]) continue;
    let end = top;
    while (end < n && !own[end + 1]) end++;
    if (end - top > 4) {
      const { width: w, data } = img, lum = (u, v) => { const x = Math.round(cx + s * u * k), y = Math.round(G.py(v)); if (x < 0 || x >= w || y < 0 || y >= img.height) return -1; const j = (y * w + x) * 4; return data[j + 3] > 150 ? data[j] * .3 + data[j + 1] * .59 + data[j + 2] * .11 : -1; };
      /* a sleeve can lie across the hip, so below a gap the line may wander further in */
      const q = 41, lowest = top > pit ? .6 : .82, at = (j, i) => edge[i] * mix(lowest, 1.14, j / (q - 1)), cost = [], back = [], rows = end - top + 1;
      for (let a = 0; a < rows; a++) {
        const i = a + top, line = new Float32Array(q), come = new Int8Array(q);
        for (let j = 0; j < q; j++) {
          const u = at(j, i), here = lum(u, i * V), l = lum(u - 1.1, i * V), r = lum(u + 1.1, i * V), level = Math.max(24, here);
          let c = here < 0 ? 0 : 1 - Math.min(1, Math.max(0, (l + r) / 2 - here) / level * 3 + Math.abs(l - r) / level * .8);
          c += Math.abs(u / edge[i] - 1) * (top > pit ? .5 : 1.1);
          if (!a) c += Math.abs(u - edge[i]);
          let best = a ? 1e9 : 0;
          if (a) for (let d = -1; d <= 1; d++) { const z = cost[a - 1][j + d] + Math.abs(d) * .25; if (z < best) { best = z; come[j] = d; } }
          line[j] = best + c;
        }
        cost.push(line); back.push(come);
      }
      let j = cost[rows - 1].indexOf(Math.min(...cost[rows - 1]));
      for (let a = rows - 1; a >= 0; a--) { split[a + top] = Math.min(at(j, a + top), run[a + top] || 99); j += back[a][j]; }
    }
    top = end;
  }
  for (let i = pit; i <= n; i++) if (split[i] < 0) split[i] = edge[i];
  const seam = Math.min(wide * .9, G.type === 'tank' ? 15 : 26), soft = Float32Array.from(edge);
  for (let i = pit; i <= n; i++) { let t = 0, m = 0; for (let d = -4; d <= 4; d++) if (i + d >= pit && i + d <= n) { t += edge[i + d]; m++; } soft[i] = t / m; }
  /* the seam of the shoulder, where the cloth starts at that distance from the middle */
  let y = from; const x = Math.round(G.px(s * seam, 0));
  while (y < O.bottom && !O.on(x, y)) y++;
  const shoulder = clamp((y - from) / k, .5, Math.min(pit * V - 9, 12));
  /* the line of the shoulder itself: how far down the cloth starts, centimetre by centimetre from the middle */
  const rim = Array.from({ length: Math.ceil(seam) + 1 }, (_, a) => { let y = from; const x = Math.round(G.px(s * Math.min(a, seam), 0)); while (y < from + shoulder * k && !O.on(x, y)) y++; return (y - from) / k; }), line = rim.map((v, a) => (rim[Math.max(0, a - 1)] + v * 2 + rim[Math.min(rim.length - 1, a + 1)]) / 4);
  return { shoulder, rim(a) { const i = clamp(a, 0, line.length - 1), j = Math.floor(i); return mix(line[j], line[Math.min(line.length - 1, j + 1)], i - j); }, pit: pit * V, seam, half: wide, firm, hidden, edge(v) {
    if (v <= shoulder) return seam;
    if (v < pit * V) return mix(seam, wide, (v - shoulder) / (pit * V - shoulder));
    const i = clamp(v / V, pit, n), a = Math.floor(i);
    return mix(soft[a], soft[Math.min(n, a + 1)], i - a);
  }, mine(v) { const i = clamp(Math.round(v / V), 0, n); return own[i] === 1; }, line(v) { const i = clamp(Math.round(v / V), 0, n); return i >= pit ? split[i] : this.edge(v); } };
}

/* everything the folds of the body need to know about a top, layer or coat */
function read(img, type) {
  const O = outline(img), from = collarRow(O, type), length = LENGTH[type] || 72;
  if (O.bottom - from < 24) return null;
  const k = (O.bottom - from) / length, tall = O.bottom - from;
  const ring = O.rows[Math.min(O.bottom, from + Math.round(tall * .025))], middle = (O.left + O.right) / 2;
  const neck = from > O.top || type === 'hoodie' ? middle : (ring[0] + ring[1]) / 2, hem = runAt(O, from + Math.round(tall * .95), middle);
  let cx = clamp(neck * .6 + middle * .4, O.w * .3, O.w * .7);
  if (hem && Math.abs((hem[0] + hem[1]) / 2 - neck) < 7 * k) cx = clamp(neck * .6 + (hem[0] + hem[1]) / 2 * .4, O.w * .3, O.w * .7);
  const G = { type, k, from, top: O.top, length, usual: length * (length > 90 ? .27 : slotOf(type) === 'outer' ? .4 : .375), px: (u, v) => cx + u * k, py: v => from + v * k, cx, width: img.width, height: img.height, sleeves: [null, null], kind: sleevesOf(type) };
  const sides = G.sides = [sideOf(img, O, G, -1), sideOf(img, O, G, 1)];
  G.half = (sides[0].half + sides[1].half) / 2;
  G.edge = (s, v) => sides[s < 0 ? 0 : 1].edge(v);
  if (G.kind !== 'none') for (const i of [0, 1]) {
    const s = i ? 1 : -1, P = [], step = Math.max(1, Math.round(k * .7)), d = sides[i];
    for (let y = from; y <= O.bottom; y += step) {
      const v = (y - from) / k;
      if (G.kind === 'short' && v > d.pit + 9) break;
      for (let x = s < 0 ? O.left : Math.round(cx); s < 0 ? x < cx : x <= O.right; x += step) { const u = (x - cx) / k; if (s * u - d.line(v) > (d.mine(v) ? .4 : 0) && O.on(x, y)) P.push([u, v]); }
    }
    G.sleeves[i] = sleeveOf(P, [s * mix(d.seam, d.half, .4), mix(d.shoulder, d.pit, .5)], s);
  }
  /* a sleeve folded away behind the back: borrow the other one, mirrored */
  const size = G.sleeves.map(S => S ? S.length : 0), much = Math.max(...size);
  for (const i of [0, 1]) if (G.borrow === undefined && G.sleeves[1 - i] && much > 12 && (size[i] < much * .8 || sides[i].hidden && !sides[1 - i].hidden)) { G.borrow = i; G.sleeves[i] = null; const own = sides[i].edge, other = sides[1 - i]; sides[i] = { ...sides[i], seam: other.seam, half: other.half, pit: other.pit, shoulder: Math.min(sides[i].shoulder, other.shoulder + 2), edge: v => sides[i].hidden ? other.edge(v) : Math.min(own(v), other.edge(v)), mine: () => 0, line(v) { return this.edge(v); } }; }
  G.front = slotOf(type) === 'outer' || type === 'blazer' || type === 'cardigan' ? frontOf(img, G) : { left: () => 0, right: () => 0, gap: 0 };
  return G;
}

/* ---------- the body ----------
   A pose in centimetres: 0,0 is between the shoulders, y runs down the spine, x to the viewer's right.
   arms: [viewer's left, viewer's right], each { shoulder, elbow, wrist }. */
const RATIO = { chest: .49, waist: .43, hip: .47 };
function standing(half = 18, hips = 55.5) {
  const arm = s => ({ shoulder: [s * half, 0], elbow: [s * (half + 6), 29], wrist: [s * (half + 8.2), 54] });
  const leg = s => ({ hip: [s * half * .53, hips], knee: [s * half * .52, hips + 42], ankle: [s * half * .51, hips + 80] });
  return { half, hips, out: [half + 4.2, half + 4.2], rim: [[-6.2, -2.5], [-6.2, -2.5]], armScale: [1, 1], legScale: [1, 1], chest: half * 2 * RATIO.chest, waist: half * 2 * RATIO.waist, hip: half * 2 * RATIO.hip, tilt: 0, sway: 0, hipTilt: 0, arms: [arm(-1), arm(1)], legs: [leg(-1), leg(1)] };
}
/* half the width of the body at this height, without the arms */
function girth(P, y) {
  const H = P.hips, pts = [[-3, (P.out[0] + P.out[1]) / 2 - 1.6], [H * .3, P.chest], [H * .68, P.waist], [H * 1.02, P.hip], [H * 1.5, P.hip * .98]];
  if (y <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (y <= pts[i][0]) return mix(pts[i - 1][1], pts[i][1], ramp(pts[i - 1][0], pts[i][0], y));
  return pts[4][1];
}

/* Cloth wider than the body goes round it. A chest is flat in front and turns away at the sides, so the middle of
   the cloth keeps its true size and nearly all of the turning happens near the edge. That is what keeps pockets and
   buttons in shape. x gives the place in the picture for a distance along the cloth, turn how far it faces away. */
function curve(cloth, seen) {
  if (cloth <= seen) { const k = seen / cloth; return { x: u => u * k, turn: u => clamp(u / cloth, -1, 1) * .9 }; }
  const r = Math.max(.6, seen / cloth), p = r < .8 ? r / (1 - r) : 4, deep = r < .8 ? 1 : (1 - r) * (p + 1), fit = seen / (cloth * (1 - deep / (p + 1)));
  return { x: u => { const t = Math.min(1, Math.abs(u) / cloth); return Math.sign(u) * cloth * (t - deep * t ** (p + 1) / (p + 1)) * fit; }, turn: u => { const t = Math.min(1, Math.abs(u) / cloth), d = 1 - deep * t ** p; return Math.sign(u) * Math.sqrt(1 - d * d); } };
}

/* the line of an arm, softened at the elbow, by distance from the shoulder */
function armLine({ shoulder: a, elbow: b, wrist: c }) {
  const up = Math.hypot(b[0] - a[0], b[1] - a[1]), low = Math.hypot(c[0] - b[0], c[1] - b[1]), d1 = [(b[0] - a[0]) / up, (b[1] - a[1]) / up], d2 = [(c[0] - b[0]) / low, (c[1] - b[1]) / low];
  const raw = s => s < up ? [a[0] + d1[0] * s, a[1] + d1[1] * s] : [b[0] + d2[0] * (s - up), b[1] + d2[1] * (s - up)];
  return { length: up + low, elbow: up, bend: Math.acos(clamp(d1[0] * d2[0] + d1[1] * d2[1], -1, 1)), at(s) {
    const t = ramp(up - 7, up + 7, s), x = mix(d1[0], d2[0], t), y = mix(d1[1], d2[1], t), L = Math.hypot(x, y) || 1;
    const p = raw(s), q = raw(s - 3), r = raw(s + 3), near = Math.max(0, 1 - Math.abs(s - up) / 7);
    return { x: mix(p[0], (q[0] + p[0] + r[0]) / 3, near), y: mix(p[1], (q[1] + p[1] + r[1]) / 3, near), dx: x / L, dy: y / L };
  } };
}

/* ---------- drawing ---------- */
/* A sheet of cloth is a grid of small squares. Each corner knows where it was on the flat picture and where it is
   now, and every pixel in between looks its colour up. */
function grid(box, step, place) {
  const [u0, v0, u1, v1] = box, nx = Math.max(1, Math.ceil((u1 - u0) / step)), ny = Math.max(1, Math.ceil((v1 - v0) / step)), n = (nx + 1) * (ny + 1);
  const M = { nx, ny, u: new Float32Array(n), v: new Float32Array(n), x: new Float32Array(n), y: new Float32Array(n), turn: new Float32Array(n), dark: new Float32Array(n) };
  for (let j = 0, i = 0; j <= ny; j++) for (let q = 0; q <= nx; q++, i++) {
    const u = mix(u0, u1, q / nx), v = mix(v0, v1, j / ny), p = place(u, v);
    M.u[i] = u; M.v[i] = v; M.x[i] = p.x; M.y[i] = p.y; M.turn[i] = p.turn || 0; M.dark[i] = p.dark || 0;
    if (p.free) (M.free = M.free || []).push(i);
  }
  /* cloth between two parts that are held in place settles evenly between them */
  if (M.free) for (let k = 0; k < 40; k++) for (const i of M.free) {
    const q = i % (nx + 1), j = (i - q) / (nx + 1);
    if (!q || !j || q === nx || j === ny) continue;
    M.x[i] = (M.x[i - 1] + M.x[i + 1] + M.x[i - nx - 1] + M.x[i + nx + 1]) / 4;
    M.y[i] = (M.y[i - 1] + M.y[i + 1] + M.y[i - nx - 1] + M.y[i + nx + 1]) / 4;
  }
  return M;
}
/* out: { width, height, data } RGBA. to(x, y): centimetres to pixels. part(u, v): how much of the cloth there is
   drawn, 0 to 1. light: how strongly the turn of the cloth shades it. */
function paint(out, img, G, M, to, part, light = 1) {
  const { width: W, height: H, data: O } = out, { width: w, height: h, data: D } = img, { nx, ny } = M, n = (nx + 1) * (ny + 1);
  const X = new Float32Array(n), Y = new Float32Array(n), Sx = new Float32Array(n), Sy = new Float32Array(n);
  for (let i = 0; i < n; i++) { const p = to(M.x[i], M.y[i]); X[i] = p[0]; Y[i] = p[1]; Sx[i] = G.px(M.u[i], M.v[i]); Sy[i] = G.py(M.v[i]); }
  const tri = (a, b, c) => {
    const x0 = Math.max(0, Math.floor(Math.min(X[a], X[b], X[c]))), x1 = Math.min(W - 1, Math.ceil(Math.max(X[a], X[b], X[c]))), y0 = Math.max(0, Math.floor(Math.min(Y[a], Y[b], Y[c]))), y1 = Math.min(H - 1, Math.ceil(Math.max(Y[a], Y[b], Y[c])));
    const det = (Y[b] - Y[c]) * (X[a] - X[c]) + (X[c] - X[b]) * (Y[a] - Y[c]);
    if (Math.abs(det) < 1e-6 || x1 < x0 || y1 < y0) return;
    const e = -1e-4;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + .5, py = y + .5, p = ((Y[b] - Y[c]) * (px - X[c]) + (X[c] - X[b]) * (py - Y[c])) / det, q = ((Y[c] - Y[a]) * (px - X[c]) + (X[a] - X[c]) * (py - Y[c])) / det, r = 1 - p - q;
      if (p < e || q < e || r < e) continue;
      const sx = p * Sx[a] + q * Sx[b] + r * Sx[c] - .5, sy = p * Sy[a] + q * Sy[b] + r * Sy[c] - .5, ix = Math.floor(sx), iy = Math.floor(sy);
      if (ix < 0 || iy < 0 || ix >= w - 1 || iy >= h - 1) continue;
      const fx = sx - ix, fy = sy - iy, s = (iy * w + ix) * 4, k0 = (1 - fx) * (1 - fy) * D[s + 3], k1 = fx * (1 - fy) * D[s + 7], k2 = (1 - fx) * fy * D[s + w * 4 + 3], k3 = fx * fy * D[s + w * 4 + 7], al = k0 + k1 + k2 + k3;
      if (al < 3) continue;
      const use = part(p * M.u[a] + q * M.u[b] + r * M.u[c], p * M.v[a] + q * M.v[b] + r * M.v[c]);
      if (use <= 0) continue;
      const A = al / 255 * use, t = p * M.turn[a] + q * M.turn[b] + r * M.turn[c], f = 1 - light * (.36 * t * t * t * t + .12 * t * t + .07 * t) - (p * M.dark[a] + q * M.dark[b] + r * M.dark[c]);
      const o = (y * W + x) * 4, was = O[o + 3] / 255 * (1 - A), all = A + was;
      for (let c2 = 0; c2 < 3; c2++) { const v = (k0 * D[s + c2] + k1 * D[s + 4 + c2] + k2 * D[s + w * 4 + c2] + k3 * D[s + w * 4 + 4 + c2]) / al * f; O[o + c2] = (v * A + O[o + c2] * was) / all; }
      O[o + 3] = all * 255;
    }
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; tri(a, a + 1, a + nx + 1); tri(a + 1, a + nx + 2, a + nx + 1); }
}

/* ---------- a top, a layer or a coat on a body ----------
   opt: open, whether the front hangs open. under: another layer lies over this one, so its sleeves are hidden.
   Returns the sheets in the order they are drawn. */
/* how far out it sits at each height. within: the same, for a piece worn over it, which it has to stay inside */
function girdle(G, P, within) {
  const ease = EASE[slotOf(G.type)], slack = clamp(G.half - 1.3 * P.chest, 0, 9) * .5, chest = P.chest + ease + slack, H = P.hips;
  return y => {
    const body = girth(P, y) + ease, own = y < H * .3 ? mix(body, Math.max(body, chest), ramp(-2, H * .3, y)) : Math.max(body, chest * mix(1, .93, ramp(H * .3, H * .72, y)));
    return within ? Math.min(own, within(y) - .5) : own;
  };
}
/* a hem goes round the body, so its middle hangs lower than its sides */
const bow = (P, y, turn) => 1.7 * ramp(8, P.hips, y) * (1 - turn * turn);
/* opt.cut: how far down the body the cloth is drawn, for a shirt tucked in */
function upper(G, P, opt = {}) {
  const ease = EASE[slotOf(G.type)], stand = STAND[G.type] || 0, top = P.rim[0][0] + .1 - stand, sheets = [], feather = .35, seen = girdle(G, P, opt.within);
  /* the cloth is flat on a table, the shoulders it goes over are not: bring its shoulder line to theirs */
  /* from the neck down to the end of the shoulder, then over the edge of it */
  const ridge = (i, f) => f < .8 ? mix(...P.rim[i], clamp((f - .26) / .54, 0, 1)) : P.rim[i][1] + 2.1 * ((f - .8) / .2) ** 2;
  const lift = (d, a, i) => ramp(5, 10, a) * (ridge(i, a / d.seam) - ease * .6 - top - d.rim(a));
  const body = (u, v, shift = 0, flat = false, d = G.sides[u < 0 ? 0 : 1]) => {
    const s = u < 0 ? -1 : 1, edge = G.edge(s, v), a = Math.abs(u), y0 = top + v;
    const y = y0 + lift(d, Math.min(a, edge), s < 0 ? 0 : 1) * (1 - ramp(d.shoulder, d.pit, v));
    const reach = v < d.pit ? mix(P.out[s < 0 ? 0 : 1] - 2.4 + ease * .5, seen(top + d.pit), ramp(d.shoulder, d.pit, v)) : seen(y), C = curve(edge, reach);
    /* opening or closing slides the front round the body. Closing pulls it in, and only the side gives. */
    const inner = Math.min(a, edge), side = 1 - ramp(.5, 1, inner / edge), q = s * inner + shift * (shift * s < 0 ? side : mix(side, 1, ramp(d.shoulder + 3, d.pit + 4, v))), x = C.x(q) + s * Math.min(a - inner, flat ? .3 : 99) * .8;
    return { x: x + P.sway * ramp(0, P.hips, y), y: y + x * mix(P.tilt, P.hipTilt || 0, ramp(4, P.hips, y)) + bow(P, y, C.turn(q)), turn: C.turn(q) * (G.kind === 'none' ? 1 : mix(.35, 1, ramp(d.pit * .5, d.pit + 10, v))) };
  };
  /* the sleeve, along its own arm, joined to the body of the garment at the armhole */
  const sleeve = i => {
    const from = G.borrow === i ? 1 - i : i, S = G.sleeves[from], arm = P.arms && P.arms[i];
    if (!S || !arm) return null;
    const s0 = i ? 1 : -1, flip = from === i ? 1 : -1, f0 = s0 * flip, d = G.sides[from], onBody = (u, v) => body(u * flip, v, 0, false, d), root = onBody(S.line[0][0], S.line[0][1]), thick = P.armScale[i], A = armLine({ shoulder: [s0 * Math.max(s0 * mix(root.x, arm.shoulder[0], .35), P.out[i] - 5.3 * thick + .6), root.y], elbow: arm.elbow, wrist: arm.wrist }), flat = S.length;
    /* a long sleeve ends at the wrist, whatever the picture says. A short one keeps its own length. */
    const want = G.kind === 'long' ? clamp(A.length + 1.8, flat * .7, flat * 1.6) : Math.min(flat, A.length * .5), stretch = want / flat, m = thick * P.half / 18;
    const armHalf = t => ARM(t, A) * m;
    const ax = f0 * d.seam, ay = d.shoulder, bx = f0 * d.half, by = d.pit, L2 = (bx - ax) ** 2 + (by - ay) ** 2;
        const place = (u, v) => {
      const [s, t] = along(S, u, v), q = s * stretch, a = A.at(q), half = halfAt(S, s, t), room = clamp(half * .72, armHalf(q) + ease * .7, armHalf(q) + 2.2 + ease), C = curve(half, Math.min(t > 0 ? mix(5 * m + ease * .5, room, ramp(1, 20, q)) : room, half * 1.7));
      const n = [a.dy * s0, -a.dx * s0], o = C.x(t), B = onBody(u, v), e = clamp(((u - ax) * (bx - ax) + (v - ay) * (by - ay)) / L2, 0, 1), w = f0 * (u - ax - (bx - ax) * e) <= 0 && v <= by ? 0 : ramp(0, mix(15, 8, ramp(-.5, .9, t / half)), Math.hypot(u - ax - (bx - ax) * e, v - ay - (by - ay) * e));
      const crease = A.bend > .25 ? .1 * Math.min(1, A.bend) * Math.exp(-(((q - A.elbow) / 3.2) ** 2)) * ramp(-.2, -.9, t / half) : 0;
      return { x: mix(B.x, a.x + n[0] * o, w), y: mix(B.y, a.y + n[1] * o, w), turn: mix(B.turn, C.turn(t) * s0, w), dark: crease, free: w > .02 && w < .97 };
    };
    return { S, place, side: from };
  };
  const hole = opt.hole === false ? null : HOLE[G.type], under = (u, v) => { /* the neck comes through here */
    if (!hole) return 1;
    const [w, deep] = hole, lip = stand > 0 ? Math.max(0, stand - .5) : 0, dy = (v - lip * .2) / (deep + lip * .5), r = Math.hypot(u / w, Math.max(0, dy));
    return ramp(.95, 1.03, r);
  };
  const cut = opt.hole === 'photo' ? () => 1 : under;
  const below = opt.cut === undefined ? 1e9 : opt.cut - top;
  /* on a photo the real neck goes in this hole, in front of the back of the collar */
  if (opt.hole === 'photo' && hole && !opt.open) { const H = hole, lip = stand > 0 ? Math.max(0, stand - .5) : 0; sheets.neck = { M: grid([-H[0] - 2, -2, H[0] + 2, H[1] + lip + 3], 1.2, (u, v) => body(u, v, 0, true)), part: (u, v) => 1 - under(u, v), name: 'neck' }; }
  const inBody = (u, v) => { const s = u < 0 ? -1 : 1, e = Math.max(G.sides[s < 0 ? 0 : 1].line(v), G.edge(s, v)) + .3; return v > below || opt.under && v < G.sides[0].pit && Math.abs(u) > 8.5 + v * .45 ? 0 : G.kind === 'none' ? 1 : 1 - ramp(e, e + feather * 3, Math.abs(u)); };
  const box = [-G.half - 6, -1.5, G.half + 6, G.length + 2];
  if (G.kind === 'none') { box[0] -= 6; box[2] += 6; }
  if (opt.open) {
    const gap = v => 3.2 + 3.4 * ramp(0, 16, v) + 2.2 * ramp(G.length * .55, G.length, v);
    for (const s of [-1, 1]) {
      const line = s < 0 ? G.front.left : G.front.right;
      sheets.push({ M: grid(box, 2.2, (u, v) => { const p = body(u, v, s * gap(v) - (s < 0 ? Math.min(0, line(v)) : Math.max(0, line(v))), true); return { ...p, dark: .16 * (1 - ramp(0, 2.2, s * (u - line(v)))) }; }), part: (u, v) => inBody(u, v) * ramp(-feather, feather, s * (u - line(v))), name: 'body' });
    }
  } else if (G.front.gap > 2) {
    /* photographed open, worn closed: the two edges meet and the strip of lining goes */
    for (const s of [1, -1]) { const line = s < 0 ? G.front.left : G.front.right; sheets.push({ M: grid(box, 2.2, (u, v) => body(u, v, -line(v) + (s < 0 ? .5 : -.5), true)), part: (u, v) => inBody(u, v) * cut(u - line(v), v) * ramp(-feather, feather, s * (u - line(v))), name: 'body' }); }
  } else sheets.push({ M: grid(box, 2.2, (u, v) => body(u, v, 0, true)), part: (u, v) => inBody(u, v) * cut(u, v), name: 'body' });
  if (!opt.under) for (const i of [0, 1]) {
    const S = sleeve(i);
    if (!S) continue;
    const s = S.side ? 1 : -1;
    const xs = S.S.line.map(p => p[0]), ys = S.S.line.map(p => p[1]), m = Math.max(...S.S.in, ...S.S.out) + 5;
    sheets.push({ M: grid([Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) + m, Math.max(...ys) + m], 1.9, S.place), part: (u, v) => { const Q = G.sides[S.side], over = s * u - Q.line(v) + (Q.mine(v) ? -.3 : v < Q.pit ? 1.3 : .3); if (s * u <= 0 || over <= 0) return 0; const [q, t] = along(S.S, u, v); return ramp(0, feather, over) * (1 - ramp(1.2, 1.5, Math.abs(t) / halfAt(S.S, q, t))); }, name: 'sleeve' });
  }
  return sheets;
}

/* ---------- trousers and shorts ---------- */
/* Photographed with the legs spread or together. Finds the fork, then the middle and width of each leg. */
function readLower(img, type) {
  const O = outline(img), length = LENGTH[type] || 103, tall = O.bottom - O.top;
  if (tall < 24) return null;
  const k = tall / length, short = length < 60, band = O.rows[O.top + Math.round(tall * .03)], cx = (band[0] + band[1]) / 2, V = .5, n = Math.floor(length / V);
  const gaps = [];
  let fork = n, missed = 0;
  for (let i = n; i > n * .15; i--) {
    const y = Math.min(O.bottom, Math.round(O.top + i * V * k)), [l, r] = O.rows[y];
    let best = null, from = -1;
    for (let x = l; l >= 0 && x <= r + 1; x++) {
      const hole = x <= r && !O.on(x, y);
      if (hole && from < 0) from = x;
      if (hole || from < 0) continue;
      if (Math.abs((x + from) / 2 - cx) < O.w * .22 && x - from > 1 && (!best || x - from > best[1] - best[0])) best = [from, x];
      from = -1;
    }
    if (best) { gaps[i] = best; fork = i; missed = 0; } else if (++missed > n * .04 && i < n * .8) break;
  }
  /* legs that never come apart in the picture still have a fork on a body */
  const rise = clamp(fork * V, short ? 24 : 25, short ? 33 : 34), legs = [-1, 1].map(s => {
    const mid = new Float32Array(n + 1), half = new Float32Array(n + 1);
    let hold = cx;
    for (let i = 0; i <= n; i++) {
      const y = Math.min(O.bottom, Math.round(O.top + i * V * k)), [l, r] = O.rows[y], g = gaps[i];
      if (g) hold = (g[0] + g[1]) / 2;
      const inner = g ? (s < 0 ? g[0] : g[1]) : i < fork ? cx : hold, outer = l < 0 ? inner + s * 8 * k : s < 0 ? l : r;
      mid[i] = ((inner + outer) / 2 - cx) / k; half[i] = Math.max(2, Math.abs(outer - inner) / 2 / k);
    }
    const soft = a => a.map((_, i) => { let t = 0, m = 0; for (let d = -3; d <= 3; d++) if (a[i + d] !== undefined) { t += a[i + d]; m++; } return t / m; });
    return { mid: soft(mid), half: soft(half) };
  });
  const split = new Float32Array(n + 1);
  let at = 0;
  for (let i = 0; i <= n; i++) { if (gaps[i]) at = ((gaps[i][0] + gaps[i][1]) / 2 - cx) / k; split[i] = at; }
  /* the corners of a hem are rounded in a picture, and would be pulled out into points */
  const look = (a, v) => { const i = clamp(v / V, n * .02, n * .965), j = Math.floor(i); return mix(a[j], a[Math.min(n, j + 1)], i - j); };
  return { type, k, from: O.top, length, short, rise, cx, px: u => cx + u * k, py: v => O.top + v * k, split: v => look(split, v), leg: (s, v) => { const L = legs[s < 0 ? 0 : 1]; return [look(L.mid, v), look(L.half, v)]; } };
}
/* waist: how far above the hips the waistband sits */
function lower(G, P, { waist = 13 } = {}) {
  const H = P.hips, top = H - waist, sheets = [], long = !G.short;
  for (const s of [-1, 1]) {
    const L = P.legs[s < 0 ? 0 : 1], m = P.legScale[s < 0 ? 0 : 1], A = armLine({ shoulder: L.hip, elbow: L.knee, wrist: L.ankle }), down = top + G.rise, crotch = down - H;
    /* long legs end at the shoe; shorts keep their own length */
    const reach = A.length + 4 - crotch, stretch = long ? reach / (G.length - G.rise) : 1;
    const legHalf = q => LEG(Math.max(0, q), A) * m;
    const place = (u, v) => {
      const [mid, half] = G.leg(s, v), y = top + v, q = crotch + Math.max(-8, v - G.rise) * stretch, edge = Math.abs(mid) + half;
      const seen = Math.max(girth(P, y), v > 8 ? P.hip * ramp(0, 12, v) : 0) + .9, C = curve(edge, seen), w = ramp(G.rise - 2, G.rise + 20, v);
      const px = C.x(clamp(u, -edge, edge)), sway = P.sway * ramp(0, H, Math.min(H, y)) + (y > H ? P.sway : 0);
      const B = { x: px + sway, y: y + px * (P.hipTilt || 0) + bow(P, y, C.turn(u)) * .35 * (1 - ramp(6, G.rise, v)), turn: C.turn(u) };
      if (!w) return B;
      const a = A.at(q), fit = legHalf(q) + .7, room = clamp(half * .84, fit, fit + (long ? 4 : 4.6)), D = curve(half, room), t = clamp(u - mid, -half, half), o = D.x(t);
      return { x: mix(B.x, a.x + a.dy * o, w), y: mix(B.y, a.y - a.dx * o, w), turn: mix(B.turn, D.turn(t), w), dark: .1 * Math.exp(-(((q - A.elbow - 1) / 4) ** 2)) * Math.min(1, A.bend * 2) };
    };
    const edgeMax = Math.max(...[.1, .3, .5, .7, .9, 1].map(f => { const [c, h] = G.leg(s, G.length * f); return Math.abs(c) + h; })) + 4;
    sheets.push({ M: grid(s < 0 ? [-edgeMax, -1.5, 8, G.length + 2] : [-8, -1.5, edgeMax, G.length + 2], 2.4, place), part: (u, v) => s * (u - G.split(v)) >= -.02 ? 1 : 0, name: 'leg' });
  }
  return sheets;
}

/* ---------- from a photo, or the mannequin, to a pose ----------
   P is in pixels: shoulders, hips and ankles are always there, each [viewer's left, viewer's right]. Arms and knees
   are there when they could be seen. Older saved photos have none, and get arms that hang straight down.
   size, if it is known, comes from sizeUp() below. */
const between = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function pose(P) {
  const S = between(...P.shoulders), H = between(...P.hips), A = between(...P.ankles), cm = (gap(S, H) + gap(H, A)) / 135.5;
  const at = p => [(p.x - S.x) / cm, (p.y - S.y) / cm], half = clamp(gap(...P.shoulders) / 2 / cm, 13.5, 23), hips = (H.y - S.y) / cm, D = standing(half, hips);
  const lean = ([a, b], most) => clamp((b.y - a.y) / (b.x - a.x || 1), -most, most), spread = clamp(gap(...P.hips) / cm / (half * 1.056), .84, 1.18);
  D.tilt = lean(P.shoulders, .3); D.hipTilt = lean(P.hips, .2); D.sway = (H.x - S.x) / cm; D.waist *= spread; D.hip *= spread;
  /* the real size of this body, when it has been measured. Everything else is a guess from the shoulders. */
  const size = P.size || {};
  for (const k of ['chest', 'waist', 'hip']) if (size[k]) D[k] = clamp(size[k] / cm, D[k] * .9, D[k] * 1.55);
  D.out = [0, 1].map(i => size.out && size.out[i] ? clamp(size.out[i] / cm, half + 2, half + 9.5) : half + 4.2);
  const neck = size.rim ? clamp((size.rim[0][0] + size.rim[1][0]) / 2 / cm, -11, -5) : -6.2;
  D.rim = [0, 1].map(i => [neck, size.rim ? clamp(size.rim[i][1] / cm, Math.max(-8.5, neck + 1.4), 0) : -2.5]);
  D.armScale = [0, 1].map(i => size.arm ? clamp(size.arm[i] || 1, .8, 1.6) : 1);
  D.legScale = [0, 1].map(i => size.leg ? clamp(size.leg[i] || 1, .85, 1.7) : 1);
  const rest = D.arms.map((a, i) => { const from = at(P.shoulders[i]); return { shoulder: from, elbow: [from[0] + a.elbow[0] - a.shoulder[0], from[1] + a.elbow[1]], wrist: [from[0] + a.wrist[0] - a.shoulder[0], from[1] + a.wrist[1]] }; });
  D.arms = rest.map((r, i) => P.arms && P.arms[i] && P.arms[i].elbow && P.arms[i].wrist ? { shoulder: r.shoulder, elbow: at(P.arms[i].elbow), wrist: at(P.arms[i].wrist) } : r);
  D.legs = P.hips.map((h, i) => { const hip = at(h), ankle = at(P.ankles[i]); return { hip, knee: P.knees && P.knees[i] ? at(P.knees[i]) : [mix(hip[0], ankle[0], .52), mix(hip[1], ankle[1], .525)], ankle }; });
  D.cm = cm; D.to = (x, y) => [S.x + x * cm, S.y + y * cm]; D.from = at;
  return D;
}

/* How big this body really is, clothes and all, from its outline. on(x, y) says whether a pixel is the person.
   Widths are in pixels; arms and legs are a share of the usual thickness. */
const ARM = (q, A) => mix(mix(6, 4.9, ramp(0, A.elbow, q)), 3.4, ramp(A.elbow, A.length, q)), LEG = (q, A) => q < A.elbow ? mix(8.8, 6, ramp(0, A.elbow, q)) : mix(6, 4.4, ramp(A.elbow, A.length, q));
function sizeUp(points, on) {
  const P = pose({ ...points, size: null }), { cm, half, hips } = P, mid = a => { a.sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0; }, yes = (x, y) => { const p = P.to(x, y); return on(p[0], p[1]); };
  const walk = (x, y, dx, dy, most, stop) => { let d = 0; while (d < most && yes(x + dx * d, y + dy * d) && !(stop && stop(x + dx * d, y + dy * d))) d += .4; return d; };
  const arms = P.arms.map(a => [a, armLine(a)]), nearArm = (i, x, y) => { const a = arms[i][0], far = ([ax, ay], [bx, by]) => { const ux = bx - ax, uy = by - ay, t = clamp(((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1), 0, 1); return Math.hypot(x - ax - ux * t, y - ay - uy * t); }; return Math.min(far(a.shoulder, a.elbow), far(a.elbow, a.wrist)) < 4.4; }, out = {};
  for (const [k, at] of [['chest', hips * .3], ['waist', hips * .68], ['hip', hips * 1.02]]) {
    const w = [];
    for (let d = -3; d <= 3; d++) for (const s of [-1, 1]) { const y = at + d, c = P.sway * clamp(y / hips, 0, 1), u = walk(c, y, s, 0, 36, x => s * (x - c) > 6 && nearArm(s < 0 ? 0 : 1, x, y)); if (u > 5) w.push(u); }
    out[k] = mid(w) * cm;
  }
  out.out = [-1, 1].map(s => { const w = []; for (let y = 2.5; y <= 7; y += .9) { const a = half * .8, u = walk(s * a, y, s, 0, 20); if (u > 1) w.push(a + u); } return mid(w) * cm; });
  /* the top of the shoulder by the neck, and at its end. Hair over the shoulder hides it, and then the usual is used. */
  out.rim = [-1, 1].map(s => [.42, .96].map((f, n) => {
    const w = [];
    for (let d = -.06; d <= .061; d += .03) { const x = s * half * (f + d), y0 = 3 + P.tilt * x, y = 3 - walk(x, y0, 0, -1, 18); if (y > (n ? -10 : -14) && y < 2) w.push(y); }
    return (w.length ? mid(w) : n ? -2.5 : -6.2) * cm;
  }));
  out.arm = arms.map(([, A], i) => { const s = i ? 1 : -1, w = []; for (const f of [.2, .3, .4, .55, .7]) { const q = A.length * f, p = A.at(q); w.push(walk(p.x, p.y, p.dy * s, -p.dx * s, 12) / ARM(q, A)); } return mid(w); });
  out.leg = P.legs.map((l, i) => { const A = armLine({ shoulder: l.hip, elbow: l.knee, wrist: l.ankle }), s = i ? 1 : -1, w = []; for (const f of [.3, .42, .55, .7, .82]) { const q = A.length * f, p = A.at(q); w.push(walk(p.x, p.y, p.dy * s, -p.dx * s, 18) / LEG(q, A)); } return mid(w); });
  return out;
}

/* ---------- a belt ---------- */
function belt(color, P, waist = 13) {
  const w = 72, h = 10, data = new Uint8ClampedArray(w * h * 4), n = parseInt(String(color).slice(1), 16) || 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, u = (x + .5) / w * 2 - 1, buckle = Math.abs(u) < .12 && !(Math.abs(u) < .075 && y > 2 && y < 7), lift = y < 2 ? 1.18 : y > 7 ? .8 : 1;
    const c = buckle ? [205, 199, 184] : [n >> 16, n >> 8 & 255, n & 255].map(v => v * lift);
    data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = y && y < h - 1 ? 255 : 120;
  }
  const y0 = P.hips - waist + .6, seen = girth(P, y0 + 2) + 1.1, img = { width: w, height: h, data }, G = { px: u => (u + 1) / 2 * w, py: v => v * h };
  const M = grid([-1, 0, 1, 1], .12, (u, v) => { const x = Math.sin(u * 1.45) / Math.sin(1.45) * seen, y = y0 + v * 3.3; return { x: x + P.sway * ramp(0, P.hips, y), y: y + x * P.hipTilt + bow(P, y, u) * .35, turn: Math.sin(u * 1.45) }; });
  return { img, G, sheets: [{ M, part: () => 1, name: 'belt' }] };
}

/* ---------- a whole outfit ----------
   worn: { top, mid, outer, bottom }, each { img, G, type }, and belt as a colour. Gives back what to draw, in order.
   opt: tuck, and whether the coat and the layer hang open. */
function plan(worn, P, { tuck, open, midOpen, neck = true } = {}) {
  const { top, mid, outer, bottom } = worn, steps = [], over = k => k === 'top' ? mid || outer : k === 'mid' ? outer : null, hides = k => { for (let n = over(k); n; n = n === mid ? outer : null) if (n.G.kind !== 'none') return true; return false; };
  const inside = k => { const o = over(k); return o && girdle(o.G, P, inside(o === mid ? 'mid' : 'outer')); };
  const put = (slot, sheets) => sheets.length && steps.push({ slot, img: worn[slot].img, G: worn[slot].G, sheets, neck: sheets.neck });
  const sheetsOf = (k, more) => upper(worn[k].G, P, { within: inside(k) || undefined, under: hides(k), hole: neck, ...more });
  if (top && tuck && bottom) {
    const all = sheetsOf('top', { cut: P.hips - 13 + 3 }), chest = all.filter(s => s.name !== 'sleeve');
    chest.neck = all.neck;
    put('top', chest);
    put('bottom', lower(bottom.G, P));
    if (worn.belt) steps.push({ slot: 'belt', ...belt(worn.belt, P) });
    put('top', all.filter(s => s.name === 'sleeve'));
  } else {
    if (bottom) put('bottom', lower(bottom.G, P));
    if (top) put('top', sheetsOf('top'));
  }
  if (mid) put('mid', sheetsOf('mid', { open: midOpen }));
  if (outer) put('outer', sheetsOf('outer', { open }));
  return steps;
}
/* the box a step covers, in pixels, kept inside w by h */
function boxOf(step, to, w, h) {
  let l = 1e9, t = 1e9, r = -1e9, b = -1e9;
  for (const { M } of step.sheets) for (let i = 0; i < M.x.length; i++) { const [x, y] = to(M.x[i], M.y[i]); if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; }
  l = clamp(Math.floor(l) - 1, 0, w); t = clamp(Math.floor(t) - 1, 0, h); r = clamp(Math.ceil(r) + 1, 0, w); b = clamp(Math.ceil(b) + 1, 0, h);
  return { x: l, y: t, width: r - l, height: b - t };
}
/* scraps that are joined to nothing: a thread, a bit of the floor left in the picture */
function tidy(out) {
  const { width: w, height: h, data } = out, n = w * h, seen = new Uint8Array(n), stack = new Int32Array(n), parts = [];
  for (let i = 0; i < n; i++) {
    if (seen[i] || data[i * 4 + 3] < 40) continue;
    let top = 0, size = 0; const from = i;
    stack[top++] = i; seen[i] = 1;
    while (top) { const p = stack[--top], x = p % w; size++; for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < n && !seen[q] && data[q * 4 + 3] >= 40) { seen[q] = 1; stack[top++] = q; } }
    parts.push([size, from]);
  }
  const most = Math.max(0, ...parts.map(p => p[0]));
  for (const [size, from] of parts) if (size < most * .012) { let top = 0; stack[top++] = from; data[from * 4 + 3] = 0; while (top) { const p = stack[--top], x = p % w; for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < n && data[q * 4 + 3] >= 40) { data[q * 4 + 3] = 0; stack[top++] = q; } } }
  return out;
}
/* one step drawn on its own, clear background */
function layer(step, to, w, h, light) {
  const B = boxOf(step, to, w, h);
  if (B.width < 1 || B.height < 1) return null;
  const out = { ...B, data: new Uint8ClampedArray(B.width * B.height * 4) }, here = (x, y) => { const p = to(x, y); return [p[0] - B.x, p[1] - B.y]; };
  for (const s of step.sheets) paint(out, step.img, step.G, s.M, here, s.part, light);
  return tidy(out);
}

const Drape = { LENGTH, read, readLower, outline, upper, lower, girdle, pose, sizeUp, ARM, LEG, plan, belt, layer, boxOf, standing, girth, curve, armLine, along, grid, paint, sleevesOf, slotOf, clamp, mix, ramp, quantile };
if (typeof module !== 'undefined' && module.exports) module.exports = Drape;
root.Drape = Drape;
})(typeof self !== 'undefined' ? self : globalThis);
