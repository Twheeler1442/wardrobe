/* The folding guide and the packing guide: what they say, and what their buttons do. The folding itself is worked
   out in fold.js and drawn by foldshow.js. */
(function (root) {
'use strict';
const F = Fold, E = Engine, { esc, icon, img, sheet } = V;
const slotOf = i => E.TYPES[i.type].slot;
const ORDER = { top: 0, mid: 1, outer: 2, bottom: 3, shoes: 4, belt: 5, hat: 6 };

/* ---------- folding ---------- */
/* open: the piece on the folding sheet, which method, and the animation */
let open = null;
const label = i => F.keepsShape(i.type) ? 'How to store it' : 'How to fold it';
const button = i => `<button class="btn line wide" data-do="fold" data-id="${esc(i.id)}">${icon('fold')}${label(i)}</button>`;

function foldSheet(i, where) {
  const ways = F.ways(i.type), keep = F.keepsShape(i.type), plan = open && open.plan;
  return sheet(i.name, `<div class="foldstage${keep ? ' keep' : ''}">${keep ? img(i, i.name) : `<canvas id="foldpic" role="img" aria-label="${esc(i.name)}, laid out flat"></canvas>`}</div>
<div class="seg" role="group" aria-label="Method">${ways.map(([k, l]) => `<button class="chip" data-do="foldway" data-v="${k}" aria-pressed="${k === where}">${l}</button>`).join('')}</div>
<p class="soft">${esc(F.reason(i, where))}</p>
<ol class="foldsteps" id="foldsteps">${plan ? stepList(plan, keep) : '<li class="busy">Laying it out</li>'}</ol>
<p class="note" id="foldsize" style="margin:0">${plan ? esc(F.sizeText(plan)) : ''}</p>
${keep ? '<div class="acts stick"><button class="btn hot" data-do="close">Done</button></div>' : '<div class="acts stick"><button class="btn line" data-do="foldback" disabled>Back</button><button class="btn hot" data-do="foldnext" disabled>Start</button></div>'}`);
}
const stepList = (plan, keep) => plan.steps.map((s, n) => keep ? `<li><span class="n num">${n + 1}</span><span>${esc(s.text)}</span></li>` : `<li><button data-do="foldgo" data-v="${n + 1}"><span class="n num">${n + 1}</span><span>${esc(s.text)}</span></button></li>`).join('');

/* marks the step being shown and sets the two buttons */
function mark(n) {
  const list = document.querySelectorAll('#foldsteps li'), back = document.querySelector('[data-do=foldback]'), next = document.querySelector('[data-do=foldnext]'), pic = document.querySelector('#foldpic');
  if (!open || !next || !open.plan) return;
  list.forEach((li, k) => { k === n - 1 ? li.setAttribute('aria-current', 'step') : li.removeAttribute('aria-current'); li.classList.toggle('past', k < n - 1); });
  back.disabled = !n; next.disabled = false;
  next.textContent = !n ? 'Start' : n === open.plan.steps.length ? 'Start over' : 'Next step';
  if (n) list[n - 1].scrollIntoView({ block: 'nearest', behavior: FoldShow.still() ? 'auto' : 'smooth' });
  if (pic) pic.setAttribute('aria-label', n ? `Step ${n}. ${open.plan.steps[n - 1].text}` : `${open.item.name}, laid out flat`);
}
async function start(item, where, openSheet) {
  if (open && open.show) open.show.stop();
  const me = open = { item, where, plan: null, show: null, auto: false };
  if (F.keepsShape(item.type)) { me.plan = F.guide(item, where, null); openSheet(foldSheet(item, where)); return; }
  openSheet(foldSheet(item, where));
  const canvas = document.querySelector('#foldpic');
  let C = null; try { C = await FoldShow.cloth(item); } catch (e) { }
  const plan = C && C.G && F.guide(item, where, C.G);
  if (open !== me || !canvas.isConnected) return;
  const steps = document.querySelector('#foldsteps');
  if (!plan) { /* a picture too broken to measure: the words still help */
    const words = F.guide({ ...item }, where, F.measure((x, y) => x > 20 && x < 80 && y > 5 && y < 135, 100, 140, item.type)); steps.innerHTML = stepList(words, true); canvas.parentNode.remove(); document.querySelector('[data-do=foldnext]').hidden = document.querySelector('[data-do=foldback]').hidden = true; return;
  }
  me.plan = plan; steps.innerHTML = stepList(plan); document.querySelector('#foldsize').textContent = F.sizeText(plan);
  me.show = FoldShow.player(canvas, plan, C, mark);
  canvas.parentNode.style.aspectRatio = '';
  await me.show.go(0);
  if (!FoldShow.still()) autoplay(me);
}
/* plays once by itself, slowly enough to read. Any tap takes over. */
const wait = ms => new Promise(r => setTimeout(r, ms));
async function autoplay(me) {
  me.auto = true; await wait(700);
  for (let n = 1; n <= me.plan.steps.length; n++) {
    if (!me.auto || open !== me || !document.querySelector('#foldpic')) return;
    if (!await me.show.go(n)) return;
    await wait(500 + me.plan.steps[n - 1].text.length * 22);
  }
  me.auto = false;
}

/* one piece of every kind you own, so you can look up how to fold something in your hands */
function pickSheet(A) {
  const seen = new Set(), L = A.S.items.filter(i => E.TYPES[i.type] && i.status !== 'new').sort((a, b) => ORDER[slotOf(a)] - ORDER[slotOf(b)]).filter(i => !seen.has(i.type) && seen.add(i.type));
  return sheet('What are you folding?', L.length ? `<div class="alts">${L.map(i => `<button data-do="fold" data-id="${esc(i.id)}"><span class="plate">${img(i)}</span><span>${esc(E.TYPES[i.type].label)}</span></button>`).join('')}</div>` : '<p>Add some clothes first, and this shows how to fold each kind.</p><button class="btn hot wide" data-do="add">Add clothes</button>');
}
const laundryBand = A => A.S.items.some(i => E.TYPES[i.type] && !F.keepsShape(i.type)) ? `<div class="band"><div class="in row"><div style="flex:1 1 240px"><h2>Folding</h2><p class="note" style="margin-top:6px">Watch your own clothes get folded, one step at a time.</p></div><button class="btn" data-do="foldpick">${icon('fold')}Show me how</button></div></div>` : '';

/* ---------- packing ---------- */
const HOW = { roll: 'Roll it', flat: 'Fold it', shape: 'As it is' };
const layersOf = (A, R) => F.bag(R.items.map(A.item).filter(Boolean), { bag: A.S.trip.bag, worn: R.worn, extras: R.extras, firstDay: F.firstDays(R.plan) });
const tick = (id, on, inner, more = '') => `<div class="packrow"><label><input type="checkbox" data-check="${esc(id)}"${on ? ' checked' : ''}>${inner}</label>${more}</div>`;
const tally = (n, of) => `${n} of ${of} done`;
const count = (A, R) => { const all = [...R.items, ...R.extras], c = A.S.checked || {}; return tally(all.filter(k => c[k]).length, all.length); };
/* how it goes in the bag, layer by layer, with the checklist in the same order */
function packing(A, R) {
  const told = new Set(), why = s => told.has(s.why) ? '' : (told.add(s.why), esc(s.why));       // each reason once
  const B = layersOf(A, R), chk = A.S.checked || {}, kind = E.BAGS[A.S.trip.bag].label.toLowerCase();
  const piece = (id, note, how) => { const i = A.item(id); return i ? tick(id, chk[id], `${img(i)}<span>${esc(i.name)}${note ? `<small>${note}</small>` : ''}</span>`, how ? `<button class="chip" data-do="fold" data-id="${esc(id)}" data-v="bag" aria-label="How to pack ${esc(i.name)}">${how}</button>` : '') : tick(id, chk[id], `<span class="pouch" aria-hidden="true"></span><span>${esc(id)}${note ? `<small>${note}</small>` : ''}</span>`); };
  return `<div class="band"><div class="in"><div class="row"><h2>Pack it in this order</h2><b class="num push" id="packcount" role="status">${count(A, R)}</b></div>
<p class="note">Your ${kind}, open on the bed. Tap a piece to see how to roll or fold it.${B.tight ? ' It will be snug, so press the air out of each roll.' : ''}</p>
<ol class="layers">${B.layers.map((l, n) => `<li><div class="layerhead"><span class="n num">${n + 1}</span><div><h3>${l.title}</h3>${l.why ? `<p class="small soft">${l.why}</p>` : ''}</div></div>
<canvas class="bagmap" data-layer="${n}" style="aspect-ratio:${FoldShow.ratio(B.space).toFixed(3)}" role="img" aria-label="${esc(`${l.title}: ${l.slots.map(s => s.extra ? s.name : s.item.name).join(', ')}`)}"></canvas>
<div class="packlist">${[...l.slots, ...l.inShoes].map(s => piece(s.id, s.note || (s.edge ? 'Flat around the inside edge' : s.extra ? '' : why(s)), s.extra ? '' : HOW[s.how])).join('')}</div></li>`).join('')}
${B.wear.length ? `<li><div class="layerhead"><span class="n num">${B.layers.length + 1}</span><div><h3>Wear the rest</h3><p class="small soft">The bulkiest pieces travel on you, so they take no room.</p></div></div><div class="packlist">${B.wear.map(id => piece(id, 'Wear it there')).join('')}</div></li>` : ''}</ol>
<div class="note-box"><b>When you get there.</b> Hang up anything you folded flat right away. A few minutes in a steamy bathroom takes out what creases are left. Keep one empty bag for dirty clothes.</div>
<button class="btn hot wide" data-do="packaway" style="margin-top:16px">I'm packed, take these out of the closet</button></div></div>`;
}
/* draws the bags after the markup is on the page */
function fill(el, A) {
  const maps = el.querySelectorAll('canvas[data-layer]'); if (!maps.length || !A.packed) return;
  const B = layersOf(A, A.packed); (async () => { for (const c of maps) { if (!c.isConnected) return; await FoldShow.bagMap(c, B, +c.dataset.layer, A.item).catch(() => { }); } })();
}

/* ---------- buttons ---------- */
const actions = ({ A, openSheet, DO }) => {
  const take = () => { if (open) open.auto = false; return open && open.show; };
  return {
    fold(d) { const i = A.item(d.id); if (i) start(i, d.v || 'home', openSheet); },
    foldpick() { openSheet(pickSheet(A)); },
    foldway(d) { if (open) start(open.item, d.v, openSheet); },
    foldgo(d) { const s = take(), n = +d.v; if (s) s.go(n, n !== s.at + 1); },
    foldnext() { const s = take(); if (s) s.at === s.last ? s.go(0) : s.go(s.at + 1); },
    /* one outfit of the trip, on the figure or on you */
    dayfit(d) { const p = A.packed && A.packed.plan[+d.v]; if (!p || !p.look) return; A.looks = [{ ...p.look, role: 'For the trip' }]; A.idx = 0; DO.tryon(); },
    foldback() { const s = take(); if (s) s.go(s.at - 1, true); },
  };
};
document.addEventListener('change', e => { const c = document.querySelector('#packcount'), all = [...document.querySelectorAll('.layers [data-check]')]; if (c && e.target.dataset.check) c.textContent = tally(all.filter(b => b.checked).length, all.length); });
addEventListener('resize', () => { if (open && open.show && document.querySelector('#foldpic')) open.show.redraw(); });
root.Guide = { button, laundryBand, packing, fill, actions, close() { if (document.querySelector('#sheet').open) return; /* closed and opened again at once */ if (open && open.show) open.show.stop(); open = null; } };
})(self);
