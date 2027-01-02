/* The realistic preview: one request at a time, each tied to the exact outfit it was asked for.
   The pixels are made in a worker (js/tryon.worker.js). This file decides what to ask for, keeps the answers,
   and stops asking on a phone that cannot manage it. It never sends anything anywhere: if this device cannot make
   a preview there is no preview, and the instant view carries on. */
(function (root) {
'use strict';
const KEEP = 6, LIMIT = 60000, FAILS = 3;
const read = (k, or) => { try { return JSON.parse(localStorage.getItem(k)) ?? or; } catch (e) { return or; } }, write = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

/* ---------- how it goes on this phone ---------- */
/* runs: the last 40, each { ms, ok }. Nothing about the photo or the clothes is in it. */
const LOG = 'loadout.preview', MARK = 'loadout.preview.busy';
const log = () => { const v = read(LOG, {}); return { runs: Array.isArray(v.runs) ? v.runs : [], row: v.row || 0, crashed: v.crashed || 0 }; };
function note(ok, ms) { const v = log(); v.runs = [...v.runs, { ok, ms: Math.round(ms) }].slice(-40); v.row = ok ? 0 : v.row + 1; if (ok) v.crashed = 0; write(LOG, v); }
/* a phone that runs out of memory closes the page without a word. The mark left behind says so next time. */
if (read(MARK, null)) { const v = log(); v.row++; v.crashed++; v.runs = [...v.runs, { ok: false, ms: 0 }].slice(-40); write(LOG, v); write(MARK, null); }
/* closing the page on purpose is not running out of memory */
addEventListener('pagehide', () => write(MARK, null));
function stats() {
  const v = log(), t = v.runs.filter(r => r.ok).map(r => r.ms).sort((a, b) => a - b), at = q => t.length ? t[Math.min(t.length - 1, Math.ceil(t.length * q) - 1)] : null;
  return { runs: v.runs.length, failed: v.runs.filter(r => !r.ok).length, median: at(.5), p95: at(.95) };
}
const small = () => (navigator.deviceMemory && navigator.deviceMemory <= 2) || log().crashed > 0;
/* why it is off on this phone, in words, or null */
function off() {
  if (typeof Worker === 'undefined') return 'This browser cannot make realistic previews.';
  if (navigator.deviceMemory && navigator.deviceMemory < 1) return 'This phone does not have enough memory for realistic previews.';
  const v = log();
  if (v.crashed >= 2) return 'Realistic previews ran out of memory on this phone, so they are switched off.';
  if (v.row >= FAILS) return `The last ${FAILS} realistic previews failed on this phone, so they are switched off.`;
  return null;
}
const again = () => { const v = log(); v.row = 0; v.crashed = Math.min(1, v.crashed); write(LOG, v); };

/* ---------- what was asked for ---------- */
/* Everything that changes the picture: which pieces, which picture of each, tucked or not, open or not, and your photo.
   Shoes and hats are not drawn on a photo, so they do not count. */
const SLOTS = ['outer', 'mid', 'top', 'bottom', 'belt'];
function keyOf(look, fit, stamp) {
  const on = k => look[k] && !(k === 'outer' && fit.coatOff), tuck = !!(fit.tuck && Figure.canTuck(look));
  return [stamp, ...SLOTS.map(k => on(k) ? `${k}:${look[k].id}:${look[k].type}:${k === 'belt' ? look[k].color : Art.key(look[k])}` : ''), tuck ? 'in' : 'out', fit.closed && on('outer') ? 'shut' : '', fit.midClosed && look.mid ? 'midshut' : ''].join('|');
}

/* ---------- answers ---------- */
/* kept apart from your photo: { key, at, blob, notes, ms } */
let all = null;
const open = async () => all = all || ((await Store.previews.load().catch(() => null)) || []);
const save = () => Store.previews.save(all).catch(() => { });
const shown = new Map();
async function picture(key) {
  const p = (await open()).find(a => a.key === key);
  if (!p) return null;
  if (!shown.has(key)) { const im = await Pictures.draw(p.blob); shown.set(key, im); if (shown.size > KEEP) shown.delete(shown.keys().next().value); }
  return { ...p, image: shown.get(key) };
}
const has = key => !!(all && all.some(a => a.key === key)), about = key => all && all.find(a => a.key === key) || null;
async function remove(key) { await open(); all = all.filter(a => a.key !== key); shown.delete(key); await save(); }
async function clear() { cancel(); all = []; shown.clear(); await Store.previews.remove().catch(() => { }); }

/* ---------- the work ---------- */
/* The worker's code is fetched once and kept, so each preview after that asks the network for nothing at all. */
let code = null;
const worker = async () => {
  code = code || Promise.all(['drape.js', 'tryon.js', 'tryon.worker.js'].map(async f => { const r = await fetch(new URL('js/' + f, document.baseURI)); if (!r.ok) throw new Error(f + ' ' + r.status); return r.text(); })).then(t => URL.createObjectURL(new Blob([t.join('\n;\n')], { type: 'text/javascript' }))).catch(e => { code = null; throw e; });
  return new Worker(await code, { name: 'tryon' });
};
let seq = 0, job = null;
const state = key => job && job.key === key ? job : null;
function cancel() { if (!job) return; const j = job; job = null; j.over = true; if (j.worker) j.worker.terminate(); write(MARK, null); if (j.stop) j.stop(new Error('cancelled')); }
/* the sorted-out pixels of your photo are the same for every outfit, so they are only worked out once */
let sorted = null;
async function sort(photo, body, stamp) {
  if (!sorted || sorted.stamp !== stamp) sorted = { stamp, looks: await Body.parts(photo, body) };
  return sorted.looks;
}
/* me: { photo, body, points, stamp }. tick(job) is called as it moves along. Resolves to { key, ok, wrong } or throws. */
async function make(look, fit, me, tick = () => { }) {
  cancel();
  const key = keyOf(look, fit, me.stamp), j = job = { id: ++seq, key, share: 0, what: 'Starting', over: false }, from = performance.now(), on = () => { if (j.over) throw new Error('cancelled'); };
  const say = (share, what) => { if (!j.over) { j.share = share; j.what = what; tick(j); } };
  write(MARK, 1);
  try {
    say(.02, 'Looking at your photo');
    let photo = me.photo, k = 1;
    const most = small() ? 900 : 1400;
    if (Math.max(photo.width, photo.height) > most) { k = most / Math.max(photo.width, photo.height); const c = canvasOf(photo.width * k, photo.height * k), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(photo, 0, 0, c.width, c.height); photo = c; }
    const looks = (await sort(me.photo, me.body, me.stamp)).map(l => ({ kinds: l.kinds, left: l.left * k, top: l.top * k, size: l.size * k }));
    on();
    say(.3, 'Getting the clothes ready');
    const { worn, how } = await Figure.wear(look, fit, 720), pieces = {};
    on();
    for (const s of ['top', 'mid', 'outer', 'bottom']) if (worn[s]) pieces[s] = { img: worn[s].img, type: worn[s].type };
    const c = canvasOf(photo.width, photo.height), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(photo, 0, 0);
    const I = g.getImageData(0, 0, c.width, c.height), scale = p => ({ ...p, x: p.x * k, y: p.y * k }), P = me.body.points;
    const points = { shoulders: P.shoulders.map(scale), hips: P.hips.map(scale), ankles: P.ankles.map(scale), knees: P.knees && P.knees.map(scale), arms: P.arms && P.arms.map(a => ({ seen: a.seen, elbow: scale(a.elbow), wrist: scale(a.wrist), hand: a.hand && scale(a.hand) })) };
    const w = j.worker = await worker();
    if (j.over) w.terminate();
    on();
    const r = await new Promise((ok, no) => {
      const t = setTimeout(() => no(new Error('slow')), LIMIT), end = f => v => { clearTimeout(t); w.terminate(); f(v); };
      j.stop = end(no);
      w.onmessage = e => { const m = e.data; if (m.id !== j.id) return; if (m.error) end(no)(new Error(m.error)); else if (m.done) end(ok)(m); else say(.35 + .6 * m.share, m.what); };
      w.onerror = e => end(no)(new Error(e.message || 'worker'));
      w.postMessage({ id: j.id, job: { photo: { width: I.width, height: I.height, data: I.data }, looks, points, pieces, belt: worn.belt, how } }, [I.data.buffer]);
    });
    on();
    if (r.wrong.length) { note(true, performance.now() - from); return { key, ok: false, wrong: r.wrong }; }
    g.putImageData(new ImageData(r.data, r.width, r.height), 0, 0);
    const blob = await new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('blob')), 'image/jpeg', .93));
    on();
    const ms = performance.now() - from;
    await open();
    all = [{ key, at: Date.now(), blob, notes: r.notes, ms: Math.round(ms) }, ...all.filter(a => a.key !== key)].slice(0, KEEP);
    shown.set(key, c);
    await save();
    on();
    note(true, ms);
    return { key, ok: true, facts: r.facts };
  } catch (e) {
    if (!j.over && e.message !== 'cancelled') { note(false, performance.now() - from); console.warn('Loadout: the realistic preview failed.', e); }
    throw j.over ? new Error('cancelled') : e;
  } finally { if (job === j) { job = null; write(MARK, null); } }
}

root.Preview = { keyOf, make, cancel, state, picture, has, about, open, remove, clear, off, again, stats, get busy() { return !!job; } };
})(self);
