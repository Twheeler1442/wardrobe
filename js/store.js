/* Saves closets. The sample closet stays in this browser.
   Your closet goes to the private Claude database when the page runs in Claude, or IndexedDB elsewhere. */
(function (root) {
'use strict';
const C = { db: null, assets: null, uid: null, ready: null }, blobs = new Map();
const connect = () => C.ready = C.ready || (async () => { const cl = root.claude; if (!cl || !cl.use) return false; try { const lim = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]); const [db, assets, user] = await lim(Promise.all([cl.use('db'), cl.use('assets'), cl.use('user')]), 15000) || []; const uid = user && await user.id(); if (db && uid) { C.db = db; C.assets = assets; C.uid = uid; return true; } } catch (e) { } return false; })();

/* ---- IndexedDB ---- */
let idb; const open = () => idb = idb || new Promise((ok, no) => { const r = indexedDB.open('loadout', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const kv = async (mode, fn) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error || new Error('not saved')); }); };

/* a file as plain bytes, and back */
const bare = async blob => ({ bytes: await blob.arrayBuffer(), type: blob.type }), whole = f => !f || f instanceof Blob ? f : new Blob([f.bytes], { type: f.type });

/* ---- Claude database: one document per garment, one for everything else ---- */
const itemsPath = () => `data/users/${C.uid}/closet/items`, statePath = () => `data/users/${C.uid}/loadout`; let saved = new Map(), savedState = '';
async function loadCloud() { const [q, s] = await Promise.all([C.db.collection(itemsPath()).limit(1000).get(), C.db.doc(statePath()).get()]); if (q.metadata && q.metadata.fromCache && !q.docs.length) throw new Error('offline'); saved = new Map(); const items = q.docs.map(d => { const v = JSON.parse(JSON.stringify(d.data())); saved.set(d.id, JSON.stringify(v)); return v; }); const st = s.exists ? JSON.parse(JSON.stringify(s.data())) : {}; savedState = JSON.stringify(st); return { ...st, items }; }
async function saveCloud(S) { const { items, ...rest } = S, now = new Set(items.map(i => i.id)); for (const i of items) { const j = JSON.stringify(i); if (saved.get(i.id) !== j) { await C.db.doc(itemsPath() + '/' + i.id).set(JSON.parse(j)); saved.set(i.id, j); } } for (const id of [...saved.keys()]) if (!now.has(id)) { await C.db.doc(itemsPath() + '/' + id).delete(); saved.delete(id); } const j = JSON.stringify(rest); if (j !== savedState) { await C.db.doc(statePath()).set(JSON.parse(j)); savedState = j; } }

/* ---- this browser: one record. Two open tabs can both save, so each save first looks at what is there
   and keeps the changes from both. ---- */
let seen = { rev: 0, S: null }, onMerge = () => { }, tell = null; const copy = o => JSON.parse(JSON.stringify(o));
try { tell = new BroadcastChannel('loadout'); tell.onmessage = () => { if (!document.hidden) fresh(); }; } catch (e) { }
async function loadBrowser() { const S = await kv('readonly', s => s.get('mine')) || null; seen = { rev: S && S.rev || 0, S }; if (S) sweep(S); return S && copy(S); }
async function saveBrowser(S) {
  const d = await open(), mine = copy(S); let out = mine, joined = false;
  await new Promise((ok, no) => { const t = d.transaction('kv', 'readwrite'), s = t.objectStore('kv'), q = s.get('mine'); q.onsuccess = () => { const now = q.result; if (now && (now.rev || 0) !== seen.rev) { out = Engine.merge(seen.S, mine, now); joined = true; } out.rev = (now && now.rev || 0) + 1; s.put(out, 'mine'); }; t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error || new Error('not saved')); });
  seen = { rev: out.rev, S: out }; if (tell) tell.postMessage(out.rev); if (joined) onMerge(copy(out));
}
/* picks up what another tab saved, as long as nothing here is waiting to be saved */
async function fresh() { if (C.db || !canSave || dirty) return; try { const S = await kv('readonly', s => s.get('mine')); if (S && (S.rev || 0) !== seen.rev && !dirty) { seen = { rev: S.rev || 0, S }; onMerge(copy(S)); } } catch (e) { } }
/* photos nobody uses any more, left behind when the page closed mid-change. Only ones over a day old. */
async function sweep(S) { try { const kept = await asides(), used = new Set([S, ...kept.map(a => a.S)].flatMap(x => x.items).flatMap(photosOf)), keys = await kv('readonly', s => s.getAllKeys()), old = Date.now() - 864e5; for (const k of keys) if (/^ph/.test(k) && !used.has(k) && parseInt(k.slice(2, 10), 36) < old) await kv('readwrite', s => s.delete(k)); } catch (e) { } }

/* ---- you: a photo for the fitting room. Kept apart from the closet, on this device only, and never in a backup ---- */
const me = { load: async () => { const r = await kv('readonly', s => s.get('me')); return r && { ...r, photo: whole(r.photo) }; }, save: async r => { const rec = { ...r, photo: await bare(r.photo) }; return kv('readwrite', s => s.put(rec, 'me')); }, remove: () => kv('readwrite', s => s.delete('me')) };
/* ---- realistic previews of you: a record of their own, so throwing one away never touches the photo ---- */
const previews = { load: async () => { const r = await kv('readonly', s => s.get('me-previews')); return r && r.map(p => ({ ...p, blob: whole(p.blob) })); }, save: async list => { const rec = await Promise.all(list.map(async p => ({ ...p, blob: await bare(p.blob) }))); return kv('readwrite', s => s.put(rec, 'me-previews')); }, remove: () => kv('readwrite', s => s.delete('me-previews')) };

let dirty = false, canSave = false, chain = Promise.resolve(), timer, retry, onError = () => { }, onState = () => { };
async function load(kind) {
  if (kind === 'sample') { try { return JSON.parse(localStorage.getItem('loadout.sample')); } catch (e) { return null; } }
  canSave = false; const S = await connect() ? await loadCloud() : await loadBrowser(); canSave = true; return S;
}
const put = (kind, S) => { if (kind === 'sample') { try { localStorage.setItem('loadout.sample', JSON.stringify(S)); } catch (e) { } return Promise.resolve(); } if (!canSave) return Promise.resolve(); return C.db ? saveCloud(S) : saveBrowser(S); };
/* every change saves itself. If one fails, it keeps trying until it gets through. */
const write = (kind, get, tries = 0) => { clearTimeout(retry); if (kind === 'mine') onState('saving'); return chain = chain.then(() => { if (kind === 'mine') dirty = false; return put(kind, get()); }).then(() => { if (kind === 'mine') onState('saved'); }).catch(e => { if (kind === 'mine') dirty = true; onState('error'); if (!tries) onError(e); retry = setTimeout(() => write(kind, get, tries + 1), Math.min(60000, 4000 * 2 ** tries)); }); };
function save(kind, get) { if (kind === 'mine') dirty = true; clearTimeout(timer); timer = setTimeout(() => write(kind, get), 350); }
/* saves what is waiting right now. With nothing waiting it does nothing, so an old tab cannot undo a newer one. */
const flush = (kind, S) => { if (kind === 'mine' && !dirty) return chain; clearTimeout(timer); return write(kind, () => S); };
/* is there already a closet of their own? Used when this browser has forgotten which one was open. */
async function peek() { try { if (await connect()) return !!(await C.db.collection(itemsPath()).limit(1).get()).docs.length; const S = await kv('readonly', s => s.get('mine')); return !!(S && S.items && S.items.length); } catch (e) { return false; } }
/* asks the browser not to clear the closet when space runs low */
const keep = () => { try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { }); } catch (e) { } };

/* ---- photos ---- */
/* every picture a piece can have: the photo itself, the one shown, one with its creases, one fully ironed, and the lined-up before */
const { PICS, photosOf } = Vault;
/* Some Safari windows, private ones among them, refuse to keep a file in their database. The same bytes without
   the file around them are fine. */
async function putFile(id, blob) {
  try { await kv('readwrite', s => s.put(blob, id)); } catch (e) {
    const b = await bare(blob);
    await kv('readwrite', s => s.put(b, id));
  }
}
async function addPhoto(blob) {
  if (await connect() && C.assets) {
    const a = await C.assets.upload(await Pictures.plain(blob));
    blobs.set(a.id, a.url || '/_blob/' + a.id);
    return a.id;
  }
  const id = 'ph' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  await putFile(id, blob);
  return id;
}
/* the file itself, exactly as it was saved */
async function raw(id) {
  if (await connect() && !/^ph/.test(id)) {
    const r = await fetch(blobs.get(id) || '/_blob/' + id);
    if (!r.ok) throw new Error('photo ' + r.status);
    return r.blob();
  }
  const b = whole(await kv('readonly', s => s.get(id)));
  if (!b) throw new Error('photo missing');
  return b;
}
/* an address an <img> can show. max: a smaller copy will do, which saves memory where pictures are joined from two halves */
async function photo(id, max) {
  const small = max && blobs.get(id + '@' + max), u = small || blobs.get(id);
  if (u) return u;
  if (await connect() && !/^ph/.test(id)) return '/_blob/' + id;
  const b = await raw(id), cut = Pictures.isCutout(b), made = await Pictures.url(b, max);
  blobs.set(cut && max ? id + '@' + max : id, made);
  return made;
}
async function dropPhoto(id) { if (!id) return; try { if (C.assets && !/^ph/.test(id)) await C.assets.delete(id); else await kv('readwrite', s => s.delete(id)); } catch (e) { } }

/* Pictures saved as big PNGs before there was a smaller way. A few at a time, each replaced only once the
   small copy has been read back. */
async function slim(most = 30) {
  if (C.db || await Pictures.canWebp()) return 0;
  const keys = (await kv('readonly', s => s.getAllKeys())).filter(k => /^ph/.test(k));
  let done = 0;
  for (const id of keys) {
    if (done >= most || document.hidden) break;
    try {
      const big = whole(await kv('readonly', s => s.get(id)));
      if (!big || big.type !== 'image/png') continue;
      const c = await Pictures.draw(big), small = await Pictures.split(c), back = await Pictures.draw(small);
      if (small.size < big.size && back.width === c.width && back.height === c.height) await putFile(id, small);
      done++;
    } catch (e) { /* it stays as it was */ }
  }
  return done;
}

/* ---- one file with the whole closet in it, photos included ---- */
/* makes the file, then reads all of it back before calling it good */
async function backup(S, onStep) {
  const made = await Vault.pack(S, raw, onStep);
  if (!await Vault.check(made.blob)) throw new Error('the file did not read back');
  return made;
}
/* Safari keeps a piece of a chosen file as a pointer to that file, and loses it once the file is let go.
   So each photo is copied out first. */
const loose = async part => new Blob([await part.arrayBuffer()], { type: part.type });
/* copies pieces out of a backup, with their photos, under new photo names so nothing here is overwritten */
async function bringIn(file, items, onStep = () => { }) {
  const ids = [...new Set(items.flatMap(photosOf))].filter(id => file.photo(id)), names = new Map();
  let n = 0;
  try {
    for (const id of ids) { names.set(id, await addPhoto(await loose(await file.photo(id)))); onStep(++n, ids.length); }
  } catch (e) {
    for (const id of names.values()) dropPhoto(id);
    throw e;
  }
  return items.map(i => ({ ...i, ...Object.fromEntries(PICS.filter(k => i[k]).map(k => [k, names.get(i[k])])) }));
}

/* ---- closets set aside: when one is replaced, the old one is kept for a week ---- */
const WEEK = 7 * 864e5;
async function asides() {
  const all = await kv('readonly', s => s.get('aside')) || [], now = all.filter(a => Date.now() - a.at < WEEK);
  if (now.length !== all.length) await kv('readwrite', s => s.put(now, 'aside'));
  return now;
}
async function setAside(S) { const all = await asides(); await kv('readwrite', s => s.put([...all, { at: Date.now(), S: copy(S) }], 'aside')); }
async function takeAside(at) {
  const all = await asides(), one = all.find(a => a.at === at);
  if (one) await kv('readwrite', s => s.put(all.filter(a => a !== one), 'aside'));
  return one && one.S;
}

root.Store = { me, previews, PICS, photosOf, fresh, connect, load, save, flush, addPhoto, photo, dropPhoto, peek, keep, raw, slim, backup, read: Vault.open, bringIn, asides, setAside, takeAside, where: () => C.db ? 'claude' : 'browser', set onMerge(f) { onMerge = f; }, set onError(f) { onError = f; }, set onState(f) { onState = f; } };
})(self);
