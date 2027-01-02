/* How to fold, roll and pack. Pure functions, no DOM.

   Folding is worked out the way paper is: a garment is a stack of flat layers, and a fold picks up the part past a
   line, turns it over and lays it back on top. Everything is in centimetres, measured from the person's own picture,
   so the same steps fit a slim tee and a wide hoodie, and the finished size is a real number.

   x runs across the garment with 0 down the middle. y runs down from the collar or the waistband. */
(function (root) {
'use strict';
const E = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.Engine;
const clamp = E.clamp;

/* ---------- the garment, measured ---------- */
/* collar or waistband to hem, laid flat */
const LENGTH = {
  tee: 71, tank: 70, longsleeve: 72, henley: 72, polo: 72, oxford: 78, flannel: 76,
  sweater: 69, quarterzip: 70, hoodie: 69, cardigan: 70, blazer: 75,
  denimjacket: 63, bomber: 65, fieldjacket: 78, puffer: 67, vest: 64, shell: 73, parka: 80, overcoat: 104,
  jeans: 103, chinos: 103, trousers: 104, joggers: 101, cargo: 103, shorts: 54, gymshorts: 50,
  beanie: 23, cap: 18, belt: 24, sneaker: 29, runner: 29, chelsea: 29, workboot: 30, derby: 30, loafer: 29,
};
const HOODED = new Set(['hoodie', 'parka', 'shell']);
const slotOf = type => E.TYPES[type].slot;
const isTop = type => ['top', 'mid', 'outer'].includes(slotOf(type));
const quantile = (list, q) => { const a = list.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * q))]; };

/* on(x, y) says whether there is cloth at that pixel. Returns what the folds need to know, plus a scatter of points
   on the cloth that ride along with it, so the edges of a folded piece are the edges of the cloth.
   middle: the pixel column to fold along, when the caller already knows it. */
function measure(on, w, h, type, middle) {
  const rows = [];
  let top = -1, bottom = 0, lo = w, hi = 0;
  for (let y = 0; y < h; y++) {
    let l = -1, r = -1;
    for (let x = 0; x < w; x++) if (on(x, y)) { if (l < 0) l = x; r = x; }
    rows.push([l, r]);
    if (r - l > w * .05) { if (top < 0) top = y; bottom = y; lo = Math.min(lo, l); hi = Math.max(hi, r); }
  }
  if (top < 0 || bottom - top < 8) return null;
  const tall = bottom - top, wide = y => rows[y][1] - rows[y][0];

  /* a hood stands above the shoulders. The garment itself starts where it suddenly gets wide. */
  let collar = top;
  if (HOODED.has(type)) {
    let usual = 0;
    for (let y = top + Math.round(tall * .06); y < top + tall * .18; y++) usual = Math.max(usual, wide(y));
    if (usual < (hi - lo) * .45) for (let y = top + Math.round(tall * .18); y < top + tall * .5; y++) if (wide(y) > usual * 1.22) { collar = y; break; }
  }
  const neck = rows[Math.min(bottom, collar + Math.round(tall * .03))];
  const cx = middle ?? (isTop(type) && collar === top ? (neck[0] + neck[1]) * .3 + (lo + hi) * .2 : (lo + hi) / 2);
  const scale = LENGTH[type] / (bottom - collar);

  /* how wide the body is without its sleeves: the narrow rows, read outward from the middle */
  const halves = [];
  for (let y = collar + Math.round(tall * .35); y < collar + (bottom - collar) * .92; y++) {
    const m = Math.round(cx);
    if (!on(m, y)) continue;
    let l = m, r = m;
    while (l > 0 && on(l - 1, y)) l--;
    while (r < w - 1 && on(r + 1, y)) r++;
    halves.push((r - l) / 2 * scale);
  }
  const fair = slotOf(type) === 'bottom' ? [.16, .5] : [.28, .42];
  const half = clamp(halves.length ? quantile(halves, .25) : 27, LENGTH[type] * fair[0], LENGTH[type] * fair[1]);

  const points = [], step = Math.max(1, 1.5 / scale);
  for (let y = top; y <= bottom; y += step) for (let x = lo; x <= hi; x += step) if (on(Math.round(x), Math.round(y))) points.push([(x - cx) * scale, (y - collar) * scale]);
  return { type, scale, cx, collar, half, hood: (collar - top) * scale, length: LENGTH[type], points, box: [-cx * scale, -collar * scale, (w - cx) * scale, (h - collar) * scale] };
}

/* ---------- layers and folds ----------
   A layer is a rectangle cut from the picture. sx, tx, sy, ty carry a spot on the picture to where it is now.
   up: the side you first saw is facing you. */
const lay = G => ({ n: 0, layers: [{ box: G.box, sx: 1, tx: 0, sy: 1, ty: 0, up: true, points: G.points, n: 0 }] });
function edges(layers) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of layers) for (const [x, y] of l.points) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, get points() { return layers.flatMap(l => l.points); } };
}
/* flips a layer over the line x = at or y = at */
function mirror(l, across, at, n) {
  const [x0, y0, x1, y1] = l.box;
  return across === 'x'
    ? { box: [2 * at - x1, y0, 2 * at - x0, y1], sx: -l.sx, tx: 2 * at - l.tx, sy: l.sy, ty: l.ty, up: !l.up, points: l.points.map(([x, y]) => [2 * at - x, y]), n, crease: { across, at } }
    : { box: [x0, 2 * at - y1, x1, 2 * at - y0], sx: l.sx, tx: l.tx, sy: -l.sy, ty: 2 * at - l.ty, up: !l.up, points: l.points.map(([x, y]) => [x, 2 * at - y]), n, crease: { across, at } };
}
/* op: { from: 'right' | 'left' | 'bottom' | 'top', at } folds everything past that line over it.
       last: only the part that moved last time, such as a sleeve.
       { turn } turns the whole thing over. { roll: 'up' | 'down', dia } rolls it; with hood, it stops at the collar.
       { cuff } pulls a turned-up hem, or that hood, over the roll. */
function apply(state, op) {
  const n = state.n + 1;
  if (!op) return { op: {}, before: state, stay: state.layers, move: [], landed: [], after: state };
  if (op.turn) {
    const e = edges(state.layers), at = (e.x0 + e.x1) / 2, landed = state.layers.map(l => ({ ...mirror(l, 'x', at, n), crease: null })).reverse();
    return { op: { ...op, across: 'x', at }, before: state, stay: [], move: state.layers, landed, after: { ...state, n, layers: landed } };
  }
  if (op.roll) {
    const e = edges(state.layers), end = op.hood ? Math.max(e.y0, 0) : e.y0, after = { ...state, n, rolled: { way: op.roll, long: e.w, dia: op.dia, x: (e.x0 + e.x1) / 2, y: op.roll === 'up' ? end + op.dia / 2 : e.y1 - op.dia / 2, hood: op.hood ? end - e.y0 : 0 } };
    return { op, before: state, stay: state.layers, move: [], landed: [], after };
  }
  if (op.cuff) return { op, before: state, stay: state.layers, move: [], landed: [], after: { ...state, n, rolled: { ...state.rolled, cuffed: true, hood: 0 } } };

  const across = op.from === 'left' || op.from === 'right' ? 'x' : 'y', k = across === 'x' ? 0 : 1, far = op.from === 'right' || op.from === 'bottom', past = v => far ? v > op.at : v < op.at;
  const stay = [], move = [];
  for (const l of state.layers) {
    if (op.last && l.n !== state.n) { stay.push(l); continue; }
    const a = l.points.filter(p => past(p[k])), b = l.points.filter(p => !past(p[k]));
    /* both halves are cut at the line, even when one is too thin to matter, so no thread is left hanging out */
    const cut = i => { const q = l.box.slice(); q[i] = clamp(op.at, l.box[k], l.box[k + 2]); return q; };
    if (b.length) stay.push({ ...l, box: cut(far ? k + 2 : k), points: b });
    if (a.length) move.push({ ...l, box: cut(far ? k : k + 2), points: a });
  }
  const landed = move.map(l => mirror(l, across, op.at, n)).reverse();
  return { op: { ...op, across }, before: state, stay, move, landed, after: { ...state, n, layers: [...stay, ...landed] } };
}

/* collects the steps, folding as it goes, so later steps can look at where the cloth is by then */
function bench(G, item) {
  let state = lay(G);
  const steps = [];
  return {
    get edges() { return edges(state.layers); },
    step(text, ...ops) {
      const moves = [];
      for (const op of ops.length ? ops : [null]) { const o = typeof op === 'function' ? op(edges(state.layers.filter(l => l.n === state.n)), edges(state.layers)) : op; if (o === false) continue; const m = apply(state, o); moves.push(m); state = m.after; }
      steps.push({ text, moves });
    },
    done() {
      const r = state.rolled, e = edges(state.layers), size = r ? { long: r.long, wide: r.dia, thick: r.dia } : { long: Math.max(e.w, e.h), wide: Math.min(e.w, e.h), thick: E.TYPES[item.type].vol * 1000 / (e.w * e.h) };
      return { steps, end: state, size, rolled: !!r };
    },
  };
}
/* a roll as long as the folded strip holds the piece's volume */
const rollOf = (item, long) => clamp(2 * Math.sqrt(E.TYPES[item.type].vol * 1000 / (Math.PI * Math.max(8, long))), 5, 16);

/* ---------- the moves most methods share ---------- */
/* one side in, then whatever still sticks out past the other edge comes back: a sleeve, or a wide hem */
function side(from, t) {
  const other = from === 'right' ? 'left' : 'right', s = from === 'right' ? 1 : -1;
  const out = (moved, way) => way > 0 ? moved.x1 > t + 1 : moved.x0 < -t - 1;
  return [{ from, at: s * t }, moved => out(moved, -s) && { from: other, at: -s * t, last: true }, moved => out(moved, s) && { from, at: s * t, last: true }];
}
const strip = G => clamp(G.half * .5, 9.5, 16);
const longSleeved = type => !['tee', 'polo', 'tank', 'vest'].includes(type);
function sidesIn(B, G, face = 'back') {
  const t = strip(G), sleeves = G.type === 'tank' || G.type === 'vest' ? '' : longSleeved(G.type) ? ' Run the sleeve down the strip.' : ' Turn the sleeve back on itself.';
  B.step(`Fold one side in to the middle of the ${face}.${sleeves}`, ...side('right', t));
  B.step('Do the other side the same way. You want one even strip.', ...side('left', t));
}
const hoodDown = (B, G) => { if (G.hood > 6) B.step('Fold the hood down flat.', { from: 'top', at: 1 }); };
const upTo = parts => (moved, all) => ({ from: 'bottom', at: all.y0 + all.h * parts });
const rollUp = item => (moved, all) => ({ roll: 'up', dia: rollOf(item, all.w) });
const rollDown = item => (moved, all) => ({ roll: 'down', dia: rollOf(item, all.w) });
/* one leg over the other, then the seat, which is wider than the leg, comes in so the strip is straight */
const legOver = [{ from: 'right', at: 0 }, (moved, all) => { const leg = moved.x0 && quantile(moved.points.filter(p => p[1] > all.y0 + all.h * .5 && p[1] < all.y0 + all.h * .8).map(p => -p[0]), .96); return leg > 8 && -all.x0 > leg + 1.5 && { from: 'left', at: -leg }; }];
const prepFor = type => ({ oxford: 'Do up the top, middle and bottom buttons. ', flannel: 'Do up every other button. ', polo: 'Do up the buttons. ', cardigan: 'Do up the buttons. ', hoodie: 'Zip it up if it zips. ', quarterzip: 'Zip it up. ' })[type] || (slotOf(type) === 'outer' ? 'Empty the pockets and zip it up. ' : '');
const faceDown = (B, type) => B.step(`${prepFor(type)}Lay it face down and smooth it flat.`, { turn: true });

/* ---------- the methods ---------- */
const METHODS = {
  /* stands on its edge in a drawer */
  file(B, G, item) {
    faceDown(B, G.type); hoodDown(B, G); sidesIn(B, G);
    B.step('Fold the hem up to the collar.', upTo(.5));
    B.step('Fold that in thirds.', upTo(2 / 3), upTo(.5));
    B.step('Stand it on its fold, next to the others. You can see every one without digging.');
  },
  /* sits in a pile. Heavy knits go limp when stood on edge. */
  stack(B, G, item) {
    faceDown(B, G.type); hoodDown(B, G); sidesIn(B, G);
    B.step('Fold the hem up to the collar.', upTo(.5));
    B.step('Turn it over and stack it. Heaviest at the bottom, five high at most.', { turn: true });
  },
  /* how a store folds a dress shirt: one fold across the body, well below the chest */
  shop(B, G, item) {
    faceDown(B, G.type); hoodDown(B, G); sidesIn(B, G);
    B.step('Fold the hem up once, to the collar. One fold means one crease, and it sits below the chest.', upTo(.5));
    B.step(['oxford', 'polo'].includes(G.type) ? 'Turn it over. Coil a belt or a pair of socks inside the collar so it keeps its shape.' : 'Turn it over. It goes on top, where nothing presses on it.', { turn: true });
  },
  roll(B, G, item) {
    faceDown(B, G.type); hoodDown(B, G); sidesIn(B, G);
    B.step('Roll from the hem up to the collar. Keep it tight and push the air out as you go.', rollUp(item));
  },
  hood(B, G, item) {
    if (G.hood <= 6) return METHODS.roll(B, G, item);
    faceDown(B, G.type); sidesIn(B, G);
    B.step('Roll from the hem up to the hood. Keep it tight.', (m, all) => ({ ...rollUp(item)(m, all), hood: true }));
    B.step('Turn the hood inside out over the roll. It is its own bag now.', { cuff: true });
  },
  /* the turned-up hem becomes a pocket that holds the roll shut */
  ranger(B, G, item) {
    B.step('Lay it face up. Turn the bottom three inches up, inside out.', (m, all) => ({ from: 'bottom', at: all.y1 - 8 }));
    sidesIn(B, G, 'front');
    B.step('Roll from the collar down. As tight as you can get it.', rollDown(item));
    B.step('Peel the turned-up hem back over the roll. It locks itself. Throw it across the room, it stays shut.', { cuff: true });
  },
  rangerPants(B, G, item) {
    B.step('Turn the waistband down three inches, inside out.', { from: 'top', at: 8 });
    B.step('Fold one leg over the other. Tuck in any seat that sticks out.', ...legOver);
    B.step('Roll from the cuffs up. As tight as you can get it.', rollUp(item));
    B.step('Peel the waistband back over the roll. It locks itself.', { cuff: true });
  },
  blazer(B, G, item) {
    B.step('Empty the pockets. Pop one shoulder inside out.');
    B.step('Fold it in half down the back and tuck the other shoulder into the inside-out one. Now the lining is outside, taking the wear.', { from: 'left', at: 0 });
    B.step('Lay the sleeves flat along the body.', (m, all) => all.x1 > G.half + 2 && { from: 'right', at: G.half });
    B.step('Fold it once across the middle, over a rolled tee or inside a dry-cleaning bag. The soft fold does not crease.', upTo(.5));
  },
  coat(B, G, item) {
    faceDown(B, G.type); hoodDown(B, G); sidesIn(B, G);
    B.step('Fold it in thirds, hem first.', upTo(2 / 3), upTo(.5));
  },
  squash(B, G, item) {
    faceDown(B, G.type); hoodDown(B, G); sidesIn(B, G);
    B.step('Roll from the hem and kneel on it as you go. It is mostly air.', rollUp(item));
    B.step('Push it into a stuff sack or its own pocket before it grows back. Shake it out when you land.');
  },
  /* trousers */
  legsFile(B, G, item) {
    B.step('Lay them flat, pockets smooth. Fold one leg over the other, then tuck in the part of the seat that sticks out.', ...legOver);
    B.step('Fold the cuffs up to just under the waistband.', upTo(.5));
    B.step('Fold that in thirds.', upTo(2 / 3), upTo(.5));
    B.step('Stand them on the fold, like books.');
  },
  legsRoll(B, G, item) {
    B.step('Lay them flat, pockets empty. Fold one leg over the other, then tuck in the part of the seat that sticks out.', ...legOver);
    B.step('Roll from the waistband down, so the thick end is in the middle. Push the air out as you go.', rollDown(item));
  },
  crease(B, G, item) {
    B.step('Hold them by the cuffs and line up all four seams, so each leg folds on its pressed crease.');
    B.step('Lay them flat, one leg exactly on the other.', { from: 'right', at: 0 });
    B.step('Put something soft across the middle, like a rolled tee, and fold the legs over it. No hard edge, no crease.', upTo(.5));
  },
  shortsFile(B, G, item) {
    B.step('Fold one leg over the other.', { from: 'right', at: 0 });
    B.step('Fold in thirds from the hem.', upTo(2 / 3), upTo(.5));
    B.step('Stand them on the fold.');
  },
  shortsRoll(B, G, item) {
    B.step('Fold one leg over the other.', { from: 'right', at: 0 });
    B.step('Roll from the hem up to the waistband.', rollUp(item));
  },
  beanie(B, G, item) {
    B.step('Fold it in half.', { from: 'right', at: 0 });
    B.step('Drop it in a shoe or a coat pocket. It cannot wrinkle.');
  },
};
/* things that keep their shape: words only */
const KEEP = {
  shoes: { home: ['Wipe the soles.', 'Stuff the toes with paper if they are damp.', 'Store them side by side, toes out, off the floor.'], bag: ['Knock the dirt off the soles.', 'Fill them with your socks. It saves the space and holds the shape.', 'Put them in a shower cap or a shoe bag, heel to toe, soles facing out.'] },
  belt: { home: ['Hang it by the buckle, or coil it loosely with the buckle outside.'], bag: ['Do not coil it tight.', 'Run it flat around the inside edge of the bag, behind everything else. Or coil it inside a shirt collar to hold the collar up.'] },
  cap: { home: ['Hang it by the back, or nest caps front to back. Never fold the brim.'], bag: ['Wear it if you can.', 'If not, fill the crown with underwear or a rolled tee.', 'Set it crown up on a soft layer, and put nothing on top.'] },
};

/* ---------- which method, and why ---------- */
const CREASES = /linen|poplin|silk|satin|broadcloth/i;
const BAG = {
  tee: 'roll', tank: 'roll', longsleeve: 'roll', henley: 'roll', polo: 'roll', flannel: 'roll', oxford: 'shop', sweater: 'shop', cardigan: 'shop', quarterzip: 'roll', hoodie: 'hood',
  blazer: 'blazer', denimjacket: 'coat', bomber: 'coat', fieldjacket: 'coat', shell: 'hood', parka: 'squash', puffer: 'squash', vest: 'squash', overcoat: 'coat',
  jeans: 'legsRoll', chinos: 'legsRoll', joggers: 'legsRoll', cargo: 'legsRoll', trousers: 'crease', shorts: 'shortsRoll', gymshorts: 'shortsRoll', beanie: 'beanie',
};
const HOME = {
  sweater: 'stack', cardigan: 'stack', hoodie: 'stack', blazer: 'blazer', denimjacket: 'coat', bomber: 'coat', fieldjacket: 'coat', shell: 'coat', parka: 'coat', puffer: 'coat', vest: 'coat', overcoat: 'coat',
  jeans: 'legsFile', chinos: 'legsFile', joggers: 'legsFile', cargo: 'legsFile', trousers: 'crease', shorts: 'shortsFile', gymshorts: 'shortsFile', beanie: 'beanie',
};
const RANGER = { tee: 'ranger', tank: 'ranger', longsleeve: 'ranger', henley: 'ranger', joggers: 'rangerPants', gymshorts: 'rangerPants' };
const ROLLED = new Set(['roll', 'hood', 'squash', 'ranger', 'rangerPants', 'legsRoll', 'shortsRoll']);
const keepsShape = type => ['shoes', 'belt'].includes(slotOf(type)) || type === 'cap';
function methodFor(item, where) {
  if (keepsShape(item.type)) return 'keep';
  if (where === 'ranger') return RANGER[item.type];
  if (where !== 'bag') return HOME[item.type] || 'file';
  const m = BAG[item.type], fussy = CREASES.test(item.fabric || '') || /wool/i.test(item.fabric || '') && ['chinos', 'trousers'].includes(item.type);
  return fussy && m === 'legsRoll' ? 'crease' : fussy && m === 'roll' ? 'shop' : m;
}
/* roll, flat, or keep its shape: how a piece travels, and the reason in one line */
function travels(item) {
  const m = methodFor(item, 'bag'), t = E.TYPES[item.type], fabric = String(item.fabric || '').match(CREASES);
  if (m === 'keep') return { how: 'shape', why: { shoes: 'Shoes do not squash. Use the space inside them.', belt: 'Coiled tight, leather cracks.', hat: 'The brim bends once and stays bent.' }[t.slot] };
  if (m === 'beanie') return { how: 'roll', why: 'It cannot wrinkle. Use it to fill a gap.' };
  if (ROLLED.has(m)) return { how: 'roll', why: m === 'squash' ? 'Mostly air. Squeeze it out.' : t.denim ? 'Denim is thick and hides creases. Rolled, it fills a corner.' : m === 'legsRoll' || m === 'shortsRoll' ? 'Rolled, it has no hard fold across the knee.' : item.type === 'flannel' ? 'Brushed cotton hides creases.' : 'Knits do not hold a crease, and a roll fills gaps.' };
  return { how: 'flat', why: fabric ? `${E.cap(fabric[0].toLowerCase())} creases if you look at it. Fold it once and lay it on top.` : { blazer: 'Folded inside out, the lining takes the wear.', crease: 'Keeps the pressed crease, adds no new one.', shop: t.knit ? 'A thick knit rolls into a log. Flat, it pads the layer under it.' : 'Woven cotton creases. One fold, laid on top.', coat: 'Too bulky to roll.' }[m] };
}
const HANG = { blazer: 1, overcoat: 1, trousers: 1, denimjacket: 1, bomber: 1, fieldjacket: 1, shell: 1, parka: 1, puffer: 1 };
function reason(item, where) {
  if (where === 'bag') return travels(item).why;
  if (where === 'ranger') return 'How it is done for a ruck. The tightest roll there is, and it holds itself shut.';
  if (HANG[item.type]) return 'Better on a hanger. If you have to fold it, do it this way.';
  return { stack: 'Never hang a knit. The shoulders stretch.', file: 'Filed on edge, twice as many fit and you can see all of them.', legsFile: 'Filed on edge, you can see every pair.' }[methodFor(item, where)] || '';
}
const ways = type => [['home', keepsShape(type) || HANG[type] ? 'At home' : 'For a drawer'], ['bag', 'For a bag'], ...(RANGER[type] ? [['ranger', 'Ranger roll']] : [])];

/* every step for one piece. G comes from measure(). Pieces that keep their shape get words and no folding. */
function guide(item, where, G) {
  const method = methodFor(item, where);
  if (!method) return null;
  if (method === 'keep') return { method, steps: KEEP[slotOf(item.type) === 'hat' ? 'cap' : slotOf(item.type)][where === 'bag' ? 'bag' : 'home'].map(text => ({ text, moves: [] })), end: null, size: null, rolled: false };
  if (!G) return null;
  const B = bench(G, item);
  METHODS[method](B, G, item);
  return { method, ...B.done() };
}
const inches = cm => Math.max(1, Math.round(cm / 2.54));
const sizeText = g => !g || !g.size ? '' : g.rolled ? `A roll about ${inches(g.size.long)} inches long and ${inches(g.size.wide)} thick.` : `About ${inches(g.size.long)} by ${inches(g.size.wide)} inches when you are done.`;

/* ---------- the bag ----------
   Laid open on a bed. x runs from the wheels (or the bottom of a backpack) to the handle, y runs across. */
const SPACE = { backpack: { x: 42, y: 29, z: 18 }, carryon: { x: 50, y: 35, z: 21.7 }, checked: { x: 68, y: 46, z: 27 } };
/* rough finished sizes, for planning the layers before any picture has been measured */
function packedSize(item) {
  const t = E.TYPES[item.type], how = travels(item).how;
  if (t.slot === 'shoes') return { x: 30, y: 20, z: t.boot ? 12 : 10 };
  if (item.type === 'cap') return { x: 20, y: 18, z: 10 };
  if (item.type === 'beanie') return { x: 13, y: 10, z: 4 };
  const wide = t.slot === 'bottom' ? 23 : 26;
  if (how === 'roll') { const d = rollOf(item, wide); return { x: wide, y: d, z: d }; }
  const long = Math.min(48, LENGTH[item.type] / (methodFor(item, 'bag') === 'coat' ? 3 : 2));
  return { x: long, y: wide + 2, z: clamp(t.vol * 1000 / (long * (wide + 2)), 1, 9) };
}
/* keeps track of the empty rectangles in one layer and puts each new thing as near the wheels as it can go */
function tray(X, Y) {
  let free = [{ x: 0, y: 0, w: X, h: Y }];
  return function put(w, h) {
    let best = null;
    for (const f of free) for (const [a, b] of [[w, h], [h, w]]) if (a <= f.w + .01 && b <= f.h + .01) { const cost = (f.x + a) * 10 + f.y; if (!best || cost < best.cost) best = { cost, x: f.x, y: f.y, w: a, h: b }; }
    if (!best) return null;
    const r = best, next = [];
    for (const f of free) {
      if (r.x >= f.x + f.w || r.x + r.w <= f.x || r.y >= f.y + f.h || r.y + r.h <= f.y) { next.push(f); continue; }
      if (r.x > f.x) next.push({ x: f.x, y: f.y, w: r.x - f.x, h: f.h });
      if (r.x + r.w < f.x + f.w) next.push({ x: r.x + r.w, y: f.y, w: f.x + f.w - r.x - r.w, h: f.h });
      if (r.y > f.y) next.push({ x: f.x, y: f.y, w: f.w, h: r.y - f.y });
      if (r.y + r.h < f.y + f.h) next.push({ x: f.x, y: r.y + r.h, w: f.w, h: f.y + f.h - r.y - r.h });
    }
    free = next.filter((a, i) => a.w > 2 && a.h > 2 && !next.some((b, j) => i !== j && b.x <= a.x && b.y <= a.y && b.x + b.w >= a.x + a.w && b.y + b.h >= a.y + a.h && (i > j || b.w > a.w || b.h > a.h)));
    return { x: r.x, y: r.y, w: r.w, h: r.h };
  };
}
/* Sorts a packed trip into layers, in the order they go in.
   items: the pieces. trip: { bag, worn: [ids], extras: [names], firstDay: { id: day } } */
function bag(items, trip) {
  const space = SPACE[trip.bag] || SPACE.carryon, wheels = trip.bag !== 'backpack', worn = new Set(trip.worn || []), day = trip.firstDay || {};
  const inside = items.filter(i => !worn.has(i.id)).map(i => ({ id: i.id, item: i, slot: slotOf(i.type), ...travels(i), size: packedSize(i), vol: E.TYPES[i.type].vol, day: day[i.id] ?? 0 }));
  const extras = (trip.extras || []).map(name => ({ id: name, extra: true, name, kind: /sock/i.test(name) ? 'socks' : /underwear/i.test(name) ? 'underwear' : /toilet/i.test(name) ? 'wash' : 'small' }));
  const shoes = inside.filter(i => i.slot === 'shoes'), belts = inside.filter(i => i.slot === 'belt'), caps = inside.filter(i => i.item.type === 'cap');
  const later = (a, b) => b.day - a.day || b.vol - a.vol;      // what you need last goes in first, so it ends up deepest
  const rolls = inside.filter(i => i.how === 'roll'), heavy = rolls.filter(i => i.vol >= 2).sort((a, b) => b.vol - a.vol), light = rolls.filter(i => i.vol < 2).sort(later);
  const flats = inside.filter(i => i.how === 'flat').sort((a, b) => (b.size.x > 40) - (a.size.x > 40) || later(a, b));
  const socks = extras.filter(e => e.kind === 'socks'), under = extras.filter(e => e.kind === 'underwear');

  /* rolls and shoes go side by side, one tray after another */
  const trays = [];
  const open = () => { const t = { put: tray(space.x, space.y), slots: [], z: 0 }; trays.push(t); return t; };
  const place = (p, size) => { let t = trays[trays.length - 1] || open(), at = t.put(size.x, size.y); if (!at) { t = open(); at = t.put(size.x, size.y) || { x: 0, y: 0, w: Math.min(size.x, space.x), h: Math.min(size.y, space.y) }; } t.slots.push({ ...p, at }); t.z = Math.max(t.z, size.z); };
  for (const p of shoes) place(p, p.size);
  for (const p of heavy) place(p, p.size);
  for (const p of light) place(p, p.size);
  for (const p of under) place({ ...p, how: 'soft' }, { x: 22, y: 12, z: 6 });
  if (!shoes.length) for (const p of socks) place({ ...p, how: 'soft' }, { x: 18, y: 11, z: 6 });

  const layers = trays.map((t, n) => {
    const has = k => t.slots.some(k), boots = has(s => s.slot === 'shoes'), big = has(s => s.how === 'roll' && s.vol >= 2), words = [];
    if (boots) words.push(wheels ? 'Shoes go against the wheels. When the bag stands up, the weight is at the bottom and nothing gets crushed.' : 'Shoes and heavy rolls go against your back. The weight rides close to you and does not pull you over.');
    else if (big && !n) words.push(wheels ? 'Heaviest rolls first, against the wheels.' : 'Heaviest rolls first, against your back.');
    else if (n) words.push('Keep the rolls tight against each other so nothing slides.');
    if (boots && has(s => s.how !== 'shape')) words.push('Push the rolls into the space that is left.');
    return { key: 'tray', title: boots ? 'Shoes and heavy rolls' : big && !n ? 'Heavy rolls' : !n ? 'Rolls' : n < trays.length - 1 ? 'More rolls' : 'The rest of the rolls', why: words.join(' '), slots: t.slots, z: t.z, inShoes: [] };
  });
  if (layers.length && shoes.length) layers[0].inShoes = socks.map(s => ({ ...s, how: 'soft', note: 'Inside the shoes' }));
  if (belts.length) { if (!layers.length) layers.push({ key: 'tray', title: 'Around the edge', why: '', slots: [], z: 2, inShoes: [] }); layers[0].slots.push(...belts.map(b => ({ ...b, edge: true, at: { x: 0, y: 0, w: space.x, h: space.y } }))); }

  /* flat pieces overlap in one pile, collars at alternating ends so it stays level */
  if (flats.length) {
    const slots = flats.map((p, k) => { const w = Math.min(p.size.x, space.x), h = Math.min(p.size.y, space.y), room = [space.x - w, space.y - h], f = flats.length > 1 ? k / (flats.length - 1) : .5; return { ...p, turned: k % 2 === 1, at: { x: room[0] * (k % 2 ? 1 - f * .25 : f * .25), y: room[1] * f, w, h } }; });
    layers.push({ key: 'flat', title: 'Folded pieces on top', why: `Lay them flat over the rolls, collars at opposite ends so the pile stays level.${flats.length > 1 ? ' What you wear first goes on last.' : ''}`, slots, z: flats.reduce((s, p) => s + p.size.z, 0), inShoes: [] });
  }
  const last = [...caps, ...extras.filter(e => e.kind === 'wash' || e.kind === 'small')];
  if (last.length) {
    const put = tray(space.x, space.y), slots = last.map(p => ({ how: 'box', ...p, at: put(...(p.extra ? p.kind === 'wash' ? [24, 14] : [12, 9] : [p.size.x, p.size.y])) })).filter(p => p.at);
    layers.push({ key: 'last', title: 'Last in, first out', why: wheels ? 'Put these in the lid or the outside pocket, where you can reach them without opening everything.' : 'Top pocket, where you can reach them without unpacking.', slots, z: 5, inShoes: [] });
  }
  const deep = layers.reduce((s, l) => s + (l.key === 'last' ? 0 : l.z), 0);
  return { space, wheels, layers, wear: items.filter(i => worn.has(i.id)).map(i => i.id), deep, /* soft things squash by about a fifth */ tight: deep > space.z * 1.25 };
}
/* the first day each piece is needed, from the plan the packer made */
function firstDays(plan) { const out = {}; for (const p of plan) if (p.look) for (const id of E.idsOf(p.look)) out[id] = Math.min(out[id] ?? Infinity, p.day); return out; }

const F = { LENGTH, SPACE, HOODED, measure, lay, apply, edges, guide, travels, methodFor, reason, ways, packedSize, sizeText, inches, bag, firstDays, keepsShape };
if (typeof module !== 'undefined' && module.exports) module.exports = F; root.Fold = F;
})(typeof self !== 'undefined' ? self : globalThis);
