/* Hangs flat garment pictures on a figure. Everything is worked out in centimetres on a body 180 cm tall, so a
   shirt, a coat and a shoe are the right size next to each other. The mannequin and a photo of you are dressed by
   the same code: to it, both are six points (shoulders, hips, ankles). */
(function (root) {
'use strict';

/* how long each kind of garment really is, collar or waistband to hem, in centimetres */
const LENGTH = {
  tee: 71, tank: 70, longsleeve: 72, henley: 72, polo: 72, oxford: 78, flannel: 76,
  sweater: 69, quarterzip: 70, hoodie: 69, cardigan: 70, blazer: 75,
  denimjacket: 63, bomber: 65, fieldjacket: 78, puffer: 67, vest: 64, shell: 73, parka: 74, overcoat: 104,
  jeans: 103, chinos: 103, trousers: 104, joggers: 101, cargo: 103, shorts: 54, gymshorts: 50,
};
const WORN_OVER = new Set(['top', 'mid', 'outer']);
const TONE = { light: '#efe9de', mid: '#cfc6b6', dark: '#a79c8a' };
const PIXELS = 720, KEEP = 24;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const middle = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const slotOf = item => Engine.TYPES[item.type].slot;
const isShort = item => LENGTH[item.type] < 60;

function make(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
const pen = c => c.getContext('2d', { willReadFrequently: true });

/* ---------- reading a garment picture ---------- */
/* The picture carries a soft shadow made for a white page. Take it off: the figure casts its own. */
function bare(src) {
  const k = Math.min(1, PIXELS / Math.max(src.width, src.height)), c = make(src.width * k, src.height * k), g = pen(c);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  const I = g.getImageData(0, 0, c.width, c.height), a = I.data;
  for (let i = 3; i < a.length; i += 4) a[i] = 255 * smooth(165, 245, a[i]);
  g.putImageData(I, 0, 0);
  return c;
}

/* where the cloth is: its box, and the first and last pixel of every row ([-1, -1] when a row is empty) */
function measure(c) {
  const { width: w, height: h } = c, a = pen(c).getImageData(0, 0, w, h).data, rows = [];
  const on = (x, y) => a[(y * w + x) * 4 + 3] > 205;
  let top = -1, bottom = 0, left = w, right = 0;
  for (let y = 0; y < h; y++) {
    let l = -1, r = -1;
    for (let x = 0; x < w; x++) if (on(x, y)) { if (l < 0) l = x; r = x; }
    rows.push([l, r]);
    if (r - l <= w * .05) continue;
    if (top < 0) top = y;
    bottom = y;
    left = Math.min(left, l);
    right = Math.max(right, r);
  }
  return { w, h, top: Math.max(0, top), bottom, left, right, rows, on };
}

/* ---------- trousers and shorts ----------
   They are photographed with the legs spread. Find the fork, then swing each leg in until it hangs. */
function gapIn(M, y, centre) {
  const [l, r] = M.rows[y];
  let best = null, from = -1;
  for (let x = l; x <= r + 1; x++) {
    const hole = x <= r && !M.on(x, y);
    if (hole && from < 0) from = x;
    if (hole || from < 0) continue;
    const near = Math.abs((x + from) / 2 - centre) < M.w * .22;
    if (near && x - from > 1 && (!best || x - from > best[1] - best[0])) best = [from, x];
    from = -1;
  }
  return best;
}
function findFork(M) {
  const tall = M.bottom - M.top, waist = M.rows[M.top + Math.round(tall * .03)], centre = (waist[0] + waist[1]) / 2, gaps = [];
  let fork = M.bottom, missed = 0;
  for (let y = M.bottom; y > M.top + tall * .15; y--) {
    if (M.rows[y][0] < 0) continue;
    const gap = gapIn(M, y, centre);
    if (gap) { gaps[y] = gap; fork = y; missed = 0; } else if (++missed > tall * .03 && y < M.bottom - tall * .2) break;
  }
  return { tall, waist, centre, gaps, fork };
}
/* shorts, or legs with no clear gap: bring the hem in to a little over the waist */
function narrowHem(im, M, { tall, waist, centre }) {
  const hem = M.rows[M.bottom - Math.round(tall * .06)], k = Math.min(1, (waist[1] - waist[0]) * 1.24 / Math.max(1, hem[1] - hem[0]));
  if (k > .97) return { c: im, cx: centre, M };
  const c = make(M.w, M.h), g = c.getContext('2d');
  for (let y = 0; y < M.h; y++) {
    const f = 1 + (k - 1) * clamp((y - M.top) / tall, 0, 1);
    g.drawImage(im, 0, y, M.w, 1, centre - centre * f, y, M.w * f, 1.5);
  }
  return { c, cx: centre, M };
}
function hangLegs(im, M, spread, short) {
  const F = findFork(M), { tall, centre, gaps, fork } = F;
  if (short || fork > M.bottom - tall * .1) return narrowHem(im, M, F);
  const foot = Math.round(M.bottom - tall * .05), inner = gaps[foot] || [centre, centre];
  const moveL = centre - spread - (M.rows[foot][0] + inner[0]) / 2, moveR = centre + spread - (M.rows[foot][1] + inner[1]) / 2;
  const hip = M.top + tall * .06, pad = 60, c = make(M.w + pad * 2, M.h), g = c.getContext('2d');
  const swing = y => clamp((y - hip) / (foot - hip), 0, 1.05) ** 1.45;
  /* above the fork the seat narrows a little on the way down, so the legs leave it without a bulge */
  for (let y = 0; y < fork; y++) {
    const [l, r] = M.rows[y];
    if (l < 0) { g.drawImage(im, 0, y, M.w, 1, pad, y, M.w, 1.5); continue; }
    const t = swing(y), a = l + moveL * t, b = r + moveR * t, k = Math.max(.6, (b - a) / Math.max(1, r - l));
    g.drawImage(im, l - 3, y, r - l + 7, 1, pad + a - 3 * k, y, (r - l + 7) * k, 1.5);
  }
  /* below it, each leg moves on its own */
  let split = (gaps[fork][0] + gaps[fork][1]) / 2;
  for (let y = fork; y < M.h; y++) {
    const gap = gaps[Math.min(y, M.bottom)], t = swing(y);
    if (gap) split = (gap[0] + gap[1]) / 2;
    const l = Math.ceil(split), r = Math.floor(split);
    if (M.w > r) g.drawImage(im, r, y, M.w - r, 1, pad + r + moveR * t, y, M.w - r, 1.5);
    if (l > 0) g.drawImage(im, 0, y, l, 1, pad + moveL * t, y, l, 1.5);
  }
  return { c, cx: centre + pad, M };
}

/* ---------- tops, layers and coats ---------- */
/* A hood is photographed above the collar. Find the row where the shoulders begin. An ordinary collar is a short
   narrow part at the top; a hood is a tall one. */
function hoodEnd(M) {
  const tall = M.bottom - M.top, n = Math.round(tall * .12), width = y => M.rows[y][1] - M.rows[y][0];
  let usual = 0;
  for (let y = Math.round(M.top + n / 2); y < M.top + n; y++) usual = Math.max(usual, width(y));
  if (usual >= (M.right - M.left) * .45) return M.top;
  for (let y = M.top + n; y < M.top + tall * .45; y++) if (width(y) > usual * 1.22) return y;
  return M.top;
}
const HOODED = { hoodie: .08, parka: .15, shell: .15, puffer: .15, fieldjacket: .15 };
function hangTop(im, M, type) {
  const tall = M.bottom - M.top, centre = (M.left + M.right) / 2, collar = M.rows[M.top + Math.round(tall * .02)];
  const end = HOODED[type] ? hoodEnd(M) : M.top, hooded = end - M.top > tall * HOODED[type], from = hooded ? end : M.top;
  const neck = hooded || type === 'hoodie' ? centre : (collar[0] + collar[1]) / 2;
  /* how wide it is across the shoulders, as a share of its length */
  const row = M.rows[Math.round(from + (M.bottom - from) * .2)];
  return { c: im, M, cx: clamp(neck * .6 + centre * .4, M.w * .3, M.w * .7), from, hooded, shoulders: (row[1] - row[0]) / Math.max(1, M.bottom - from) };
}
/* Tucked in: take away the body of the shirt below the waist, and leave long sleeves that hang beside it.
   half is how far the trousers reach either side of the middle, in pixels. */
const SHORT_SLEEVED = new Set(['tee', 'polo', 'tank']);
/* the stretches of cloth in a row that are not the body. A sleeve lying against the body is one piece with it, so
   there only the part the trousers cover counts as body. */
function sleevesIn(M, y, centre, half) {
  const out = [];
  for (let x = 0; x < M.w; x++) {
    if (!M.on(x, y)) continue;
    const l = x;
    while (x < M.w - 1 && M.on(x + 1, y)) x++;
    if (x < centre - 3 || l > centre + 3) { out.push([l, x]); continue; }
    if (centre - l > half * 1.35) out.push([l, Math.round(centre - half)]);
    if (x - centre > half * 1.35) out.push([Math.round(centre + half), x]);
  }
  return out;
}
function tucked(p, cut, half, type) {
  const { M } = p, c = make(M.w, M.h), g = c.getContext('2d'), centre = Math.round(p.cx), from = Math.max(0, Math.round(p.from + cut));
  g.drawImage(p.c, 0, 0);
  if (SHORT_SLEEVED.has(type)) { g.clearRect(0, from, M.w, M.h); return { ...p, c }; }
  /* row by row, keep only cloth that carries on from a sleeve above it */
  let sleeves = sleevesIn(M, Math.max(0, from - 1), centre, half);
  for (let y = from; y < M.h; y++) {
    const now = sleevesIn(M, y, centre, half).filter(([l, r]) => sleeves.some(s => l <= s[1] && r >= s[0]));
    let x = 0;
    for (const [l, r] of [...now, [M.w, M.w]]) { g.clearRect(x, y, l - x, 1); x = r + 1; }
    sleeves = now;
  }
  return { ...p, c };
}

/* Fit a flat lay in horizontal strips. Sample broad bands so pockets, cuffs and
   gaps between sleeves don't make the silhouette wobble from row to row. */
const opens = i => !!i && (slotOf(i) === 'outer' || ['blazer', 'cardigan'].includes(i.type));
function drape(p, item, open, hips) {
  const { M, from, cx } = p, h = M.bottom - from, length = LENGTH[item.type];
  if (h < 16) return p;
  const short = SHORT_SLEEVED.has(item.type), vest = item.type === 'vest';
  const ease = slotOf(item) === 'outer' ? 2 : slotOf(item) === 'mid' ? 1 : 0;
  const band = t => {
    const rows = M.rows.slice(from + Math.floor(h * (t - .04)), from + Math.ceil(h * (t + .04)));
    const widths = rows.map(([a, b]) => b - a).filter(w => w > 0).sort((a, b) => a - b);
    return widths[widths.length >> 1] || M.right - M.left || 1;
  };
  const profile = Array.from({length: 14}, (_, i) => band(.2 + i * .045));
  const reach = short || vest ? 0 : 11;
  const shoulder = item.type === 'tank' ? 19 : vest ? 22 : 28;
  const k = h / length, centre = Math.ceil(55 * k);
  const c = make(centre * 2, M.h), g = c.getContext('2d');
  // Keep the length and collar. Let the waist narrow and the hem follow the hips.
  for (let y = from; y <= M.bottom; y++) {
    const t = (y - from) / h, u = smooth(.24, short ? .45 : .64, t);
    const hip = smooth(.55, .94, t);
    const half = shoulder + ease + (18 + reach - shoulder) * u + hip * (2 + 14 * (hips - 1));
    const index = clamp((Math.min(t, .74) - .2) / .045, 0, 12.99), i = Math.floor(index);
    const width = profile[i] + (profile[i+1] - profile[i]) * (index - i);
    const scale = 2 * half * k / (short ? profile[0] + (profile[10] - profile[0]) * u : width);
    if (!open) {
      g.drawImage(p.c, 0, y, M.w, 1, centre - cx * scale, y, M.w * scale, 1);
      continue;
    }
    // Move both plackets apart while keeping the outside of each sleeve in place.
    const gap = k * (6 + 2 * smooth(0, .2, t) - 3 * smooth(.2, .64, t) + 2 * hip);
    for (const side of [-1, 1]) {
      const w = side < 0 ? cx : M.w - cx, dest = Math.max(1, w * scale - gap);
      const edge = centre + side * gap;
      g.drawImage(p.c, side < 0 ? 0 : cx, y, w, 1, side < 0 ? edge - dest : edge, y, dest, 1);
    }
  }
  // Shade the edges without tinting the transparent background.
  g.globalCompositeOperation = 'source-atop';
  const shade = g.createLinearGradient(centre - 31*k, 0, centre + 31*k, 0);
  for (const [x, a] of [[0,.29],[.16,.13],[.35,0],[.58,0],[.84,.18],[1,.32]])
    shade.addColorStop(x, 'rgba(18,14,11,' + a + ')');
  g.fillStyle = shade;
  g.fillRect(0, 0, c.width, c.height);
  return { ...p, c, cx: centre };
}

/* ---------- garments ready to hang, the last few kept ---------- */
const ready = new Map();
async function prepare(item, spread = 0) {
  const key = `${Art.key(item)}|${item.type}|${Math.round(spread)}`;
  if (ready.has(key)) {
    const p = ready.get(key);
    ready.delete(key);
    ready.set(key, p);
    return p;
  }
  const im = bare(await Art.canvas(item, PIXELS)), M = measure(im), slot = slotOf(item);
  let p = { c: im, M, cx: (M.left + M.right) / 2, from: M.top };
  if (slot === 'bottom') {
    const cm = LENGTH[item.type] / Math.max(1, M.bottom - M.top);
    p = { from: M.top, ...hangLegs(im, M, spread / (cm * .9), isShort(item)) };
  } else if (WORN_OVER.has(slot)) p = hangTop(im, M, item.type);
  ready.set(key, p);
  if (ready.size > KEEP) ready.delete(ready.keys().next().value);
  return p;
}

/* ---------- the mannequin ----------
   x 0 is the middle of the body, y 0 the top of the head. s is pixels per centimetre. */
const at = (s, x0, y0) => ({ X: x => x0 + x * s, Y: y => y0 + y * s });
function skinOf(g, s, x0) {
  const { X } = at(s, x0, 0), k = g.createLinearGradient(X(-24), 0, X(24), 0);
  for (const [stop, tone] of [[0, TONE.dark], [.28, TONE.mid], [.5, TONE.light], [.74, TONE.mid], [1, TONE.dark]]) k.addColorStop(stop, tone);
  return k;
}
/* shoulder, side, leg, foot and back up the inside of the leg, as curves: two handles and an end point each */
const SIDE = [
  [9, 31, 14, 32, 16.5, 33.2], [21.5, 35, 22.2, 41, 20.2, 47], [17.4, 55, 16.4, 65, 15.4, 73], [15, 81, 16.4, 87, 16.6, 95],
  [16.8, 110, 15, 121, 13.4, 133], [15, 144, 14.4, 157, 12.2, 170], [12.4, 174, 13.8, 177, 14, 180], [13, 182.4, 8, 182.4, 5.2, 180.6],
  [5, 178, 6, 175, 6.2, 170], [5.4, 157, 4.2, 145, 3.8, 133], [3.2, 120, 2, 109, .9, 99],
];
/* Under sleeves the form has hardly any shoulders, like a coat stand: cloth photographed flat slopes more than a
   real shoulder does, and the bare form would stick out above it. */
const SLOPED = [[7.6, 32, 8.2, 35, 9.5, 41], [11, 48, 13, 56, 14, 64], [14.4, 68, 14.6, 70, 14.9, 73]];
const sleeved = look => ['top', 'mid', 'outer'].some(k => look[k] && !['tank', 'vest'].includes(look[k].type));
function mannequin(g, s, x0, y0, { head, look = {} } = {}) {
  const { X, Y } = at(s, x0, y0), side = sleeved(look) ? [...SLOPED, ...SIDE.slice(3)] : SIDE;
  g.save();
  g.lineJoin = 'round';
  g.fillStyle = 'rgba(0,0,0,.16)';
  g.beginPath();
  g.ellipse(X(0), Y(181), 27 * s, 3.4 * s, 0, 0, 7);
  g.fill();
  g.save();
  if (look.shoes) { g.beginPath(); g.rect(X(-60), Y(-20), 120 * s, 191 * s); g.clip(); }
  g.fillStyle = skinOf(g, s, x0);
  for (const k of [1, -1]) {
    g.beginPath();
    g.moveTo(X(0), Y(21));
    g.lineTo(X(4.7 * k), Y(21));
    g.bezierCurveTo(X(4.8 * k), Y(27), X(5.4 * k), Y(30), X(7 * k), Y(30.6));
    for (const [a, b, c, d, e, f] of side) g.bezierCurveTo(X(a * k), Y(b), X(c * k), Y(d), X(e * k), Y(f));
    g.lineTo(X(-.4 * k), Y(97));
    g.lineTo(X(-.4 * k), Y(21));
    g.closePath();
    g.fill();
  }
  g.restore();
  // Relaxed arms, behind the cloth. Cover the wrist when a long sleeve is visible.
  for (const side of [-1, 1]) {
    g.save();
    g.translate(x0, y0);
    g.scale(side * s, s);
    const sleeve = [look.outer, look.mid, look.top].find(i => i && i.type !== 'vest');
    if (sleeve && !SHORT_SLEEVED.has(sleeve.type)) {
      g.beginPath();
      g.translate(4.5, 0);
      g.rect(0, 88, 35, 21);
      g.clip();
    }
    const skin = g.createLinearGradient(19, 0, 30, 0);
    skin.addColorStop(0, TONE.dark);
    skin.addColorStop(.55, TONE.light);
    skin.addColorStop(1, TONE.mid);
    g.fillStyle = skin;
    g.beginPath();
    g.moveTo(16, 35);
    g.bezierCurveTo(25, 34, 25, 48, 27, 61);
    g.bezierCurveTo(30, 73, 27, 85, 28, 91);
    g.bezierCurveTo(30, 98, 27, 108, 25, 104);
    g.lineTo(23, 96);
    g.quadraticCurveTo(21, 101, 23, 91);
    g.bezierCurveTo(21, 80, 19, 76, 19, 63);
    g.quadraticCurveTo(15, 47, 16, 35);
    g.fill();
    g.restore();
  }
  /* the seams of a shop mannequin */
  g.strokeStyle = 'rgba(90,78,58,.28)';
  g.lineWidth = .35 * s;
  g.beginPath();
  g.moveTo(X(-15.2), Y(76));
  g.quadraticCurveTo(X(0), Y(79), X(15.2), Y(76));
  g.moveTo(X(0), Y(31));
  g.lineTo(X(0), Y(97));
  g.stroke();
  neckAndHead(g, s, x0, y0, head);
  g.restore();
}
/* drawn on its own too: a hood goes behind it */
function neckAndHead(g, s, x0, y0, head) {
  const { X, Y } = at(s, x0, y0);
  g.fillStyle = skinOf(g, s, x0);
  g.beginPath();
  g.moveTo(X(-4.7), Y(18));
  g.lineTo(X(4.7), Y(18));
  g.bezierCurveTo(X(4.8), Y(27), X(5.4), Y(30), X(7), Y(30.6));
  g.quadraticCurveTo(X(0), Y(34), X(-7), Y(30.6));
  g.bezierCurveTo(X(-5.4), Y(30), X(-4.8), Y(27), X(-4.7), Y(18));
  g.fill();
  if (head) return placeHead(g, head, s, x0, y0);
  const light = g.createRadialGradient(X(-2), Y(9), s, X(0), Y(12), 14 * s);
  light.addColorStop(0, '#f8f3ea');
  light.addColorStop(.6, TONE.mid);
  light.addColorStop(1, TONE.dark);
  g.fillStyle = light;
  g.beginPath();
  g.moveTo(X(0), Y(0));
  g.bezierCurveTo(X(9), Y(0), X(9.4), Y(11), X(7), Y(17));
  g.bezierCurveTo(X(5), Y(22.5), X(2), Y(24), X(0), Y(24));
  g.bezierCurveTo(X(-2), Y(24), X(-5), Y(22.5), X(-7), Y(17));
  g.bezierCurveTo(X(-9.4), Y(11), X(-9), Y(0), X(0), Y(0));
  g.fill();
}
/* a person's own head, at its true size against their height */
function placeHead(g, head, s, x0, y0) {
  const k = s / head.cm;
  g.save();
  g.imageSmoothingQuality = 'high';
  g.drawImage(head.c, x0 - head.neck * k, y0 + 36.5 * s - head.c.height * k, head.c.width * k, head.c.height * k);
  g.restore();
}
const pointsOf = (s, x0, y0) => {
  const { X, Y } = at(s, x0, y0), pair = (x, y) => [{ x: X(-x), y: Y(y) }, { x: X(x), y: Y(y) }];
  return { shoulders: pair(18, 35.5), hips: pair(9.5, 91), ankles: pair(9.2, 171), crown: { x: X(0), y: Y(0) } };
};

/* ---------- dressing ---------- */
/* g draws, P is the six points, look is { top, bottom, ... }.
   opt: tuck, coatOff, and neck(), which draws the neck again in front of a hood. */
async function dress(g, P, look, opt = {}) {
  const S = middle(...P.shoulders), H = middle(...P.hips), A = middle(...P.ankles);
  const cm = (apart(S, H) + apart(H, A)) / 135.5, wide = clamp(apart(...P.shoulders) / (36 * cm), .82, 1.25);
  const lean = Math.atan2(H.x - S.x, H.y - S.y) * -1, spread = apart(...P.ankles) / 2 / cm;
  const above = (p, d) => ({ x: p.x + Math.sin(lean) * d * cm, y: p.y - Math.cos(lean) * d * cm });
  const shadow = (blur, drop, strength) => { g.shadowColor = `rgba(20,18,12,${strength})`; g.shadowBlur = blur * cm; g.shadowOffsetY = drop * cm; };

  const hang = (p, where, sx, sy, turn) => {
    g.save();
    g.translate(where.x, where.y);
    g.rotate(turn);
    shadow(2.2, 1, .3);
    g.scale(sx, sy);
    g.imageSmoothingQuality = 'high';
    g.drawImage(p.c, -p.cx, -p.from);
    g.restore();
  };

  const hips = clamp(apart(...P.hips) / (19 * cm * wide), .84, 1.18);
  const [left, right] = P.shoulders;
  const slope = clamp(Math.atan((right.y - left.y) / (right.x - left.x || 1)) - lean, -.22, .22);
  async function upper(item, { lift = 0, tuck, under, open } = {}) {
    let p = await prepare(item);
    const sy = LENGTH[item.type] * cm / Math.max(1, p.M.bottom - p.from), sx = sy * wide, where = above(S, 6.3 + lift);
    if (p.hooded) p = hood(p, where, sx * .82);
    if (tuck) p = tucked(p, (apart(S, H) / cm - 5 + lift) * cm / sy, 18 * cm / (sy * .82), item.type);
    p = drape(p, item, open, hips);
    g.save();
    g.translate(where.x, where.y);
    g.rotate(lean);
    g.transform(1, slope, 0, 1, 0, 0);
    if (under && under.type !== 'vest') {
      const w = wide * cm;
      g.beginPath();
      g.moveTo(-7*w, -4*cm);
      g.lineTo(7*w, -4*cm);
      g.lineTo(15*w, 16*cm);
      g.lineTo(15*w, (LENGTH[under.type]+4)*cm);
      g.lineTo(-15*w, (LENGTH[under.type]+4)*cm);
      g.lineTo(-15*w, 16*cm);
      g.clip();
    }
    hang(p, { x: 0, y: 0 }, sx, sy, 0);
    g.restore();
  }
  /* the hood lies behind the neck, and the rest of the garment starts at its collar */
  function hood(p, where, sx) {
    const { M, from } = p, rows = M.rows.slice(M.top, from).filter(r => r[0] >= 0);
    const centre = rows.reduce((n, r) => n + r[0] + r[1], 0) / 2 / Math.max(1, rows.length);
    if (opt.neck) {
      g.save();
      g.translate(where.x, where.y);
      g.rotate(lean);
      shadow(2, .6, .3);
      g.drawImage(p.c, 0, M.top, M.w, from - M.top + 8, -centre * sx * .92, -8.5 * cm, M.w * sx * .92, 11 * cm);
      g.restore();
      opt.neck();
    }
    const c = make(M.w, M.h);
    c.getContext('2d').drawImage(p.c, 0, from, M.w, M.h - from, 0, from, M.w, M.h - from);
    return { ...p, c };
  }
  async function bottoms(item) {
    const p = await prepare(item, clamp(spread, 8, 26)), waist = above(H, 13), tall = Math.max(1, p.M.bottom - p.M.top);
    const reach = isShort(item) ? LENGTH[item.type] * cm : apart(waist, A) + 4.5 * cm;
    hang(p, waist, LENGTH[item.type] * cm / tall * .9 * wide, reach / tall, Math.atan2(A.x - waist.x, A.y - waist.y) * -1);
  }
  async function shoes(item) {
    const { c, M } = await prepare(item), w = M.right - M.left, h = Math.max(1, M.bottom - M.top), boots = h > w * 1.05;
    const W = (boots ? 29 : 34) * cm * Math.max(1, spread / 9.5), tall = boots ? 22 * cm : W * h / w * .78;
    g.save();
    g.translate(A.x, (P.ankles[0].y + P.ankles[1].y) / 2 + 11.5 * cm);
    shadow(1.6, .6, .35);
    g.drawImage(c, M.left, M.top, w, h, -W / 2, -tall, W, tall);
    g.restore();
  }
  function belt(item) {
    const where = above(H, 12.6), w = 31.5 * cm * wide;
    g.save();
    g.translate(where.x, where.y);
    g.rotate(lean);
    g.fillStyle = item.color;
    g.beginPath();
    g.roundRect(-w / 2, 0, w, 3.2 * cm, cm);
    g.fill();
    g.strokeStyle = '#d9d4c5';
    g.lineWidth = .7 * cm;
    g.strokeRect(-2.2 * cm, -.2 * cm, 4.4 * cm, 3.6 * cm);
    g.restore();
  }
  async function hat(item) {
    const { c, M } = await prepare(item), w = M.right - M.left, h = Math.max(1, M.bottom - M.top);
    /* width, height, how far forward and how far up, in centimetres */
    const side = Math.min(26, 17 * w / h);
    const [W, T, dx, up] = item.type === 'beanie' ? [20, 20 * h / w * .8, 0, 3.4] : h > w ? [19, 15, 0, 4] : [side, side * h / w, 2.5, 3];
    g.drawImage(c, M.left, M.top, w, h, P.crown.x + (dx - W / 2) * cm, P.crown.y - up * cm, W * cm, T * cm);
  }

  const coat = opt.coatOff ? null : look.outer, tuck = canTuck(look) && opt.tuck;
  if (look.shoes) await shoes(look.shoes);
  if (tuck) await upper(look.top, { tuck, under: look.mid || coat });
  if (look.bottom) await bottoms(look.bottom);
  if (look.top && !tuck) await upper(look.top, { lift: look.mid || coat ? .9 : 0, under: look.mid || coat });
  if (tuck && look.belt) belt(look.belt);
  if (look.mid) await upper(look.mid, { lift: .3, under: coat, open: opens(look.mid) && look.top && !opt.midClosed });
  if (coat) await upper(coat, { open: (look.top || look.mid) && !opt.closed });
  if (look.hat && P.crown) await hat(look.hat);
}
/* under a sweater nobody can see it, so there is nothing to tuck */
const canTuck = look => !!(look.top && look.bottom && (!look.mid || opens(look.mid)));

/* ---------- one picture of a dressed figure ---------- */
const TALL = 200, TALL_ME = 205;
/* me: { head } puts your head on the mannequin. { photo, points } draws over the photo itself. */
async function draw(canvas, look, { tuck, coatOff, closed, midClosed, me } = {}) {
  const box = canvas.getBoundingClientRect(), dpr = Math.min(2, root.devicePixelRatio || 1);
  if (!box.width || !box.height) return false;
  const c = make(box.width * dpr, box.height * dpr), g = c.getContext('2d');
  if (me && me.photo) {
    const k = Math.min(c.width / me.photo.width, c.height / me.photo.height);
    g.translate((c.width - me.photo.width * k) / 2, (c.height - me.photo.height * k) / 2);
    g.scale(k, k);
    g.drawImage(me.photo, 0, 0);
    await dress(g, me.points, { ...look, hat: null }, { tuck, coatOff, closed, midClosed });
  } else {
    const head = me && me.head, s = c.height / (head ? TALL_ME : TALL), x = c.width / 2, y = (head ? 20 : 14) * s;
    mannequin(g, s, x, y, { head, look: coatOff ? { ...look, outer: null } : look });
    await dress(g, pointsOf(s, x, y), { ...look, hat: head ? null : look.hat }, { tuck, coatOff, closed, midClosed, neck: () => neckAndHead(g, s, x, y, head) });
  }
  if (!canvas.isConnected) return false;
  canvas.width = c.width;
  canvas.height = c.height;
  canvas.getContext('2d').drawImage(c, 0, 0);
  return true;
}

root.Figure = { LENGTH, draw, dress, mannequin, pointsOf, canTuck, opens, prepare };
})(self);
