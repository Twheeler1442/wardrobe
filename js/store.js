/* Saves closets. The sample closet stays in this browser.
   Your closet goes to the private Claude database when the page runs in Claude, or IndexedDB elsewhere. */
(function (root) {
'use strict';
const C = { db: null, assets: null, uid: null, ready: null }, blobs = new Map();
const connect = () => C.ready = C.ready || (async () => { const cl = root.claude; if (!cl || !cl.use) return false; try { const lim = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]); const [db, assets, user] = await lim(Promise.all([cl.use('db'), cl.use('assets'), cl.use('user')]), 15000) || []; const uid = user && await user.id(); if (db && uid) { C.db = db; C.assets = assets; C.uid = uid; return true; } } catch (e) { } return false; })();

/* ---- IndexedDB ---- */
let idb; const open = () => idb = idb || new Promise((ok, no) => { const r = indexedDB.open('loadout', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const kv = async (mode, fn) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => ok(q && q.result); t.onerror = () => no(t.error); }); };

/* ---- Claude database: one document per garment, one for everything else ---- */
const itemsPath = () => `data/users/${C.uid}/closet/items`, statePath = () => `data/users/${C.uid}/loadout`; let saved = new Map(), savedState = '';
async function loadCloud() { const [q, s] = await Promise.all([C.db.collection(itemsPath()).limit(1000).get(), C.db.doc(statePath()).get()]); if (q.metadata && q.metadata.fromCache && !q.docs.length) throw new Error('offline'); saved = new Map(); const items = q.docs.map(d => { const v = JSON.parse(JSON.stringify(d.data())); saved.set(d.id, JSON.stringify(v)); return v; }); const st = s.exists ? JSON.parse(JSON.stringify(s.data())) : {}; savedState = JSON.stringify(st); return { ...st, items }; }
async function saveCloud(S) { const { items, ...rest } = S, now = new Set(items.map(i => i.id)); for (const i of items) { const j = JSON.stringify(i); if (saved.get(i.id) !== j) { await C.db.doc(itemsPath() + '/' + i.id).set(JSON.parse(j)); saved.set(i.id, j); } } for (const id of [...saved.keys()]) if (!now.has(id)) { await C.db.doc(itemsPath() + '/' + id).delete(); saved.delete(id); } const j = JSON.stringify(rest); if (j !== savedState) { await C.db.doc(statePath()).set(JSON.parse(j)); savedState = j; } }

let canSave = false, chain = Promise.resolve(), timer, retry, onError = () => { }, onState = () => { };
async function load(kind) {
  if (kind === 'sample') { try { return JSON.parse(localStorage.getItem('loadout.sample')); } catch (e) { return null; } }
  canSave = false; const S = await connect() ? await loadCloud() : (await kv('readonly', s => s.get('mine')).catch(() => null)); canSave = true; return S;
}
const put = (kind, S) => { if (kind === 'sample') { try { localStorage.setItem('loadout.sample', JSON.stringify(S)); } catch (e) { } return Promise.resolve(); } if (!canSave) return Promise.resolve(); return C.db ? saveCloud(S) : kv('readwrite', s => s.put(JSON.parse(JSON.stringify(S)), 'mine')); };
/* every change saves itself. If one fails, it keeps trying until it gets through. */
const write = (kind, get, tries = 0) => { clearTimeout(retry); if (kind === 'mine') onState('saving'); return chain = chain.then(() => put(kind, get())).then(() => { if (kind === 'mine') onState('saved'); }).catch(e => { onState('error'); if (!tries) onError(e); retry = setTimeout(() => write(kind, get, tries + 1), Math.min(60000, 4000 * 2 ** tries)); }); };
function save(kind, get) { clearTimeout(timer); timer = setTimeout(() => write(kind, get), 350); }
const flush = (kind, S) => { clearTimeout(timer); return write(kind, () => S); };
/* is there already a closet of their own? Used when this browser has forgotten which one was open. */
async function peek() { try { if (await connect()) return !!(await C.db.collection(itemsPath()).limit(1).get()).docs.length; const S = await kv('readonly', s => s.get('mine')); return !!(S && S.items && S.items.length); } catch (e) { return false; } }
/* asks the browser not to clear the closet when space runs low */
const keep = () => { try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { }); } catch (e) { } };

/* ---- photos ---- */
async function addPhoto(blob) { if (await connect() && C.assets) { const a = await C.assets.upload(blob); blobs.set(a.id, a.url || '/_blob/' + a.id); return a.id; } const id = 'ph' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); await kv('readwrite', s => s.put(blob, id)); blobs.set(id, URL.createObjectURL(blob)); return id; }
async function photo(id) { if (blobs.has(id)) return blobs.get(id); if (await connect() && !/^ph/.test(id)) return '/_blob/' + id; const b = await kv('readonly', s => s.get(id)); const u = URL.createObjectURL(b); blobs.set(id, u); return u; }
async function dropPhoto(id) { if (!id) return; try { if (C.assets && !/^ph/.test(id)) await C.assets.delete(id); else await kv('readwrite', s => s.delete(id)); } catch (e) { } }
/* ---- one file with the whole closet in it, photos included ---- */
const dataUrl = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
async function backup(S, onStep = () => { }) { const ids = [...new Set(S.items.flatMap(i => [i.photo, i.orig]).filter(Boolean))], photos = {}; let n = 0; for (const id of ids) { try { photos[id] = await dataUrl(await (await fetch(await photo(id))).blob()); } catch (e) { } onStep(++n, ids.length); } return new Blob([JSON.stringify({ app: 'loadout', v: 1, made: new Date().toISOString(), closet: S, photos })], { type: 'application/json' }); }
async function restore(file, onStep = () => { }) { const j = JSON.parse(await file.text()); if (!j || j.app !== 'loadout' || !j.closet || !Array.isArray(j.closet.items)) throw new Error('not a backup'); const map = {}, all = Object.entries(j.photos || {}).filter(([, u]) => /^data:image\/(webp|jpeg|png);base64,/.test(u)); let n = 0; for (const [id, u] of all) { map[id] = await addPhoto(await (await fetch(u)).blob()); onStep(++n, all.length); } return { ...j.closet, items: j.closet.items.map(i => ({ ...i, photo: map[i.photo], orig: map[i.orig] })) }; }
root.Store = { connect, load, save, flush, addPhoto, photo, dropPhoto, peek, keep, backup, restore, where: () => C.db ? 'claude' : 'browser', set onError(f) { onError = f; }, set onState(f) { onState = f; } };
})(self);
