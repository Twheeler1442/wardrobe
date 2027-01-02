/* Draws the folding. It takes the person's own picture of a garment, cuts it into the layers fold.js worked out,
   and turns each one over where it folds. Also draws the finished bundles, and the bag with them in it. */
(function (root) {
'use strict';
const F = Fold, E = Engine;
const make = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const pen = c => c.getContext('2d', { willReadFrequently: true });
const ramp = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
const mix = (a, b, t) => a + (b - a) * t;
const still = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

const round = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };

/* ---------- the cloth ---------- */
const loaded = src => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = src; });
/* closet pictures carry a soft shadow made for a white page. Folding would fold the shadow too, so it comes off. */
function bare(im, max) {
  const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = make(im.naturalWidth * k, im.naturalHeight * k), g = pen(c);
  g.imageSmoothingQuality = 'high';
  g.drawImage(im, 0, 0, c.width, c.height);
  const I = g.getImageData(0, 0, c.width, c.height), a = I.data;
  for (let i = 3; i < a.length; i += 4) a[i] = 255 * ramp(165, 245, a[i]);
  g.putImageData(I, 0, 0);
  return c;
}
const clothAt = c => { const d = pen(c).getImageData(0, 0, c.width, c.height).data, w = c.width; return (x, y) => x >= 0 && x < w && d[(y * w + x) * 4 + 3] > 128; };
/* pants are photographed with the legs apart. Slide the legs together row by row, the way you would before folding. */
function legsTogether(c) {
  const w = c.width, h = c.height, on = clothAt(c), rows = [];
  let top = -1, bottom = 0;
  for (let y = 0; y < h; y++) { let l = -1, r = -1; for (let x = 0; x < w; x++) if (on(x, y)) { if (l < 0) l = x; r = x; } rows.push([l, r]); if (r - l > w * .05) { if (top < 0) top = y; bottom = y; } }
  const tall = bottom - top, belt = rows[top + Math.round(tall * .04)], middle = (belt[0] + belt[1]) / 2, gaps = [];
  let fork = -1, missed = 0;
  for (let y = bottom; y > top + tall * .15; y--) {
    let best = null, start = -1;
    for (let x = rows[y][0]; x <= rows[y][1] + 1; x++) { const hole = x <= rows[y][1] && !on(x, y); if (hole && start < 0) start = x; if (!hole && start >= 0) { if (Math.abs((start + x) / 2 - middle) < w * .25 && (!best || x - start > best[1] - best[0])) best = [start, x]; start = -1; } }
    if (best && best[1] - best[0] > 1) { gaps[y] = best; fork = y; missed = 0; } else if (++missed > tall * .03 && y < bottom - tall * .25) break;
  }
  if (fork < 0) return { c, middle: null };
  const edge = k => { const a = []; let v = gaps[fork][k]; for (let y = fork; y < h; y++) { if (gaps[y]) v = gaps[y][k]; a[y] = v; } const span = Math.max(1, Math.round(tall * .012)); return a.map((_, y) => { let s = 0, n = 0; for (let j = Math.max(fork, y - span); j <= Math.min(h - 1, y + span); j++) { s += a[j]; n++; } return s / n; }); };
  const L = edge(0), R = edge(1), out = make(w, h), g = pen(out), mid = (gaps[fork][0] + gaps[fork][1]) / 2, seam = -w * .003;      // a hair of overlap, so no gap shows
  g.drawImage(c, 0, 0, w, fork, 0, 0, w, fork);
  for (let y = fork; y < h; y++) { const s = Math.round((L[y] + R[y]) / 2); if (s > 0) g.drawImage(c, 0, y, s, 1, mid - seam - L[y], y, s, 1); if (s < w) g.drawImage(c, s, y, w - s, 1, mid + seam - R[y] + s, y, w - s, 1); }
  return { c: out, middle: mid };
}
/* the other side of the fabric: same shape, the prints and pockets mostly gone */
function inside(c, color) {
  const o = make(c.width, c.height), g = pen(o), L = E.oklch(color).L;
  g.drawImage(c, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.globalAlpha = .72; g.fillStyle = color; g.fillRect(0, 0, o.width, o.height);
  g.globalAlpha = L < .3 ? .1 : .13; g.fillStyle = L < .3 ? '#fff' : '#000'; g.fillRect(0, 0, o.width, o.height);
  return o;
}
const cloths = new Map();
/* { front, back, G }: both sides of the fabric and its measurements, or null if there is nothing to fold */
async function cloth(item, max = 620) {
  const src = await Art.make(item), key = [src, item.type, item.color, max].join('|');
  if (!cloths.has(key)) {
    if (cloths.size > 40) cloths.delete(cloths.keys().next().value);
    cloths.set(key, loaded(src).then(im => {
      let front = bare(im, max), middle = null;
      if (E.TYPES[item.type].slot === 'bottom') ({ c: front, middle } = legsTogether(front));
      const G = F.keepsShape(item.type) ? null : F.measure(clothAt(front), front.width, front.height, item.type, middle ?? undefined);
      return { front, back: G ? inside(front, item.color) : null, G };
    }));
  }
  return cloths.get(key);
}

/* ---------- layers to pixels ---------- */
/* R: pixels per centimetre. W: the patch of table being drawn. */
function pile(layers, C, W, R) {
  const c = make((W.x1 - W.x0) * R, (W.y1 - W.y0) * R), g = pen(c), t = make(c.width, c.height), q = pen(t), { G } = C;
  for (const l of layers) {
    const x = (l.box[0] - W.x0) * R, y = (l.box[1] - W.y0) * R, w = (l.box[2] - l.box[0]) * R, h = (l.box[3] - l.box[1]) * R;
    q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, t.width, t.height);
    q.save(); q.beginPath(); q.rect(x, y, w, h); q.clip();
    q.setTransform(l.sx * G.scale * R, 0, 0, l.sy * G.scale * R, (l.sx * -G.cx * G.scale + l.tx - W.x0) * R, (l.sy * -G.collar * G.scale + l.ty - W.y0) * R);
    q.imageSmoothingQuality = 'high';
    q.drawImage(l.up ? C.front : C.back, 0, 0);
    q.restore();
    if (l.crease) { /* cloth rounds away where it folds */
      const up = l.crease.across === 'x', at = (l.crease.at - (up ? W.x0 : W.y0)) * R, dir = (up ? x + w / 2 : y + h / 2) > at ? 1 : -1, d = 1.8 * R * dir, s = up ? q.createLinearGradient(at, 0, at + d, 0) : q.createLinearGradient(0, at, 0, at + d);
      s.addColorStop(0, 'rgba(0,0,0,.3)'); s.addColorStop(.35, 'rgba(255,255,255,.1)'); s.addColorStop(1, 'rgba(255,255,255,0)');
      q.globalCompositeOperation = 'source-atop'; q.fillStyle = s; q.fillRect(x, y, w, h);
    }
    g.shadowColor = `rgba(15,18,10,${(.4 / (1 + layers.length / 7)).toFixed(3)})`; g.shadowBlur = .9 * R; g.shadowOffsetY = .25 * R;
    g.drawImage(t, 0, 0);
  }
  return c;
}
/* a roll seen from above: the cloth's underside wrapped round a cylinder */
function cylinder(under, W, R, at, long, dia, from, limit, band = 0) {
  const w = (long - 1.2) * R, h = dia * R, c = make(w, h), g = pen(c), x = (at - long / 2 + .6 - W.x0) * R, n = Math.max(12, Math.round(h / 2)), arc = Math.PI * dia / 2, mid = Math.min(limit[1] - arc / 2, Math.max(limit[0] + arc / 2, from));
  for (let i = 0; i < n; i++) {
    const a = Math.asin(Math.min(1, Math.max(-1, 2 * i / n - 1))), b = Math.asin(Math.min(1, 2 * (i + 1) / n - 1)), y0 = (mid + a * dia / 2 - W.y0) * R, y1 = (mid + b * dia / 2 - W.y0) * R;
    g.drawImage(under, x, y0, w, Math.max(.5, y1 - y0), 0, i * h / n, w, h / n + .6);
  }
  g.globalCompositeOperation = 'destination-in'; round(g, 0, 0, w, h, Math.min(.9 * R, h / 3)); g.fill();      // soft ends instead of cut ones
  g.globalCompositeOperation = 'source-atop';
  const s = g.createLinearGradient(0, 0, 0, h);
  s.addColorStop(0, 'rgba(0,0,0,.5)'); s.addColorStop(.16, 'rgba(0,0,0,.12)'); s.addColorStop(.34, 'rgba(255,255,255,.2)'); s.addColorStop(.6, 'rgba(0,0,0,.08)'); s.addColorStop(1, 'rgba(0,0,0,.55)');
  g.fillStyle = s; g.fillRect(0, 0, w, h);
  if (band) { /* the hem, peeled back over the roll */
    const y = h * (1 - band), b = g.createLinearGradient(0, y - .5 * R, 0, y + .8 * R); b.addColorStop(0, 'rgba(0,0,0,.45)'); b.addColorStop(.38, 'rgba(0,0,0,.45)'); b.addColorStop(.42, 'rgba(255,255,255,.35)'); b.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = b; g.fillRect(0, y - .5 * R, w, 1.3 * R);
    g.strokeStyle = 'rgba(0,0,0,.3)'; g.setLineDash([.45 * R, .35 * R]); g.lineWidth = .12 * R; g.beginPath(); g.moveTo(0, y + 1.3 * R); g.lineTo(w, y + 1.3 * R); g.stroke();
  }
  return c;
}
const turned = layers => { const e = F.edges(layers), at = (e.x0 + e.x1) / 2; return layers.map(l => ({ ...l, box: [2 * at - l.box[2], l.box[1], 2 * at - l.box[0], l.box[3]], sx: -l.sx, tx: 2 * at - l.tx, up: !l.up, crease: null })).reverse(); };
/* the plain middle of the strip wraps the outside of a roll, so no collar or ragged hem shows on it */
const smooth = e => [e.y0 + e.h * .36, e.y1 - e.h * .16];
const frameOf = s => s.rolled ? { x0: s.rolled.x - s.rolled.long / 2, x1: s.rolled.x + s.rolled.long / 2, y0: s.rolled.y - s.rolled.dia / 2 - s.rolled.hood, y1: s.rolled.y + s.rolled.dia / 2 } : F.edges(s.layers);

/* ---------- the animation ---------- */
/* plan: what Fold.guide returned. Call go(n) to show the piece with n steps done; it animates when n is one more than now. */
function player(canvas, plan, C, onStep = () => { }) {
  const states = [F.lay(C.G), ...plan.steps.map(s => s.moves.length ? s.moves[s.moves.length - 1].after : null)];
  for (let i = 1; i < states.length; i++) states[i] = states[i] || states[i - 1];
  const all = [states[0].layers, ...plan.steps.flatMap(s => s.moves.flatMap(m => [m.landed, m.after.layers]))].filter(l => l.length).map(F.edges), pad = 3;
  const W = { x0: Math.min(...all.map(e => e.x0)) - pad, x1: Math.max(...all.map(e => e.x1)) + pad, y0: Math.min(...all.map(e => e.y0)) - pad, y1: Math.max(...all.map(e => e.y1)) + pad }, R = Math.min(1 / C.G.scale, 7);
  const first = F.edges(states[0].layers);
  let at = 0, run = 0, now = null;

  function size() { const r = canvas.getBoundingClientRect(), d = Math.min(2, root.devicePixelRatio || 1), w = Math.round(r.width * d), h = Math.round(r.height * d); if (w && h && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; } return canvas.width > 1; }
  /* keep the piece in frame as it shrinks, without letting a small bundle balloon */
  function camera(a, b, t) {
    const fit = e => Math.min(canvas.width / ((e.x1 - e.x0) * 1.2), canvas.height / ((e.y1 - e.y0) * 1.22)), base = fit(first), z = e => Math.min(base * 2.1, fit(e)), k = Math.exp(mix(Math.log(z(a)), Math.log(z(b)), t));
    return { k, x: mix((a.x0 + a.x1) / 2, (b.x0 + b.x1) / 2, t), y: mix((a.y0 + a.y1) / 2, (b.y0 + b.y1) / 2, t) };
  }
  function view(cam) { const g = canvas.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); g.imageSmoothingQuality = 'high'; const k = cam.k / R; g.setTransform(k, 0, 0, k, canvas.width / 2 - (cam.x - W.x0) * cam.k, canvas.height / 2 - (cam.y - W.y0) * cam.k); return g; }
  const X = v => (v - W.x0) * R, Y = v => (v - W.y0) * R;
  /* to: where the middle of the roll ends up */
  function roll(g, under, way, e, dia, to, t, band) {
    const long = e.x1 - e.x0, mid = (e.x0 + e.x1) / 2, y = mix(way === 'up' ? e.y1 : e.y0, to, t), d = Math.max(.25, Math.sqrt(t)) * dia, c = cylinder(under, W, R, mid, long, d, y, smooth(e), band);
    g.save(); g.shadowColor = 'rgba(15,18,10,.45)'; g.shadowBlur = 2.4 * R; g.shadowOffsetY = .8 * R; g.drawImage(c, X(mid) - c.width / 2, Y(y) - c.height / 2); g.restore();
    return y;
  }
  /* the part a roll has not reached: everything above it, or below it */
  function flatPart(g, flat, way, y, squash = 1) { g.save(); if (squash < 1) { g.translate(0, Y(y)); g.scale(1, squash); g.translate(0, -Y(y)); } g.beginPath(); way === 'up' ? g.rect(0, 0, flat.width, Math.max(0, Y(y))) : g.rect(0, Y(y), flat.width, flat.height); g.clip(); g.drawImage(flat, 0, 0); g.restore(); }
  const scene = s => ({ flat: (!s.rolled || s.rolled.hood) && pile(s.layers, C, W, R), under: s.rolled && pile(turned(s.layers), C, W, R) });
  function rest(s, pic) {
    const e = frameOf(s), g = view(camera(e, e, 0));
    if (!s.rolled) g.drawImage(pic.flat, 0, 0);
    else { const r = s.rolled; if (r.hood) flatPart(g, pic.flat, r.way, r.y); roll(g, pic.under, r.way, F.edges(s.layers), r.dia, r.y, 1, r.cuffed ? 1 : 0); }
    now = { s, pic };
  }
  async function play(m, me) {
    const a = frameOf(m.before), b = frameOf(m.after), { op } = m, folds = !!op.across;
    const pic = folds ? { stay: m.stay.length && pile(m.stay, C, W, R), move: pile(m.move, C, W, R), land: pile(m.landed, C, W, R) } : { flat: (!m.before.rolled || m.before.rolled.hood) && pile(m.before.layers, C, W, R), under: pile(turned(m.before.layers), C, W, R) };
    const ms = op.roll ? 1500 : op.turn ? 720 : op.cuff ? 800 : 680, hold = folds && make(pic.move.width, pic.move.height), q = hold && pen(hold);
    await new Promise(ok => {
      let t0 = 0;
      const tick = time => {
        if (me !== run || !canvas.isConnected) return ok();
        t0 = t0 || time;
        const p = Math.min(1, (time - t0) / ms), t = op.roll ? p * p * (3 - 2 * p) : p < .5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
        size();
        const g = view(camera(a, b, t));
        if (folds) {
          const turn = Math.cos(Math.PI * t), lift = Math.sin(Math.PI * t), src = turn > 0 ? pic.move : pic.land, s = Math.max(.012, Math.abs(turn)), x = op.across === 'x';
          if (pic.stay) g.drawImage(pic.stay, 0, 0);
          q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, hold.width, hold.height); q.drawImage(src, 0, 0); q.globalCompositeOperation = 'source-atop'; q.fillStyle = `rgba(0,0,0,${.28 * lift})`; q.fillRect(0, 0, hold.width, hold.height);
          const e = F.edges(turn > 0 ? m.move : m.landed), grow = 1 + .07 * lift, cx = X((e.x0 + e.x1) / 2), cy = Y((e.y0 + e.y1) / 2);
          g.save(); g.shadowColor = `rgba(15,18,10,${.18 + .22 * lift})`; g.shadowBlur = (.9 + 3.4 * lift) * R; g.shadowOffsetY = (.25 + 2.4 * lift) * R;
          if (x) { g.translate(X(op.at), cy); g.scale(s, grow); g.translate(-X(op.at), -cy); } else { g.translate(cx, Y(op.at)); g.scale(grow, s); g.translate(-cx, -Y(op.at)); }
          g.drawImage(hold, 0, 0); g.restore();
        } else if (op.roll) {
          const e = F.edges(m.before.layers), r = m.after.rolled, y = mix(op.roll === 'up' ? e.y1 : e.y0, r.y, t);
          if (!r.hood) g.globalAlpha = 1 - ramp(.94, 1, t);
          flatPart(g, pic.flat, op.roll, y); g.globalAlpha = 1;
          roll(g, pic.under, op.roll, e, op.dia, r.y, t, 0);
        } else if (op.cuff) {
          const r = m.before.rolled, over = r.hood ? ramp(.5, 1, t) : t;
          if (r.hood && t < .5) flatPart(g, pic.flat, r.way, r.y, 1 - ramp(0, .5, t) * .98);
          roll(g, pic.under, r.way, F.edges(m.before.layers), r.dia * (1 + .06 * Math.sin(Math.PI * t)), r.y, 1, over);
        }
        p < 1 ? requestAnimationFrame(tick) : ok();
      };
      requestAnimationFrame(tick);
    });
  }
  async function go(n, jump = false) {
    n = Math.min(plan.steps.length, Math.max(0, n));
    const me = ++run, step = !jump && !still() && n === at + 1 ? plan.steps[n - 1] : null;
    at = n; onStep(n);
    if (!size()) return false;
    if (step) for (const m of step.moves) { await play(m, me); if (me !== run) return false; }
    rest(states[n], scene(states[n]));
    return me === run;
  }
  return { go, get at() { return at; }, get last() { return plan.steps.length; }, stop() { run++; }, redraw() { if (now && size()) rest(now.s, now.pic); } };
}

/* ---------- the finished bundle, cropped, for the bag ---------- */
const bundles = new Map();
async function bundle(item) {
  const src = await Art.make(item), key = [src, item.type, item.fabric || ''].join('|');
  if (!bundles.has(key)) {
    if (bundles.size > 80) bundles.delete(bundles.keys().next().value);
    bundles.set(key, (async () => {
      const C = await cloth(item, 300), plan = C.G && F.guide(item, 'bag', C.G);
      if (!plan) return C.front;
      const s = plan.end, e = frameOf(s), R = Math.min(1 / C.G.scale, 5), l = F.edges(s.layers), W = { x0: l.x0 - 2, x1: l.x1 + 2, y0: l.y0 - 2, y1: l.y1 + 2 };
      if (s.rolled) return cylinder(pile(turned(s.layers), C, W, R), W, R, s.rolled.x, s.rolled.long, s.rolled.dia, e.y0, smooth(l), s.rolled.cuffed ? 1 : 0);
      return pile(s.layers, C, W, R);
    })().catch(() => null));
  }
  return bundles.get(key);
}

/* ---------- the bag, opened on a bed ---------- */
/* resolves light-dark() colours through a real element */
const shade = name => { const i = document.createElement('i'); i.style.color = `var(${name})`; document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; };
const MARGIN = { x: 5, y: 3 };
const ratio = space => (space.x + MARGIN.x * 2) / (space.y + MARGIN.y * 2);
/* draws layer n with the ones under it showing faintly. find: id to item */
async function bagMap(canvas, B, n, find) {
  const layer = B.layers[n], pics = new Map(), want = [...layer.slots, ...(n ? B.layers[n - 1].slots : [])].filter(s => !s.extra && !s.edge);
  const draw = () => {
    const r = canvas.getBoundingClientRect(), d = Math.min(2, root.devicePixelRatio || 1); if (!r.width || !canvas.isConnected) return;
    const o = make(r.width * d, r.height * d), g = o.getContext('2d'), k = o.width / (B.space.x + MARGIN.x * 2), S = v => v * k, ink = '#15180f';
    g.translate(S(MARGIN.x), S(MARGIN.y)); g.imageSmoothingQuality = 'high';
    /* shell, zipper, lining */
    if (B.wheels) { g.fillStyle = shade('--soft'); for (const y of [.16, .84]) { round(g, S(-4.4), S(B.space.y * y - 2.4), S(3.4), S(4.8), S(1)); g.fill(); } g.strokeStyle = '#8d9288'; g.lineWidth = S(1); round(g, S(B.space.x + 1), S(B.space.y * .36), S(3.2), S(B.space.y * .28), S(1)); g.stroke(); }
    else { g.strokeStyle = shade('--shell2'); g.lineWidth = S(1.6); g.lineCap = 'round'; g.beginPath(); g.arc(S(B.space.x + .8), S(B.space.y / 2), S(3), -1.3, 1.3); g.stroke(); }
    g.fillStyle = shade('--shell'); round(g, S(-1.7), S(-1.7), S(B.space.x + 3.4), S(B.space.y + 3.4), S(3.4)); g.fill();
    g.strokeStyle = shade('--nickel'); g.lineWidth = S(.5); g.setLineDash([S(.45), S(.35)]); round(g, S(-.9), S(-.9), S(B.space.x + 1.8), S(B.space.y + 1.8), S(2.8)); g.stroke(); g.setLineDash([]);
    g.fillStyle = shade('--lining'); round(g, 0, 0, S(B.space.x), S(B.space.y), S(2)); g.fill();
    g.save(); round(g, 0, 0, S(B.space.x), S(B.space.y), S(2)); g.clip();
    const put = s => {
      const p = s.at, it = !s.extra && find(s.id);
      if (s.edge) { g.strokeStyle = it ? it.color : '#444'; g.lineWidth = S(1.5); round(g, S(.9), S(.9), S(B.space.x - 1.8), S(B.space.y - 1.8), S(1.6)); g.stroke(); g.fillStyle = '#d9d4c5'; g.fillRect(S(B.space.x * .62), S(.05), S(2.6), S(1.9)); return; }
      const c = pics.get(s.id), m = .35, w = S(p.w - m * 2), h = S(p.h - m * 2);
      g.save(); g.translate(S(p.x + p.w / 2), S(p.y + p.h / 2));
      if (s.extra || !it) {
        g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = S(.8); g.shadowOffsetY = S(.3); g.fillStyle = '#eef0e8'; round(g, -w / 2, -h / 2, w, h, S(1.6)); g.fill(); g.shadowColor = 'transparent';
        g.strokeStyle = '#8d9288'; g.lineWidth = S(.3); g.setLineDash([S(.6), S(.4)]); round(g, -w / 2 + S(.8), -h / 2 + S(.8), w - S(1.6), h - S(1.6), S(1)); g.stroke(); g.setLineDash([]);
        const tall = h > w * 1.3; if (tall) g.rotate(-Math.PI / 2); g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; const text = s.name.replace(/^\d+ (pairs of )?/, ''), room = (tall ? h : w) - S(2.4); let f = Math.min(S(2.6), 17 * d); g.font = `640 ${f}px Archivo, system-ui, sans-serif`; const wide = g.measureText(text).width; if (wide > room) { f *= room / wide; g.font = `640 ${f}px Archivo, system-ui, sans-serif`; } g.fillText(E.cap(text), 0, 0);
      } else if (!c) { g.fillStyle = it.color; g.globalAlpha = .85; round(g, -w / 2, -h / 2, w, h, S(1)); g.fill(); }
      else {
        g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = S(.9); g.shadowOffsetY = S(.35);
        const across = c.width >= c.height, flat = p.w >= p.h, spin = across !== flat; if (spin) g.rotate(s.turned ? Math.PI / 2 : -Math.PI / 2); else if (s.turned) g.rotate(Math.PI);
        const a = spin ? h : w, b = spin ? w : h, f = Math.min(a / c.width, b / c.height) * (s.how === 'shape' || s.how === 'flat' ? 1 : 1.04), stretch = s.how === 'roll' ? [a, Math.min(b, c.height * a / c.width * 1.25)] : [c.width * f, c.height * f];
        g.drawImage(c, -stretch[0] / 2, -stretch[1] / 2, ...stretch);
      }
      g.restore();
    };
    if (n && layer.key !== 'last') { B.layers[n - 1].slots.forEach(put); g.fillStyle = shade('--lining'); g.globalAlpha = .62; g.fillRect(0, 0, S(B.space.x), S(B.space.y)); g.globalAlpha = 1; }
    layer.slots.filter(s => s.edge).forEach(put); layer.slots.filter(s => !s.edge).forEach(put);
    g.restore();
    canvas.width = o.width; canvas.height = o.height; canvas.getContext('2d').drawImage(o, 0, 0);
  };
  draw();
  for (const s of want) { const it = find(s.id); if (!it || pics.has(s.id)) continue; const c = await bundle(it); if (!canvas.isConnected) return; if (c) pics.set(s.id, c); }
  draw(); canvas.dataset.ready = '1';
}
root.FoldShow = { cloth, player, bundle, bagMap, ratio, still };
})(self);
