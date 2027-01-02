/* The fitting room: your clothes on a mannequin, or on you. Also draws the figures on the Outfits and Taste screens.
   markup first, then drawing, then what the buttons do. */
(function (root) {
'use strict';

const { esc, icon, img } = V, E = Engine;
const ROWS = [['outer', 'Jacket'], ['mid', 'Layer'], ['top', 'Top'], ['bottom', 'Bottoms'], ['shoes', 'Shoes'], ['belt', 'Belt'], ['hat', 'Hat']];
const OPTIONAL = new Set(['outer', 'mid', 'belt', 'hat']);
/* top to bottom, the way you would point at someone */
const ORDER = ['hat', 'outer', 'mid', 'top', 'belt', 'bottom', 'shoes'];
const slotOf = i => E.TYPES[i.type].slot;
const usable = i => E.TYPES[i.type] && i.status !== 'new';
const dressLevel = i => i.f ?? E.TYPES[i.type].f;
/* a button-down or polo with smart trousers is worn tucked in */
const neat = L => !!(L.top && L.bottom) && ['oxford', 'polo'].includes(L.top.type) && dressLevel(L.bottom) >= 3 && !E.TYPES[L.bottom.type].short;
const namesIn = L => ORDER.map(k => L[k]).filter(Boolean).map(i => i.name);

/* ---------- you, once you have added a photo ---------- */
const Me = { on: false, how: 'head', ready: null };
const memo = { get() { try { return JSON.parse(localStorage.getItem('loadout.who')) || {}; } catch (e) { return {}; } }, set(v) { try { localStorage.setItem('loadout.who', JSON.stringify(v)); } catch (e) { } } };
function build(photo, body) { Me.ready = { photo, points: body.points, head: Body.head(photo, body) }; }
/* the saved photo, if there is one. Needed before the first figure is drawn. */
let opened;
const openMe = () => opened = opened || (async () => {
  const was = memo.get();
  Me.how = was.how === 'photo' ? 'photo' : 'head';
  try {
    const rec = await Store.me.load();
    if (!rec) return;
    build(await Pictures.draw(rec.photo), rec.body);
    Me.on = !!was.me;
  } catch (e) { Me.ready = null; }
})();

/* ---------- markup ---------- */
const shown = new Map();
/* a canvas that gets its figure once it is on the page */
function figure(key, L, opt = {}) {
  shown.set(key, { L, opt: { tuck: neat(L), ...opt } });
  return `<canvas class="fig" data-fig="${esc(key)}" role="img" aria-label="A figure wearing ${esc(namesIn(L).join(', '))}"></canvas>`;
}
/* one outfit on the Outfits screen: the figure, and its pieces beside it to tap */
function outfit(key, L, hold = {}) {
  const part = k => {
    const i = L[k];
    return i ? `<button class="${hold[k] === i.id ? 'held' : ''}" data-do="piece" data-slot="${k}" aria-label="${esc(i.name)}. Swap or hold">${img(i)}</button>` : '';
  };
  return `<div class="dressed">${figure(key, L)}<div class="parts">${ORDER.map(part).join('')}</div></div>`;
}

const chevron = d => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d < 0 ? 'm14.5 5-7 7 7 7' : 'm9.5 5 7 7-7 7'}"/></svg>`;
const ZONES = [['top', 33, 'top'], ['bottom', 61, 'bottoms'], ['shoes', 88, 'shoes']];
const arrows = () => ZONES.map(([k, y, l]) => [-1, 1].map(d => `<button class="ar ${d < 0 ? 'l' : 'r'}" style="top:${y}%" data-do="fitstep" data-slot="${k}" data-v="${d}" aria-label="${d < 0 ? 'Previous' : 'Next'} ${l}">${chevron(d)}</button>`).join('')).join('');

const thumb = (k, i, on) => `<button class="thumb" data-do="fitput" data-slot="${k}" data-id="${i ? esc(i.id) : ''}" aria-pressed="${on}" aria-label="${i ? esc(i.name) + (i.status === 'wash' ? ', dirty' : '') : 'None'}">${i ? img(i) : 'None'}${i && i.status === 'wash' ? `<i class="dirty">${icon('wash')}</i>` : ''}</button>`;
function rows(A, L) {
  const clean = i => (i.status || 'clean') === 'clean' ? 0 : 1;
  return ROWS.map(([k, label]) => {
    const own = A.S.items.filter(i => usable(i) && slotOf(i) === k).sort((a, b) => clean(a) - clean(b));
    if (!own.length) return '';
    return `<section class="rack"><h3>${label}</h3><div class="scroll" data-slot="${k}">${OPTIONAL.has(k) ? thumb(k, null, !L[k]) : ''}${own.map(i => thumb(k, i, L[k] === i)).join('')}</div></section>`;
  }).join('');
}

const PRIVATE = 'It stays on this device. It is not uploaded, and it is left out of backups.';
function mePanel() {
  const add = (label, cls) => `<label class="btn ${cls} filebtn">${icon('up')}${label}<input type="file" id="mephoto" accept="image/*"></label>`;
  if (!Me.ready) {
    return `<div class="mebox"><h2>See it on you</h2><p>Use a full-length photo of yourself: facing the camera, head to shoes, arms a little away from your sides.</p>
    <div class="acts fit">${add('Add a photo of me', '')}${Camera.button()}</div><p class="small soft">${PRIVATE}</p><p id="memsg" class="note" role="status" hidden></p></div>`;
  }
  return `<div class="mebox"><div class="seg" role="group" aria-label="How to show you">${[['head', 'My head on the figure'], ['photo', 'My whole photo']].map(([k, l]) => `<button class="chip" data-do="mehow" data-v="${k}" aria-pressed="${Me.how === k}">${l}</button>`).join('')}</div>
  <div class="row small"><label class="link filebtn">Change my photo<input type="file" id="mephoto" accept="image/*"></label>${Camera.can() ? '<button class="link" data-do="selfie">Take a new one</button>' : ''}<button class="link" data-do="meremove">Delete my photo</button></div>
  <p class="small soft">${PRIVATE}</p><p id="memsg" class="note" role="status" hidden></p></div>`;
}

const who = () => `<div class="row"><h1>Fitting room</h1><div class="seg push" role="group" aria-label="Who to dress"><button class="chip" data-do="who" data-v="form" aria-pressed="${!Me.on}">Mannequin</button><button class="chip" data-do="who" data-v="me" aria-pressed="${Me.on}">Me</button></div></div>`;
const canDress = A => ['top', 'bottom', 'shoes'].every(k => A.S.items.some(i => usable(i) && slotOf(i) === k));
function needMore() {
  return `<div class="lining"><div class="band"><div class="in"><h1>Add a few more clothes first</h1><p style="margin:12px 0 18px;max-width:34em">The figure needs at least one top, one pair of trousers or shorts, and one pair of shoes.</p><div class="acts"><button class="btn" data-do="add">Add clothes</button><button class="btn line" data-do="sample">Try it with sample clothes</button></div></div></div></div>`;
}
/* the score line and the buttons, redrawn on every change */
function facts(A, L) {
  const c = A.ctx(), r = E.rate(L, c, A.S.taste), where = `${E.OCC[c.occ].label.toLowerCase()} at ${c.lo} to ${c.hi}°F`;
  const front = (slot, closed) => `<button class="btn line" data-do="fitfront" data-slot="${slot}">${closed ? 'Open' : 'Close'} ${esc(E.TYPES[L[slot].type].label.toLowerCase())}</button>`;
  return `<div class="role"><span>${r ? `For ${esc(where)}` : 'Pick a top, bottoms and shoes'}</span><span class="num">${r ? `${Math.round(r.score * 100)} out of 100` : ''}</span></div>
  <p class="wearing">${esc(namesIn(L).join(', '))}</p>
  <div class="acts"><button class="btn" data-do="fitnext">Dress me</button><button class="btn line" data-do="fitwear"${r ? '' : ' disabled'}>Wear this</button>${Figure.canTuck(L) ? `<button class="btn line" data-do="fittuck" aria-pressed="${!!A.fit.tuck}">${A.fit.tuck ? 'Untuck' : 'Tuck in'}</button>` : ''}${L.top && Figure.opens(L.mid) ? front('mid', A.fit.midClosed) : ''}${L.outer && !A.fit.coatOff && (L.mid || L.top) ? front('outer', A.fit.closed) : ''}${L.outer ? `<button class="btn line" data-do="fitcoat" aria-pressed="${!!A.fit.coatOff}">${A.fit.coatOff ? 'Coat on' : 'Coat off'}</button>` : ''}</div>`;
}
function room(A) {
  if (!canDress(A)) return needMore();
  const L = lookOf(A);
  /* with no photo yet, asking for one comes first. After that, its settings sit below the figure. */
  const ask = Me.on && !Me.ready;
  return `<div class="lining">${ask ? `<div class="in">${mePanel()}</div>` : ''}<div class="in fitroom"><div id="stage">${figure('room', L, { room: true, tuck: A.fit.tuck, coatOff: A.fit.coatOff, closed: A.fit.closed, midClosed: A.fit.midClosed })}${arrows()}</div><div id="fitfacts">${facts(A, L)}</div></div></div>
  <div class="band"><div class="in">${Me.on && !ask ? mePanel() : ''}<div id="racks">${rows(A, L)}</div></div></div>`;
}

/* ---------- what is on the figure ---------- */
/* ids are kept, not pieces, so a rename or a new photo shows up here too */
function lookOf(A) {
  const L = {};
  for (const [k] of ROWS) {
    const i = A.fit.ids[k] && A.item(A.fit.ids[k]);
    if (i && usable(i) && slotOf(i) === k) L[k] = i;
  }
  return L;
}
const idsOf = L => Object.fromEntries(Object.entries(L).filter(([, i]) => i).map(([k, i]) => [k, i.id]));
/* starts from the best outfit, or from the first thing in each row */
function begin(A, L) {
  const best = L || A.looks[A.idx] && A.looks[A.idx].look || {}, first = k => A.S.items.find(i => usable(i) && slotOf(i) === k && (i.status || 'clean') === 'clean') || A.S.items.find(i => usable(i) && slotOf(i) === k);
  const look = { ...best };
  for (const k of ['top', 'bottom', 'shoes']) if (!look[k]) look[k] = first(k);
  A.fit = { kind: A.kind, ids: idsOf(look), coatOff: false, tuck: !!(look.top && look.bottom && neat(look)), seen: [] };
}
const ensure = A => { if (!A.fit || A.fit.kind !== A.kind) begin(A); };

/* where a rack has to scroll to for this piece to sit in the middle */
const centred = b => b.offsetLeft - b.parentNode.offsetLeft - b.parentNode.clientWidth / 2 + b.clientWidth / 2;

/* ---------- drawing, one figure at a time ---------- */
let line = Promise.resolve();
async function drawOne(c) {
  const f = shown.get(c.dataset.fig);
  if (!f || !c.isConnected) return;
  const you = Me.on && Me.ready, me = you && (f.opt.room && Me.how === 'photo' ? { photo: you.photo, points: you.points } : { head: you.head });
  if (await Figure.draw(c, f.L, { ...f.opt, me })) c.classList.add('on');
  await new Promise(r => setTimeout(r, 0));
}
function paint(el) {
  for (const b of el.querySelectorAll('#racks .thumb[aria-pressed=true]')) b.parentNode.scrollLeft = centred(b);
  for (const c of el.querySelectorAll('canvas[data-fig]')) line = line.then(openMe).then(() => drawOne(c)).catch(() => { });
  return line;
}
let resized;
addEventListener('resize', () => { clearTimeout(resized); resized = setTimeout(() => paint(document), 150); });

/* ---------- actions ---------- */
function actions(app) {
  const { A } = app, $ = s => document.querySelector(s);
  /* your photo takes a moment to load, and the screen may be drawn by then */
  openMe().then(() => { if (Me.ready && A.S && A.tab === 'fit') app.draw(); });
  /* a change of clothes redraws the figure and the numbers, and leaves the racks where they were scrolled to */
  function show() {
    const L = lookOf(A), stage = $('#stage');
    if (!stage) return;
    shown.set('room', { L, opt: { room: true, tuck: A.fit.tuck, coatOff: A.fit.coatOff, closed: A.fit.closed, midClosed: A.fit.midClosed } });
    stage.querySelector('canvas').setAttribute('aria-label', `A figure wearing ${namesIn(L).join(', ')}`);
    $('#fitfacts').innerHTML = facts(A, L);
    for (const b of document.querySelectorAll('#racks .thumb')) b.setAttribute('aria-pressed', (A.fit.ids[b.dataset.slot] || '') === b.dataset.id);
    paint(stage);
  }
  function put(slot, id) {
    const was = lookOf(A), auto = A.fit.tuck === neat(was);
    A.fit.ids = { ...A.fit.ids, [slot]: id || undefined };
    if (slot === 'outer') A.fit.coatOff = A.fit.closed = false;
    if (slot === 'mid') A.fit.midClosed = false;
    /* until you decide, tucking in follows the clothes */
    if (auto) A.fit.tuck = neat(lookOf(A));
    show();
  }
  function step(slot, d) {
    const L = [...document.querySelectorAll(`#racks [data-slot="${slot}"] .thumb`)], n = L.findIndex(b => b.getAttribute('aria-pressed') === 'true');
    if (!L.length) return;
    const b = L[(n + d + L.length) % L.length], rack = b.parentNode;
    put(slot, b.dataset.id);
    rack.scrollTo({ left: centred(b), behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  }
  const openRoom = L => { begin(A, L); app.shut(); if (A.tab === 'fit') app.draw(); else location.hash = 'fit'; };
  const tell = text => { const m = $('#memsg'); if (m) { m.hidden = !text; m.textContent = text; } };

  async function addMe(file) {
    tell('Finding your shoulders, hips and feet. The first time takes a few seconds.');
    try {
      const photo = await app.shrink(file, 1400), body = await Body.find(photo), wrong = Body.problem(body, photo.width, photo.height);
      if (wrong) return tell(wrong);
      build(photo, body);
      await Store.me.save({ photo: await app.blobOf(photo, 'image/jpeg', .9), body });
      Me.on = true;
      memo.set({ me: true, how: Me.how });
      app.draw();
    } catch (e) {
      console.warn('Loadout: the photo of you was not used.', e);
      tell(/model|slow|json|wasm/.test(String(e && e.message)) ? 'The part that finds you did not load. Check your connection and try again.' : 'That photo could not be used. Save it as a JPEG and try again.');
    }
  }

  return {
    tryon() { const L = A.looks[A.idx]; if (L) openRoom(L.look); },
    /* one piece from its own page, with the best of the rest around it */
    tryitem() {
      const i = app.editing(), slot = slotOf(i), ctx = A.ctx(), best = E.generate(A.S.items, ctx, { taste: A.S.taste, hold: { [slot]: i.id }, anyState: true, keep: 1, floor: 0 }).looks[0];
      openRoom({ ...(best && E.CORE.includes(slot) ? best.look : A.looks[0] && A.looks[0].look), [slot]: i });
    },
    fitput(d) { put(d.slot, d.id); },
    fitstep(d) { step(d.slot, +d.v); },
    fittuck() { A.fit.tuck = !A.fit.tuck; show(); },
    fitfront(d) {
      const key = d.slot === 'mid' ? 'midClosed' : 'closed';
      A.fit[key] = !A.fit[key];
      show();
    },
    fitcoat() { A.fit.coatOff = !A.fit.coatOff; show(); },
    fitnext() {
      const r = E.threeLooks(A.S.items, A.ctx(), { taste: A.S.taste, seen: new Set(A.fit.seen) }), L = r.picks[0];
      if (!L) return app.toast(`Nothing clean works for ${E.OCC[A.ctx().occ].label.toLowerCase()} today. Build it yourself from the rows.`);
      A.fit.seen = A.fit.seen.includes(L.key) ? [L.key] : [...A.fit.seen, L.key];
      A.fit.ids = idsOf(L.look);
      A.fit.tuck = neat(L.look);
      A.fit.coatOff = A.fit.closed = A.fit.midClosed = false;
      show();
    },
    fitwear() {
      const L = E.rate(lookOf(A), A.ctx(), A.S.taste);
      if (!L) return;
      A.looks = [{ ...L, role: 'Your outfit' }];
      A.idx = 0;
      app.DO.wear();
    },
    who(d) { Me.on = d.v === 'me'; memo.set({ me: Me.on, how: Me.how }); app.draw(); },
    mehow(d) { Me.how = d.v; memo.set({ me: Me.on, how: Me.how }); app.draw(); },
    async meremove() {
      try { await Store.me.remove(); } catch (e) { return app.toast('It could not be deleted. Try again.'); }
      Me.ready = null;
      Me.on = false;
      memo.set({ me: false, how: 'head' });
      app.draw();
      app.toast('Your photo is deleted');
    },
    addMe, step,
  };
}

/* swipe on the body itself: the chest changes the top, the legs the bottoms, the feet the shoes */
function gestures(DO) {
  let from = null;
  document.addEventListener('pointerdown', e => { from = e.target.closest && e.target.closest('#stage') ? { x: e.clientX, y: e.clientY } : null; });
  document.addEventListener('pointerup', e => {
    const a = from, stage = document.querySelector('#stage');
    from = null;
    if (!a || !stage) return;
    const dx = e.clientX - a.x, dy = e.clientY - a.y, box = stage.getBoundingClientRect(), v = (a.y - box.top) / box.height;
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.4) DO.step(v < .47 ? 'top' : v < .8 ? 'bottom' : 'shoes', dx < 0 ? 1 : -1);
  });
}

V.fit = A => { ensure(A); return room(A); };
V.heads.fit = who;
root.Fitting = { figure, outfit, paint, actions, gestures, canDress, neat, me: Me };
})(self);
