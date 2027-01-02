/* Dresses a figure in flat garment pictures. js/drape.js does the bending; this file gets the pictures ready, draws
   the mannequin and puts the pieces on in order. The mannequin and a photo of you are dressed by the same code: to
   it, both are a handful of points (shoulders, elbows, wrists, hips, knees, ankles). */
(function (root) {
'use strict';

const { LENGTH, clamp, ramp: smooth } = Drape;
const WORN_OVER = new Set(['top', 'mid', 'outer']);
const TONE = { light: '#efe9de', mid: '#cfc6b6', dark: '#a79c8a' };
const PIXELS = 720, KEEP = 32;

const middle = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const slotOf = item => Engine.TYPES[item.type].slot;

function make(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
const pen = c => c.getContext('2d', { willReadFrequently: true });

/* ---------- garments ready to wear, the last few kept ---------- */
/* The picture carries a soft shadow made for a white page. Take it off: the figure casts its own. */
function bare(src, most) {
  const k = Math.min(1, most / Math.max(src.width, src.height)), c = make(src.width * k, src.height * k), g = pen(c);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  const I = g.getImageData(0, 0, c.width, c.height), a = I.data;
  for (let i = 3; i < a.length; i += 4) a[i] = 255 * smooth(165, 245, a[i]);
  g.putImageData(I, 0, 0);
  return { c, img: I };
}
const opens = i => !!i && (slotOf(i) === 'outer' || ['blazer', 'cardigan'].includes(i.type));
const ready = new Map();
/* most: how many pixels are worth keeping. A small figure drawn from a big picture would shimmer. */
async function prepare(item, most = PIXELS) {
  const key = `${Art.key(item)}|${item.type}|${most}`;
  let p = ready.get(key);
  if (p) { ready.delete(key); ready.set(key, p); return p; }
  const slot = slotOf(item), { c, img } = bare(await Art.canvas(item, PIXELS), most);
  p = { c, img, type: item.type, box: Drape.outline(img) };
  if (slot === 'bottom') p.G = Drape.readLower(img, item.type);
  else if (WORN_OVER.has(slot)) p.G = Drape.read(img, item.type);
  ready.set(key, p);
  if (ready.size > KEEP) ready.delete(ready.keys().next().value);
  return p;
}
/* everything worn, in the form the draping wants */
async function wear(look, { coatOff, closed, midClosed, tuck } = {}, most) {
  const worn = {}, use = { top: look.top, mid: look.mid, outer: coatOff ? null : look.outer, bottom: look.bottom };
  for (const [k, item] of Object.entries(use)) if (item) { const p = await prepare(item, most); if (p.G) worn[k] = p; }
  if (look.belt) worn.belt = look.belt.color;
  return { worn, how: { tuck: !!(tuck && canTuck(look)), open: !!(worn.outer && (look.top || look.mid) && !closed), midOpen: !!(worn.mid && opens(look.mid) && look.top && !midClosed) } };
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
/* an arm hanging at ease, as far as the sleeves know and as it is drawn: the same line, with a width */
const FORM = Drape.standing(18, 55.5), WIDTH = [[0, 4.6], [9, 5], [20, 4.5], [29, 4], [40, 3.6], [52, 2.6], [57, 2.9], [63, 3.5], [69, 2.6], [72, 1]];
function arm(g, i, s, x0, y0) {
  const A = Drape.armLine(FORM.arms[i]), { X, Y } = at(s, x0, y0), a = [], b = [];
  for (const [q, w] of WIDTH) { const p = A.at(q); a.push([X(p.x + p.dy * w), Y(35.5 + p.y - p.dx * w)]); b.unshift([X(p.x - p.dy * w), Y(35.5 + p.y + p.dx * w)]); }
  const line = [...a, ...b], mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  g.beginPath();
  g.moveTo(...mid(line[line.length - 1], line[0]));
  line.forEach((p, n) => g.quadraticCurveTo(...p, ...mid(p, line[(n + 1) % line.length])));
  const e = X(FORM.arms[i].elbow[0]), k = g.createLinearGradient(e - 6 * s, 0, e + 7 * s, 0);
  k.addColorStop(0, i ? TONE.mid : TONE.dark);
  k.addColorStop(.45, TONE.light);
  k.addColorStop(1, i ? TONE.dark : TONE.mid);
  g.fillStyle = k;
  g.fill();
}
function mannequin(g, s, x0, y0, { head, look = {} } = {}) {
  const { X, Y } = at(s, x0, y0);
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
    for (const [a, b, c, d, e, f] of SIDE) g.bezierCurveTo(X(a * k), Y(b), X(c * k), Y(d), X(e * k), Y(f));
    g.lineTo(X(-.4 * k), Y(97));
    g.lineTo(X(-.4 * k), Y(21));
    g.closePath();
    g.fill();
  }
  g.restore();
  arm(g, 0, s, x0, y0);
  arm(g, 1, s, x0, y0);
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
/* g draws, P is the points, look is { top, bottom, ... }.
   opt: tuck, coatOff, closed, midClosed, and neck(), which draws the neck again in front of a hood. */
async function dress(g, P, look, opt = {}) {
  const T = g.getTransform(), zoom = Math.hypot(T.a, T.b), D = Drape.pose(P), cm = D.cm, px = cm * zoom, A = middle(...P.ankles), spread = apart(...P.ankles) / 2 / cm;
  const most = px > 5 ? PIXELS : px > 2.6 ? 480 : 300, { worn, how } = await wear(look, opt, most);
  const shadow = (blur, drop, strength) => { g.shadowColor = `rgba(20,18,12,${strength})`; g.shadowBlur = blur * px; g.shadowOffsetY = drop * px; };
  const to = (x, y) => { const p = D.to(x, y); return [T.a * p[0] + T.c * p[1] + T.e, T.b * p[0] + T.d * p[1] + T.f]; };

  async function shoes(item) {
    const { c, box: M } = await prepare(item), w = M.right - M.left, h = Math.max(1, M.bottom - M.top), boots = h > w * 1.05;
    const W = (boots ? 29 : 34) * cm * Math.max(1, spread / 9.5), tall = boots ? 22 * cm : W * h / w * .78;
    g.save();
    g.translate(A.x, (P.ankles[0].y + P.ankles[1].y) / 2 + 11.5 * cm);
    shadow(1.6, .6, .35);
    g.drawImage(c, M.left, M.top, w, h, -W / 2, -tall, W, tall);
    g.restore();
  }
  async function hat(item) {
    const { c, box: M } = await prepare(item), w = M.right - M.left, h = Math.max(1, M.bottom - M.top);
    /* width, height, how far forward and how far up, in centimetres */
    const side = Math.min(26, 17 * w / h);
    const [W, H, dx, up] = item.type === 'beanie' ? [20, 20 * h / w * .8, 0, 3.4] : h > w ? [19, 15, 0, 4] : [side, side * h / w, 2.5, 3];
    g.drawImage(c, M.left, M.top, w, h, P.crown.x + (dx - W / 2) * cm, P.crown.y - up * cm, W * cm, H * cm);
  }
  /* a hood lies behind the neck, and the rest of the garment starts at its collar */
  function hood({ c, G, box }) {
    const rows = box.rows.slice(G.top, G.from).filter(r => r[0] >= 0), centre = rows.reduce((n, r) => n + r[0] + r[1], 0) / 2 / Math.max(1, rows.length);
    const w = Math.max(...rows.map(r => r[1] - r[0])), W = clamp(w / G.k * .92, 20, 30), k = W / w, [x, y] = D.to(0, -14.5);
    g.save();
    shadow(2, .6, .3);
    g.drawImage(c, 0, G.top, c.width, G.from - G.top + 8, x - centre * k * cm, y, c.width * k * cm, 11 * cm);
    g.restore();
    opt.neck();
  }
  function put(step) {
    const L = Drape.layer(step, to, g.canvas.width, g.canvas.height);
    if (!L) return;
    const c = make(L.width, L.height);
    c.getContext('2d').putImageData(new ImageData(L.data, L.width, L.height), 0, 0);
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    shadow(2.2, 1, .32);
    g.drawImage(c, L.x, L.y);
    g.restore();
  }

  if (look.shoes) await shoes(look.shoes);
  for (const step of Drape.plan(worn, D, how)) {
    const p = worn[step.slot];
    if (opt.neck && ['top', 'mid', 'outer'].includes(step.slot) && p.G.from - p.G.top > 4 * p.G.k) hood(p);
    put(step);
  }
  if (look.hat && P.crown) await hat(look.hat);
}
/* under a sweater nobody can see it, so there is nothing to tuck */
const canTuck = look => !!(look.top && look.bottom && (!look.mid || opens(look.mid)));

/* ---------- one picture of a dressed figure ---------- */
const TALL = 200, TALL_ME = 205;
/* me: { head } puts your head on the mannequin. { photo, points } draws over the photo itself, and { photo, plain }
   shows a picture as it is. */
async function draw(canvas, look, { tuck, coatOff, closed, midClosed, me } = {}) {
  const box = canvas.getBoundingClientRect(), dpr = Math.min(2, root.devicePixelRatio || 1);
  if (!box.width || !box.height) return false;
  const c = make(box.width * dpr, box.height * dpr), g = c.getContext('2d');
  if (me && me.photo) {
    const k = Math.min(c.width / me.photo.width, c.height / me.photo.height);
    g.translate((c.width - me.photo.width * k) / 2, (c.height - me.photo.height * k) / 2);
    g.scale(k, k);
    g.drawImage(me.photo, 0, 0);
    if (!me.plain) await dress(g, me.points, { ...look, hat: null }, { tuck, coatOff, closed, midClosed });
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

root.Figure = { LENGTH, draw, dress, mannequin, pointsOf, canTuck, opens, prepare, wear };
})(self);
