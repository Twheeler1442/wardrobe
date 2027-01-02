/* LOADOUT engine. Pure functions, no DOM, no network.
   Outfits are scored by this code. Claude is only used to read requests and photos. */
(function (root) {
'use strict';

/* ---------- garment knowledge ----------
   f: formality 1 gym to 5 formal   clo: insulation   rain: 0 to 1
   vol: packed litres               wash: wears before it needs washing */
const T = (slot, label, f, clo, vol, wash, rain = 0, x = {}) => ({ slot, label, f, clo, vol, wash, rain, ...x });
const TYPES = {
  tee: T('top', 'T-shirt', 2, .10, .8, 1), tank: T('top', 'Tank', 1, .06, .5, 1), longsleeve: T('top', 'Long-sleeve tee', 2.1, .16, 1, 1),
  henley: T('top', 'Henley', 2.2, .18, 1, 2), polo: T('top', 'Polo', 3, .12, .9, 1), oxford: T('top', 'Button-down', 3.7, .2, 1, 2), flannel: T('top', 'Flannel shirt', 2.3, .3, 1.6, 3),
  sweater: T('mid', 'Sweater', 3.3, .36, 2.6, 6, 0, { knit: 1 }), quarterzip: T('mid', 'Quarter zip', 3, .38, 2.4, 5, 0, { knit: 1 }), hoodie: T('mid', 'Hoodie', 1.8, .42, 3, 4), cardigan: T('mid', 'Cardigan', 3.4, .36, 2.6, 6, 0, { knit: 1 }),
  denimjacket: T('outer', 'Denim jacket', 2.2, .38, 3, 20, .1, { denim: 1 }), bomber: T('outer', 'Bomber', 2.7, .55, 4, 25, .4), fieldjacket: T('outer', 'Field jacket', 2.4, .6, 4.5, 25, .5), puffer: T('outer', 'Puffer', 2.2, 1.15, 5, 30, .5),
  vest: T('outer', 'Puffer vest', 2.3, .5, 3, 25, .3), shell: T('outer', 'Rain shell', 2, .35, 2, 25, 1), parka: T('outer', 'Parka', 2.2, 1.55, 8, 30, .8), blazer: T('mid', 'Blazer', 4.2, .36, 4, 12, 0), overcoat: T('outer', 'Overcoat', 4.2, 1.1, 7, 40, .3),
  jeans: T('bottom', 'Jeans', 2.6, .26, 2.2, 8, 0, { denim: 1 }), chinos: T('bottom', 'Chinos', 3.3, .22, 1.8, 4), trousers: T('bottom', 'Dress pants', 4.4, .24, 1.8, 6), joggers: T('bottom', 'Joggers', 1.5, .26, 1.8, 2),
  cargo: T('bottom', 'Cargo pants', 1.9, .26, 2.2, 4), shorts: T('bottom', 'Shorts', 2, .09, 1, 3, 0, { short: 1 }), gymshorts: T('bottom', 'Gym shorts', 1, .06, .6, 1, 0, { short: 1 }),
  sneaker: T('shoes', 'Sneakers', 2.6, .04, 3.6, 0, .2), runner: T('shoes', 'Running shoes', 1.2, .04, 3.6, 0, .2), chelsea: T('shoes', 'Dress boots', 3.5, .1, 4.6, 0, .7, { boot: 1 }), workboot: T('shoes', 'Work boots', 2.3, .13, 6, 0, .9, { boot: 1 }),
  derby: T('shoes', 'Dress shoes', 4.6, .06, 4, 0, .3), loafer: T('shoes', 'Loafers', 3.9, .05, 3.2, 0, .2),
  belt: T('belt', 'Belt', 3, 0, .4, 0), cap: T('hat', 'Cap', 1.6, .03, .8, 10), beanie: T('hat', 'Beanie', 2, .14, .4, 12),
};
const SLOTS = ['outer', 'mid', 'top', 'bottom', 'shoes', 'belt', 'hat'];
const CORE = ['outer', 'mid', 'top', 'bottom', 'shoes'];
const OCC = {
  weekend: { label: 'Weekend', t: 2.2, tol: 1.6 }, work: { label: 'Work', t: 3.4, tol: 1.4 }, dinner: { label: 'Dinner', t: 3.5, tol: 1.5 },
  outdoors: { label: 'Outdoors', t: 1.9, tol: 1.1 }, formal: { label: 'Formal', t: 4.4, tol: 1.0 }, gym: { label: 'Gym', t: 1.1, tol: 1.0, free: .25 },
};
const BAGS = { backpack: { label: 'Backpack', cap: 22 }, carryon: { label: 'Carry-on', cap: 38 }, checked: { label: 'Checked bag', cap: 85 } };
const GOOD = .905;          // a look at or above this counts as a good outfit
const THIN = 12;            // fewer good outfits than this and the situation is thin
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const sig = z => 1 / (1 + Math.exp(-z));

/* ---------- colour ---------- */
function oklch(hex) {
  const h = String(hex || '#888888').replace('#', ''), v = [0, 2, 4].map(i => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
  const [r, g, b] = v, l = Math.cbrt(.4122 * r + .5363 * g + .0515 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b);
  const L = .2105 * l + .7936 * m - .0041 * s, A = 1.978 * l - 2.4286 * m + .4506 * s, B = .0259 * l + .7828 * m - .8087 * s;
  return { L, C: Math.hypot(A, B), H: (Math.atan2(B, A) * 180 / Math.PI + 360) % 360, A, B };
}
const NAMES = { black: '#17181a', charcoal: '#3b3d41', grey: '#85888c', 'light grey': '#c4c6c8', white: '#f4f3ef', cream: '#e6dcc3', navy: '#1f2a44', 'dark blue': '#2c4468', blue: '#3b66a8', 'light blue': '#adc6e4', denim: '#4a6a92', teal: '#2a6a6c', green: '#3f7d4b', 'dark green': '#24392f', olive: '#5c6142', sage: '#9aa88a', tan: '#c4a57c', camel: '#b8864e', brown: '#5a3622', 'dark brown': '#35231b', rust: '#b4572a', orange: '#e0682a', yellow: '#e2b93b', red: '#b3302c', burgundy: '#6b1f2e', pink: '#e8b9bd', purple: '#5f4480', khaki: '#8b8259' };
const NAMED = Object.entries(NAMES).map(([n, h]) => [n, oklch(h)]);
const dE = (a, b) => Math.hypot(a.L - b.L, (a.A - b.A) * 1.6, (a.B - b.B) * 1.6);
function colorName(hex) { const c = oklch(hex); let best = 'grey', d = 9; for (const [n, k] of NAMED) { const e = dE(c, k); if (e < d) { d = e; best = n; } } return best; }

/* one numeric record per garment, computed once per run */
function prep(it, now) {
  const t = TYPES[it.type]; if (!t) return null;
  const c = oklch(it.color), blueN = c.H > 235 && c.H < 285 && c.L < .56 && c.C < .115, earth = c.H > 35 && c.H < 135 && c.C < .115 && c.C > .025;
  const raw = clamp((c.C - .045) / .1), ch = raw * (blueN || earth ? .3 : 1);
  const days = it.last ? Math.max(0, Math.round((now - new Date(it.last + 'T12:00')) / 864e5)) : 60;
  const rest = t.slot === 'top' || t.slot === 'mid' ? 6 : t.slot === 'bottom' ? 3 : 2;
  return { it, id: it.id, type: it.type, slot: t.slot, f: it.f ?? t.f, clo: it.clo ?? t.clo, rain: t.rain, ...c, ch, blueN: blueN ? 1 : 0, earth: earth && c.L > .2 ? 1 : 0, black: c.L < .27 && c.C < .03 ? 1 : 0,
    pat: it.pattern && it.pattern !== 'solid' && it.pattern !== 'heather' ? 1 : 0, denim: t.denim ? 1 : 0, boot: t.boot ? 1 : 0, knit: t.knit ? 1 : 0, short: t.short ? 1 : 0, fresh: clamp(days / rest, .15, 1), days, love: it.love || 0 };
}

/* ---------- weather ---------- */
const need = F => clamp((76 - F) / 24, F > 76 ? .12 : .25, 3.1);
const coldOf = w => w.lo + .35 * (w.hi - w.lo);
function warmth(all, inner, w) {
  const cold = coldOf(w), n = need(cold), warm = need(Math.min(w.hi, 70)), slack = cold > 70 ? .19 : .32;
  const short = Math.max(0, n - all - .12), over = Math.max(0, all - n - slack), hot = Math.max(0, inner - warm - .6);
  return Math.exp(-((short / .34) ** 2) - (over / .55) ** 2 - (hot / .35) ** 2);
}
/* temperature range an outfit covers, with and without its outer layer */
const comfort = look => { const o = look.outer ? look.outer.clo ?? TYPES[look.outer.type].clo : 0, all = CORE.concat('hat').reduce((s, k) => s + (look[k] ? look[k].clo ?? TYPES[look[k].type].clo : 0), 0); return { from: Math.round(76 - 24 * (all + .12)), to: Math.round(Math.min(90, 76 - 24 * Math.max(0, all - o - .55))) }; };

/* ---------- style ---------- */
const HUE = [[0, .97], [25, .93], [60, .8], [95, .5], [130, .62], [160, .88], [180, .92]];
function hueFit(d) { d = Math.abs(d) % 360; if (d > 180) d = 360 - d; for (let i = 1; i < HUE.length; i++) if (d <= HUE[i][0]) { const [a, x] = HUE[i - 1], [b, y] = HUE[i]; return x + (y - x) * (d - a) / (b - a); } return .9; }
/* Starts at a pass mark, then earns or loses points on rules a stylist would name. */
function style(o, m, t, b, s, cold = 60) {
  const v = [o, m, t, b, s]; let q = .8, sum = 0, pats = 0, lo = 9, hi = 0, loud = 0, earth = 0, blue = 0, knit = 0;
  for (let i = 0; i < 5; i++) { const a = v[i]; if (!a) continue; sum += a.ch; pats += a.pat; earth += a.earth; blue += a.blueN; knit += a.knit; if (a.ch > .4) loud++; if (a.f < lo) lo = a.f; if (a.f > hi) hi = a.f; if (a.ch > .05) for (let j = i + 1; j < 5; j++) { const c = v[j]; if (c && c.ch > .05) q -= Math.sqrt(a.ch * c.ch) * (1 - hueFit(a.H - c.H)) * .9; } }
  const up = o || m || t, dl = Math.abs(up.L - b.L), smart = m && m.type === 'blazer' || o && o.f > 3.8;
  if (dl > .2 && dl < .62) q += .07; else if (dl > .1) q += .03;                       // clear split between top and bottom
  if (loud === 1) q += .05; else if (!loud && pats === 1) q += .05;                     // one thing to look at
  if (earth && blue) q += .04;                                                          // navy or denim with tan, brown or olive
  if (s.black && (b.black || up.black) || s.earth && earth > 1 || s.L > .85 && (t.L > .82 || m && m.L > .82)) q += .05; // shoes echo something
  if (knit && (b.denim || s.boot)) q += .02;
  if (sum > 1.5) q -= (sum - 1.5) * .28;
  if (dl > .035 && dl < .1 && up.L < .5 && !(up.denim && b.denim) && !(up.black && b.black)) q -= .16;   // two darks that nearly match
  if (up.black && b.blueN && b.L < .34 || b.black && up.blueN && up.L < .34) q -= .1;
  if (s.black && earth > 1 || s.earth && s.L < .6 && b.black) q -= .06;
  if (o && o.denim && b.denim) q -= dl > .16 ? .1 : .26;
  if (m && Math.abs(m.L - t.L) < .07 && Math.abs(m.C - t.C) < .03 && m.pat + t.pat === 0 && !m.black) q -= .06;
  if (m && t.type === 'flannel') q -= m.type === 'hoodie' ? .08 : .14;
  if (m && t.type === 'polo') q -= .07;
  if (pats > 1) q -= .26 * (pats - 1);
  if (b.short) { if (s.boot) q -= .3; if (o) q -= .12; if (m) q -= m.type === 'hoodie' ? .04 : .2; if (s.f > 3.6) q -= .12; if (cold < 52) q -= .5; }
  if (b.type === 'gymshorts' && s.type !== 'runner') q -= .2;
  if (m && m.type === 'hoodie' && o && o.f > 3.8) q -= .2;
  if (t.type === 'tank' && (m || b.f > 2.2)) q -= .3;
  if (smart) { if (s.type === 'runner') q -= .4; if (t.f < 2.6) q -= .06; if (t.type === 'flannel') q -= .1; if (o && o.f < 2.6) q -= .12; }
  if (m && m.type === 'blazer' && t.type === 'oxford' && b.type === 'trousers' && s.f > 3.3) q += .1;    // the tailored standard
  if (s.type === 'derby' && b.denim) q -= .14;
  const spread = hi - lo; if (spread > 1.3) q *= Math.exp(-(((spread - 1.3) / 1.2) ** 2));
  return clamp(q, .02, 1);
}

/* ---------- taste: Bayesian preference model ----------
   P(you pick A over B) = sigmoid(w . (phi(A) - phi(B))). Full-covariance online update,
   so the app knows both what you like and how sure it is. */
const FEATS = [['Dark outfits', 'Light outfits'], ['High contrast', 'Low contrast'], ['Color', 'Neutrals'], ['Earth tones', 'No earth tones'], ['Black', 'No black'], ['Navy and denim blue', 'Little blue'], ['Patterns', 'Solids'], ['Jeans', 'Other pants'], ['Layers', 'Fewer layers'], ['Dressier', 'More casual'], ['Mixing dressy and casual', 'One dress level'], ['Boots', 'Low shoes'], ['Tonal, one shade', 'Varied shades'], ['Knitwear', 'No knitwear']];
const D = FEATS.length, PRIOR = 1.6;
function phi(o, m, t, b, s, out = new Float64Array(D)) {
  const up = o || m || t; let n = 0, L = 0, L2 = 0, ch = 0, e = 0, k = 0, bl = 0, p = 0, f = 0, lo = 9, hi = 0;
  for (const a of [o, m, t, b, s]) if (a) { n++; L += a.L; L2 += a.L * a.L; ch += a.ch; e += a.earth; k += a.black; bl += a.blueN; p += a.pat; f += a.f; if (a.f < lo) lo = a.f; if (a.f > hi) hi = a.f; }
  L /= n; const sd = Math.sqrt(Math.max(0, L2 / n - L * L));
  out[0] = (.55 - L) * 2.4; out[1] = Math.abs(up.L - b.L) * 1.6; out[2] = Math.min(1, ch / 1.1); out[3] = e / n * 1.4; out[4] = k / n * 1.4; out[5] = bl / n * 1.4; out[6] = p ? 1 : 0;
  out[7] = b.type === 'jeans' ? .8 : 0; out[8] = ((o ? 1 : 0) + (m ? 1 : 0)) / 2; out[9] = (f / n - 2.8) / 1.2; out[10] = Math.min(1, (hi - lo) / 2); out[11] = s.boot ? .8 : 0; out[12] = 1 - Math.min(1, sd * 3.2 + ch * .4); out[13] = m && m.knit ? .8 : 0;
  return out;
}
const Taste = {
  fresh() { const S = Array(D * D).fill(0); for (let i = 0; i < D; i++) S[i * D + i] = PRIOR; return { mu: Array(D).fill(0), S, n: 0, log: [] }; },
  _Sx(t, x) { const r = new Float64Array(D); for (let i = 0; i < D; i++) { let v = 0; for (let j = 0; j < D; j++) v += t.S[i * D + j] * x[j]; r[i] = v; } return r; },
  stats(t, x) { let m = 0, v = 0; const Sx = Taste._Sx(t, x); for (let i = 0; i < D; i++) { m += t.mu[i] * x[i]; v += x[i] * Sx[i]; } return { m, v, Sx }; },
  prob(t, x) { const { m, v } = Taste.stats(t, x); return sig(m / Math.sqrt(1 + Math.PI * v / 8)); },
  /* win and lose are phi vectors; w below 1 marks softer evidence such as skipping a look */
  learn(t, win, lose, w = 1, track = true) {
    const x = win.map ? Float64Array.from(win, (a, i) => a - lose[i]) : win, { m, v, Sx } = Taste.stats(t, x), p = sig(m), s = p * (1 - p) * w, g = 1 + s * v;
    const call = Taste.prob(t, x), mu = t.mu.map((a, i) => a + Sx[i] * (1 - p) * w / g), S = t.S.slice();
    for (let i = 0; i < D; i++) for (let j = 0; j < D; j++) S[i * D + j] -= s / g * Sx[i] * Sx[j];
    return { mu, S, n: t.n + (track ? 1 : 0), log: track ? t.log.concat(+call.toFixed(3)).slice(-60) : t.log };
  },
  /* expected information from showing this pair (BALD, in bits) */
  info(t, x) { const { m, v } = Taste.stats(t, x), M = m * .6267, V = v * .3927, C = Math.PI * Math.LN2 / 2, p = Taste.prob(t, x), H = p <= 0 || p >= 1 ? 0 : -(p * Math.log2(p) + (1 - p) * Math.log2(1 - p)); return Math.max(0, H - Math.sqrt(C / (V + C)) * Math.exp(-M * M / (2 * (V + C)))); },
  sure(t) { let s = 0; for (let i = 0; i < D; i++) s += t.S[i * D + i]; return clamp(1 - Math.sqrt(s / (D * PRIOR))); },
  weights(t) { return FEATS.map((n, i) => { const sd = Math.sqrt(t.S[i * D + i]); return { i, name: n[t.mu[i] >= 0 ? 0 : 1], pos: n[0], neg: n[1], mu: t.mu[i], sd, z: t.mu[i] / sd }; }); },
  sample(t, rnd) { const L = chol(t.S), z = Array.from({ length: D }, () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd())); return t.mu.map((m, i) => { let v = m; for (let j = 0; j <= i; j++) v += L[i * D + j] * z[j]; return v; }); },
  calls(t, k = 12) { const l = t.log.slice(-k); return { hit: l.filter(p => p > .5).length, of: l.length }; },
};
function chol(S) { const L = new Float64Array(D * D); for (let i = 0; i < D; i++) for (let j = 0; j <= i; j++) { let s = S[i * D + j]; for (let k = 0; k < j; k++) s -= L[i * D + k] * L[j * D + k]; L[i * D + j] = i === j ? Math.sqrt(Math.max(s, 1e-9)) : s / L[j * D + j]; } return L; }

/* ---------- scoring ---------- */
const weightsFor = sure => { const t = .08 + .24 * sure, r = 1 - t; return { warm: .28 * r / .86, dress: .24 * r / .86, style: .25 * r / .86, fresh: .09 * r / .86, taste: t }; };
function dressFit(a, oc) { const d = Math.max(0, Math.abs(a.f - oc.t) - (oc.free ?? .75)); return Math.exp(-((d / 1.05) ** 2)); }
function rainFit(o, s, w) { const p = clamp((w.rain || 0) / 100); return 1 - p * p * (1 - .5 * s.rain - .5 * (o ? o.rain : 0)) * .7; }

/* Scores every combination that passes the hard rules.
   ctx {occ, hi, lo, rain, now, noFresh}   opt {taste, hold:{slot:item id}, ban:Set, keep, count, need} */
function generate(items, ctx, opt = {}) {
  const now = ctx.now || new Date(), oc = OCC[ctx.occ] || OCC.weekend, w = { hi: ctx.hi, lo: ctx.lo, rain: ctx.rain || 0 }, taste = opt.taste || Taste.fresh();
  const W = weightsFor(Taste.sure(taste)), hold = opt.hold || {}, ban = opt.ban || new Set(), mu = opt.mu || taste.mu, floor = opt.count ? GOOD : opt.floor ?? .3, tone = opt.shift || 0, occ = tone ? { ...oc, t: oc.t + tone } : oc;
  const P = { outer: [], mid: [], top: [], bottom: [], shoes: [], belt: [], hat: [] };
  for (const it of items) { const p = prep(it, now); if (!p || ban.has(it.id)) continue; const held = hold[p.slot] === it.id; if (hold[p.slot] && hold[p.slot] !== 'none' && !held) continue; if (hold[p.slot] === 'none' || opt.only && p.slot === opt.only.slot && it.id !== opt.only.id) continue;
    if (!held && !opt.anyState && it.status && it.status !== 'clean') continue;
    if (!held && p.slot !== 'belt' && p.slot !== 'hat' && Math.abs(p.f - occ.t) > occ.tol) continue;
    p.d = held && !opt.rate ? 1 : dressFit(p, occ); if (ctx.noFresh) p.fresh = 1; P[p.slot].push(p); }
  const must = k => hold[k] && hold[k] !== 'none' || opt.only && opt.only.slot === k, O = must('outer') ? P.outer : [null, ...P.outer], M = must('mid') ? P.mid : [null, ...P.mid];
  const size = () => O.length * M.length * P.top.length * P.bottom.length * P.shoes.length; let capped = false;
  while (size() > (opt.max || 400000)) { capped = true; const big = [O, M, P.top, P.bottom, P.shoes].sort((a, b) => b.length - a.length)[0]; let k = 0, v = 9; big.forEach((a, i) => { if (a && a.d * (.6 + .4 * a.fresh) < v) { v = a.d * (.6 + .4 * a.fresh); k = i; } }); big.splice(k, 1); }
  const cold = coldOf(w), need1 = need(cold), dressy = oc.t > 4, hatClo = cold < 40 && !dressy && oc.t > 1.2 && P.hat.some(h => h.type === 'beanie') ? .14 : 0, x = new Float64Array(D), out = []; let tried = 0, good = 0, min = floor; const keep = opt.keep || 300, per = opt.count ? new Map() : null;
  for (const o of O) for (const m of M) for (const b of P.bottom) for (const s of P.shoes) {
    const base = (o ? o.clo : 0) + (m ? m.clo : 0) + b.clo + s.clo, r = rainFit(o, s, w);
    for (const t of P.top) {
      tried++; const all = base + t.clo, hat = all < need1 + .1 ? hatClo : 0;
      const wa = Math.max(.001, warmth(all + hat, all - (o ? o.clo : 0) - (m && m.type === 'blazer' ? .16 : 0), w) * r); let tot = wa ** W.warm; if (tot < min) continue;
      const n = 3 + (o ? 1 : 0) + (m ? 1 : 0), dr = ((o ? o.d : 1) * (m ? m.d : 1) * t.d * b.d * s.d) ** (1.6 / n) * (dressy && !(m && m.type === 'blazer') ? .5 : 1) * (b.short && occ.t > 3.1 ? .4 : 1); tot *= dr ** W.dress; if (tot < min) continue;
      const st = style(o, m, t, b, s, cold); tot *= st ** W.style; if (tot < min) continue;
      const fr = ctx.noFresh ? 1 : (t.fresh * 2 + b.fresh + s.fresh * .5 + (m ? m.fresh * 1.5 : 0) + (o ? o.fresh * .3 : 0)) / (3.5 + (m ? 1.5 : 0) + (o ? .3 : 0)); tot *= fr ** W.fresh; if (tot < min) continue;
      phi(o, m, t, b, s, x); let z = 0; for (let i = 0; i < D; i++) z += mu[i] * x[i]; z += .35 * (t.love + b.love + s.love + (m ? m.love : 0) + (o ? o.love : 0)); const ta = .3 + .7 * sig(z * 1.1); tot *= ta ** W.taste; if (tot < min) continue;
      if (opt.count) { good++; for (const a of [o, m, t, b, s]) if (a) per.set(a.id, (per.get(a.id) || 0) + 1); if (opt.need && good >= opt.need) return { good, per, tried }; continue; }
      out.push({ s: tot, v: [o, m, t, b, s], p: { warm: wa, dress: dr, style: st, taste: ta, fresh: fr }, hat: hat > 0 });
      if (out.length > keep * 4) { out.sort((a, b) => b.s - a.s); out.length = keep; min = Math.max(floor, out[keep - 1].s); }
    }
  }
  if (opt.count) return { good, per, tried };
  out.sort((a, b) => b.s - a.s); out.length = Math.min(out.length, keep);
  return { tried, capped, W, looks: out.map(l => finish(l, P, occ, w)) };
}
function finish(l, P, oc, w) {
  const [o, m, t, b, s] = l.v, L = { outer: o, mid: m, top: t, bottom: b, shoes: s };
  if (oc.t > 2.5 && t.f >= 2 && !b.short && P.belt.length && b.type !== 'joggers') { const lead = s.black || s.earth ? s : b.black ? { L: .22, A: 0, B: 0 } : { L: .4, A: .05, B: .06 }; L.belt = P.belt.slice().sort((x, y) => dE(x, lead) - dE(y, lead))[0]; }
  if (l.hat) L.hat = P.hat.filter(h => h.type === 'beanie')[0]; else if ((oc.t < 2.05 && w.hi > 60) && P.hat.some(h => h.type === 'cap')) L.hat = P.hat.find(h => h.type === 'cap');
  const look = {}; for (const k of SLOTS) if (L[k]) look[k] = L[k].it;
  return { look, score: l.s, parts: l.p, phi: Array.from(phi(o, m, t, b, s)), key: l.v.map(a => a ? a.id : '-').join('|') };
}
/* Scores one outfit someone put together by hand. Nothing is ruled out: a poor match is a low score. */
function rate(look, ctx, taste) {
  const hold = Object.fromEntries(CORE.map(k => [k, look[k] ? look[k].id : 'none']));
  if (!look.top || !look.bottom || !look.shoes) return null;
  const r = generate(CORE.map(k => look[k]).filter(Boolean), ctx, { taste, hold, anyState: true, rate: true, floor: 0 }).looks[0];
  return r ? { ...r, look: { ...look } } : null;
}
const idsOf = L => SLOTS.filter(k => L.look[k]).map(k => L.look[k].id);
const overlap = (a, b) => CORE.filter(k => a.look[k] && b.look[k] && a.look[k].id === b.look[k].id).length / 5 + ((a.look.top.id === b.look.top.id) + (a.look.bottom.id === b.look.bottom.id)) * .12;

/* three looks: the best, a different one that is nearly as good, and one that tests your taste */
function threeLooks(items, ctx, opt = {}) {
  const r = generate(items, ctx, opt), L = r.looks; if (!L.length) return { ...r, picks: [] };
  const seen = opt.seen || new Set(), pool = L.filter(l => !seen.has(l.key)), a = (pool.length ? pool : L)[0], picks = [{ ...a, role: 'Best match' }];
  const far = l => Math.max(...picks.map(p => overlap(p, l)));
  const b = L.filter(l => far(l) < .45 && !seen.has(l.key)).sort((x, y) => (y.score - far(y) * .12) - (x.score - far(x) * .12))[0] || L[1]; if (b) picks.push({ ...b, role: 'Different direction' });
  const taste = opt.taste || Taste.fresh(), c = L.filter(l => far(l) < .5 && l.score > a.score * .84 && !seen.has(l.key)).map(l => [l, Taste.info(taste, Float64Array.from(l.phi, (v, i) => v - a.phi[i]))]).sort((x, y) => y[1] - x[1])[0];
  if (c) picks.push({ ...c[0], role: 'Wild card' }); return { ...r, picks };
}
/* the pair whose answer would teach the model the most */
function pickPair(items, ctx, taste, seen = new Set(), rnd = Math.random) {
  const L = generate(items, { ...ctx, noFresh: true }, { taste: Taste.fresh(), anyState: true, keep: 1600, floor: .5 }).looks; if (L.length < 2) return null;
  const S = []; for (let i = 0; i < 70 && L.length; i++) S.push(L[Math.floor(rnd() * L.length)]); let best = null, v = -1;
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) { const a = S[i], b = S[j]; if (a.key === b.key || overlap(a, b) > .5 || seen.has(a.key + b.key)) continue; const g = Taste.info(taste, Float64Array.from(a.phi, (q, k) => q - b.phi[k])) + rnd() * .012; if (g > v) { v = g; best = [a, b]; } }
  return best && { a: best[0], b: best[1], bits: v };
}

/* ---------- two tabs, one closet ----------
   base is what both started from, mine is this tab, theirs is what is saved now. Keeps the changes from
   both. If both changed the same piece, this tab wins. */
function merge(base, mine, theirs) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), by = S => new Map((S && S.items || []).map(i => [i.id, i])), B = by(base), M = by(mine), T = by(theirs), out = { ...theirs };
  for (const k of Object.keys(mine)) if (k !== 'items' && !same(mine[k], base && base[k])) out[k] = mine[k];
  out.items = [...new Set([...M.keys(), ...T.keys()])].flatMap(id => {
    const b = B.get(id), m = M.get(id), t = T.get(id);
    if (m && t) return [b && same(m, b) ? t : m];
    if (m) return b && same(m, b) ? [] : [m];     // gone over there: stays gone, unless it was changed here
    return b && same(t, b) ? [] : [t];            // gone here: stays gone, unless it was changed over there
  });
  return out;
}

/* ---------- plain-language reasons ---------- */
function reasons(L, ctx, taste, now = new Date()) {
  const k = L.look, c = comfort(k), out = [], lc = i => i.name.toLowerCase(), v = CORE.map(s => k[s]).filter(Boolean).map(i => prep(i, now));
  out.push({ part: 'warm', text: k.outer ? `Covers about ${c.from} to ${c.to}°F. Take the ${TYPES[k.outer.type].label.toLowerCase()} off indoors.` : `Comfortable from about ${c.from} to ${c.to}°F with no jacket.` });
  if (ctx.rain >= 40) out.push({ part: 'warm', text: TYPES[k.shoes.type].rain >= .6 || k.outer && TYPES[k.outer.type].rain >= .6 ? 'Handles the rain.' : 'Weak in rain. Swap the shoes or add the shell if it holds.' });
  const loud = v.filter(p => p.ch > .4), pat = v.filter(p => p.pat);
  out.push({ part: 'style', text: loud.length > 1 ? `${cap(lc(loud[0].it))} and ${lc(loud[1].it)} carry the color; the rest stays quiet.` : loud.length ? `${cap(lc(loud[0].it))} is the only strong color.` : pat.length ? `All quiet colors, so the ${lc(pat[0].it)} can do the talking.` : `All neutrals: ${[...new Set(v.map(p => colorName(p.it.color)))].slice(0, 3).join(', ')}.` });
  const f = v.map(p => p.f), oc = OCC[ctx.occ] || OCC.weekend, off = v.slice().sort((a, b) => Math.abs(b.f - oc.t) - Math.abs(a.f - oc.t))[0];
  out.push({ part: 'dress', text: L.parts.dress > .9 ? `Right dress level for ${oc.label.toLowerCase()}.` : `The ${lc(off.it)} ${off.f < oc.t ? 'dresses it down' : 'dresses it up'} a little for ${oc.label.toLowerCase()}.` });
  if (taste && taste.n) { const z = L.phi.map((q, i) => [i, q * taste.mu[i]]).sort((a, b) => b[1] - a[1]), up = z[0], dn = z[z.length - 1]; if (up[1] > .12) out.push({ part: 'taste', text: `You tend to pick ${FEATS[up[0]][taste.mu[up[0]] * 1 >= 0 ? 0 : 1].toLowerCase()}.` }); if (dn[1] < -.35) out.push({ part: 'taste', text: `Against type: you usually skip ${FEATS[dn[0]][0].toLowerCase()}.` }); }
  const old = v.filter(p => p.slot !== 'shoes' && p.it.last).sort((a, b) => b.days - a.days)[0], recent = v.filter(p => p.days < 3 && p.slot !== 'outer' && p.slot !== 'shoes')[0];
  if (recent) out.push({ part: 'fresh', text: `You wore the ${lc(recent.it)} ${recent.days < 1 ? 'today' : recent.days === 1 ? 'yesterday' : recent.days + ' days ago'}.` }); else if (old && old.days > 20) out.push({ part: 'fresh', text: `The ${lc(old.it)} has not been out in ${old.days} days.` });
  return out;
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

/* ---------- wear and laundry ---------- */
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/* wears before washing: the owner's own number if set, else the usual for that type */
const washOf = i => i.wash ?? TYPES[i.type].wash;
/* clothes worn against the body, as opposed to coats, shoes, belts and hats, which only go by their count */
const daily = i => { const t = TYPES[i.type], w = washOf(i); return ['top', 'mid', 'bottom'].includes(t.slot) && w > 0 && w < 10; };
/* how 'all': picking an outfit makes its everyday clothes dirty. how 'due': only pieces that have reached their wash count. */
function wear(items, ids, now = new Date(), how = 'due') { const s = new Set(ids), day = iso(now); return items.map(i => { if (!s.has(i.id)) return i; const w = washOf(i), since = (i.since || 0) + 1; return { ...i, wears: (i.wears || 0) + 1, since, last: day, status: w && since >= w || how === 'all' && daily(i) ? 'wash' : i.status || 'clean' }; }); }
const pickIds = ids => ids ? new Set(ids) : null;
/* no ids: everything dirty comes back clean */
const launder = (items, ids) => { const s = pickIds(ids); return items.map(i => (s ? s.has(i.id) : i.status === 'wash') ? { ...i, status: 'clean', since: 0 } : i); };
const soil = (items, ids) => { const s = pickIds(ids); return items.map(i => s.has(i.id) ? { ...i, status: 'wash' } : i); };

/* Sorts the hamper into loads by what the label says first, then fabric, then colour. */
const LOADS = { white: ['Whites and lights', 'Warm water. Keep darks out.'], dark: ['Darks', 'Cold water, inside out so they stay dark.'], color: ['Colors', 'Cold water, tumble dry low.'], gentle: ['Gentle', 'Cold, gentle cycle, lay flat to dry.'], pro: ['For the cleaners', 'Do not machine wash these.'] };
function loadOf(i) {
  const t = TYPES[i.type], care = String(i.care || '').toLowerCase(), cloth = String(i.fabric || '').toLowerCase(), c = oklch(i.color), wool = /wool|cashmere|merino|silk|tweed|suede|leather/.test(cloth);
  if (/dry.?clean/.test(care) && !/(not|never|no|avoid)\W+(\w+\W+)?dry.?clean/.test(care)) return 'pro'; if (/hand.?wash|gentle|delicate|lay flat/.test(care)) return 'gentle'; if (!care && (i.type === 'blazer' || i.type === 'overcoat' || wool && ['bottom', 'outer'].includes(t.slot))) return 'pro';
  if (!/machine/.test(care) && (wool || t.slot === 'outer' && !t.denim || t.knit && !/cotton/.test(cloth))) return 'gentle'; return c.L > .78 && c.C < .065 ? 'white' : c.L < .46 ? 'dark' : 'color';
}
function loads(items) { const by = {}; for (const i of items) if (i.status === 'wash') (by[loadOf(i)] = by[loadOf(i)] || []).push(i); return Object.keys(LOADS).filter(k => by[k]).map(k => ({ key: k, label: LOADS[k][0], tip: LOADS[k][1], items: by[k], litres: by[k].reduce((a, i) => a + TYPES[i.type].vol, 0) })); }
/* pieces ranked by how close they are to the colours seen in a photo of a pile */
function byColors(items, hexes) { const C = hexes.map(oklch); return items.map(i => ({ i, d: C.length ? Math.min(...C.map(c => dE(oklch(i.color), c)), ...(i.color2 ? C.map(c => dE(oklch(i.color2), c) + .06) : [])) : 1 })).sort((a, b) => a.d - b.d); }

/* ---------- packing: fewest litres that still cover every plan ----------
   Each plan gets a shortlist of good looks; beam search picks one per plan so the
   union of pieces is as small as possible, without wearing anything past its wash limit. */
function pack(items, trip, taste, opt = {}) {
  const needs = []; trip.days.forEach((d, i) => { for (const o of d.occs) needs.push({ day: i, occ: o, w: d }); }); for (let i = 0; i < (trip.workouts || 0); i++) needs.push({ day: Math.min(trip.days.length - 1, Math.floor((i + .5) * trip.days.length / trip.workouts)), occ: 'gym', w: { hi: 68, lo: 66, rain: 0 } });
  needs.sort((a, b) => a.day - b.day); const missing = [], plans = [];
  for (const n of needs) { const L = generate(items, { occ: n.occ, hi: n.w.hi, lo: n.w.lo, rain: n.w.rain, noFresh: true }, { taste, anyState: opt.anyState, keep: 700 }).looks; if (!L.length) { missing.push(n); continue; }
    const top = L[0].score, ok = L.filter(l => l.score > Math.max(.45, top * .86)); plans.push({ n, best: L[0], list: ok.slice(0, 60).concat(ok.slice(60).filter((_, i) => i % 4 === 0)).slice(0, 170) }); }
  const by = new Map(items.map(i => [i.id, i])), vol = id => TYPES[by.get(id).type].vol, cap1 = id => { const w = washOf(by.get(id)); return w ? Math.max(1, w - (by.get(id).since || 0)) : 99; };
  const run = pick => { const B = opt.beam || 90; let beam = [{ use: new Map(), v: 0, c: 0, sel: [] }];
    for (const p of plans) { const nx = []; for (const b of beam) for (const l of p.list) { let v = b.v, bad = 0; const ids = idsOf(l); for (const id of ids) { const u = b.use.get(id) || 0; if (!u) v += vol(id); else if (u >= cap1(id)) bad += 1; } if (bad) continue;
        const prev = b.sel[b.sel.length - 1], rep = prev && prev.look.top.id === l.look.top.id ? .5 : 0, same = b.sel.some(s => s.key === l.key) ? 2.5 : 0; nx.push({ b, l, ids, v, c: b.c + (p.best.score - l.score) * 15 + rep + same }); if (pick) break; }
      if (!nx.length) { missing.push(p.n); beam.forEach(b => b.sel.push(null)); continue; }
      nx.sort((x, y) => x.v + x.c - y.v - y.c); const seen = new Set(); beam = []; for (const q of nx) { const key = [...new Set([...q.b.use.keys(), ...q.ids])].sort().join() + q.ids[0]; if (seen.has(key)) continue; seen.add(key); const use = new Map(q.b.use); q.ids.forEach(id => use.set(id, (use.get(id) || 0) + 1)); beam.push({ use, v: q.v, c: q.c, sel: q.b.sel.concat(q.l) }); if (beam.length >= B) break; } }
    return beam[0]; };
  const best = run(false), naive = run(true), ids = [...best.use.keys()], first = best.sel.find(Boolean); let worn = [];
  if (first) { const big = k => ids.filter(id => TYPES[by.get(id).type].slot === k).sort((a, b) => vol(b) - vol(a))[0]; worn = ['outer', 'mid', 'bottom', 'shoes'].map(big).concat(first.look.top.id, first.look.belt ? first.look.belt.id : [], first.look.hat ? first.look.hat.id : []).filter(Boolean); worn = [...new Set(worn)]; }
  const n = trip.days.length, extra = 3 + n * .25, inBag = ids.filter(i => !worn.includes(i)).reduce((s, i) => s + vol(i), 0) + extra, bag = BAGS[trip.bag] || BAGS.carryon;
  return { plan: plans.map((p, i) => ({ ...p.n, look: best.sel[i] })), items: ids.sort((a, b) => SLOTS.indexOf(TYPES[by.get(a).type].slot) - SLOTS.indexOf(TYPES[by.get(b).type].slot)), uses: Object.fromEntries(best.use), worn, litres: +inBag.toFixed(1), cap: bag.cap, fits: inBag <= bag.cap, naive: { pieces: naive.use.size, litres: +naive.v.toFixed(1) }, total: +best.v.toFixed(1), missing, extras: [`${n + 1} underwear`, `${n + 1} pairs of socks`, 'Toiletries', 'Charger'] };
}

/* ---------- gaps ---------- */
const TEMPS = [[85, 'Hot'], [68, 'Mild'], [50, 'Cool'], [32, 'Freezing'], [14, 'Bitter']], GRID = ['weekend', 'work', 'dinner', 'outdoors', 'formal'];
const LIFE = { weekend: 3, work: 3, dinner: 2, outdoors: 1.5, formal: 1 };
const cell = (occ, t) => ({ occ, hi: t + 7, lo: t - 7, rain: 0, noFresh: true });
/* having any good outfit for a situation matters most, the first dozen matter a lot, the thousandth does not */
const worth = n => (n > 0 ? .4 : 0) + .6 * (1 - Math.exp(-n / 30)) + .02 * Math.log1p(n);
/* gaps are about what is possible, so taste counts at half strength here */
const soft = t => t.mu.map(m => m / 2);
function* coverageSteps(items, taste, life = LIFE) {
  const cells = [], hit = new Map(); let k = 0;
  for (const occ of GRID) for (const [t] of TEMPS) { const r = generate(items, cell(occ, t), { taste, mu: soft(taste), anyState: true, count: true, max: 250000 }); cells.push({ occ, t, n: r.good }); for (const [id, c] of r.per) { const h = hit.get(id) || { good: 0, loss: 0 }; h.good += c; h.loss += life[occ] * (worth(r.good) - worth(r.good - c)); hit.set(id, h); } yield ++k / 25; }
  const core = items.filter(i => TYPES[i.type] && CORE.includes(TYPES[i.type].slot) && TYPES[i.type].f > 1.25);
  return { cells, total: cells.reduce((s, c) => s + c.n, 0), key: core.map(i => ({ item: i, ...(hit.get(i.id) || { good: 0, loss: 0 }) })).sort((a, b) => b.loss - a.loss), idle: core.filter(i => !hit.has(i.id)) };
}
function* candidateSteps(items, cov, cands, taste, life = LIFE) {
  const out = []; let k = 0;
  for (const c of cands) { const slot = TYPES[c.type].slot; let plus = 0, val = 0, bestCell = null, bv = 0;
    for (const q of cov.cells) { const n = generate(items.concat({ ...c, status: 'clean' }), cell(q.occ, q.t), { taste, mu: soft(taste), anyState: true, count: true, only: { slot, id: c.id }, max: 250000 }).good; if (!n) continue; const g = life[q.occ] * (worth(q.n + n) - worth(q.n)); plus += n; val += g; if (g > bv) { bv = g; bestCell = { ...q, plus: n }; } }
    const twin = items.filter(i => i.type === c.type).map(i => [i, dE(oklch(i.color), oklch(c.color))]).sort((a, b) => a[1] - b[1])[0];
    const dup = twin && twin[1] < .11 ? twin[0] : null; out.push({ item: c, plus, val: dup ? val * .4 : val, cell: bestCell, twin: dup, perOutfit: c.price && plus ? c.price / plus : null }); yield ++k / cands.length; }
  return out.sort((a, b) => b.val - a.val);
}
/* what this piece goes best with, from the best outfits it can be part of */
function partners(items, id, taste, n = 6) {
  const it = items.find(i => i.id === id), t = it && TYPES[it.type]; if (!t || !CORE.includes(t.slot)) return []; const f = it.f ?? t.f, occ = Object.entries(OCC).filter(([k]) => f < 1.4 ? k === 'gym' : k !== 'gym').sort((a, b) => Math.abs(a[1].t - f) - Math.abs(b[1].t - f)).slice(0, 2).map(e => e[0]), warm = (it.clo ?? t.clo) > .9 ? [30, 20] : t.short ? [86, 74] : [66, 48], sum = new Map();
  for (const o of occ) for (const T of warm) generate(items, { occ: o, hi: T + 7, lo: T - 7, rain: 0, noFresh: true }, { taste, anyState: true, only: { slot: t.slot, id }, keep: 120 }).looks.slice(0, 40).forEach((l, r) => CORE.forEach(s => { const p = l.look[s]; if (p && p.id !== id) sum.set(p.id, (sum.get(p.id) || 0) + l.score / (1 + r * .06)); }));
  const used = {}, out = []; for (const [k] of [...sum].sort((a, b) => b[1] - a[1])) { const p = items.find(i => i.id === k), s = TYPES[p.type].slot; if ((used[s] = (used[s] || 0) + 1) <= 2) out.push(p); if (out.length >= n) break; } return out;
}
/* a piece already in the closet that is probably the same thing */
function twinOf(items, g) { const c = oklch(g.color); return items.filter(i => i.type === g.type && (i.pattern || 'solid') === (g.pattern || 'solid')).map(i => [i, dE(oklch(i.color), c)]).filter(x => x[1] < .065).sort((a, b) => a[1] - b[1]).map(x => x[0])[0] || null; }
const drain = g => { let r; do r = g.next(); while (!r.done); return r.value; };

/* ---------- reading a request without Claude ---------- */
const HINTS = [[/\b(gym|workout|lift|run(ning)?|crossfit|training|yoga)\b/i, 'gym'], [/\b(wedding|funeral|gala|black tie|ceremony|formal|court|ball|interview)\b/i, 'formal'], [/\b(hik|trail|camp|snow|yard|range|fish|hunt|climb|ski|outdoor|dog park)/i, 'outdoors'], [/\b(date|dinner|drinks|bar|restaurant|concert|theat|party|creator|birthday)\b/i, 'dinner'], [/\b(work|office|meeting|client|standup|review|1:1|conference|presentation|onsite|call)\b/i, 'work'], [/\b(weekend|errand|coffee|brunch|chill|lounge|store|movie|kids|game)\b/i, 'weekend']];
function readAsk(text, items = []) {
  const s = ' ' + String(text || '').toLowerCase() + ' ', r = { ban: [], hold: {} }; for (const [re, o] of HINTS) if (re.test(s)) { r.occ = o; break; }
  const t = s.match(/(-?\d{1,3})\s*(°|degrees|deg|f\b)/); if (t) { r.hi = +t[1] + 5; r.lo = +t[1] - 5; } if (/\brain|wet|storm/.test(s)) r.rain = 80; if (/dress(ed)? up|dressier|sharp|nicer/.test(s)) r.shift = .5; if (/casual|relaxed|dress(ed)? down/.test(s)) r.shift = -.5;
  for (const i of items) { const c = colorName(i.color), l = TYPES[i.type].label.toLowerCase(), one = l.replace(/s$/, ''), n = i.name.toLowerCase(), slot = TYPES[i.type].slot; if (new RegExp(`\\b(no|not|without|skip|avoid)( the)?( any)? (${c}|${esc(l)}|${esc(one)}|${esc(n)})\\b`).test(s)) r.ban.push(i.id); else if (!r.hold[slot] && new RegExp(`\\b(with|wear|in)( my| the)? ${esc(n)}\\b`).test(s)) r.hold[slot] = i.id; }
  return r;
}
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const E = { merge, TYPES, SLOTS, CORE, OCC, BAGS, GOOD, THIN, TEMPS, GRID, LIFE, FEATS, NAMES, Taste, oklch, dE, colorName, prep, need, warmth, comfort, weightsFor, style, phi, generate, rate, threeLooks, pickPair, reasons, wear, launder, soil, daily, loads, loadOf, byColors, washOf, partners, twinOf, pack, coverageSteps, candidateSteps, drain, readAsk, idsOf, iso, cap, clamp };
if (typeof module !== 'undefined' && module.exports) module.exports = E; root.Engine = E;
})(typeof self !== 'undefined' ? self : globalThis);
