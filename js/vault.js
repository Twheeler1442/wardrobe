/* Backup files. A backup is an ordinary zip: closet.json, and one file for each photo.
   It is written and read one photo at a time, so a big closet does not have to fit in memory. */
(function (root) {
'use strict';

const PICS = ['orig', 'photo', 'rough', 'flat', 'before'];
const EXT = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'application/x-loadout-cutout': 'cutout' };
const TYPE = Object.fromEntries(Object.entries(EXT).map(([type, ext]) => [ext, type]));
const NOT_OURS = 'not a backup';

const photosOf = item => PICS.map(k => item[k]).filter(Boolean);

/* ---------- a small zip, stored and not compressed: photos do not shrink any further ---------- */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const bytesOf = async blob => new Uint8Array(await blob.arrayBuffer());

/* fields: [size in bytes, value], written low byte first as zip wants */
function record(fields) {
  const out = new Uint8Array(fields.reduce((n, [size]) => n + size, 0));
  let at = 0;
  for (const [size, value] of fields) {
    for (let i = 0; i < size; i++) out[at++] = Math.floor(value / 256 ** i) & 255;
  }
  return out;
}

const LOCAL = 0x04034b50, ENTRY = 0x02014b50, END = 0x06054b50, UTF8 = 0x0800, DAY = 0x21;
function writer() {
  const parts = [], entries = [];
  let at = 0;
  const push = part => { parts.push(part); at += part.size ?? part.length; };
  return {
    async add(name, blob) {
      const label = new TextEncoder().encode(name), crc = crc32(await bytesOf(blob));
      const same = [[2, UTF8], [2, 0], [2, 0], [2, DAY], [4, crc], [4, blob.size], [4, blob.size], [2, label.length], [2, 0]];
      entries.push({ label, same, start: at });
      push(record([[4, LOCAL], [2, 20], ...same]));
      push(label);
      push(blob);
    },
    finish() {
      const start = at;
      for (const e of entries) {
        push(record([[4, ENTRY], [2, 20], [2, 20], ...e.same, [2, 0], [2, 0], [2, 0], [4, 0], [4, e.start]]));
        push(e.label);
      }
      push(record([[4, END], [2, 0], [2, 0], [2, entries.length], [2, entries.length], [4, at - start], [4, start], [2, 0]]));
      return new Blob(parts, { type: 'application/octet-stream' });
    },
  };
}

/* the list at the end of a zip says where everything is. Nothing else is read until it is asked for. */
async function reader(file) {
  const tail = await bytesOf(file.slice(Math.max(0, file.size - 22))), t = new DataView(tail.buffer);
  if (tail.length < 22 || t.getUint32(0, true) !== END) throw new Error(NOT_OURS);
  const count = t.getUint16(10, true), size = t.getUint32(12, true), start = t.getUint32(16, true);
  const list = await bytesOf(file.slice(start, start + size)), v = new DataView(list.buffer), entries = new Map();
  let at = 0;
  for (let n = 0; n < count; n++) {
    if (at + 46 > list.length || v.getUint32(at, true) !== ENTRY) throw new Error(NOT_OURS);
    const label = v.getUint16(at + 28, true), skip = v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    const name = new TextDecoder().decode(list.subarray(at + 46, at + 46 + label));
    entries.set(name, { crc: v.getUint32(at + 16, true), size: v.getUint32(at + 20, true), from: v.getUint32(at + 42, true) + 30 + label });
    at += 46 + label + skip;
  }
  const get = name => {
    const e = entries.get(name);
    return e ? file.slice(e.from, e.from + e.size, TYPE[name.split('.').pop()] || '') : null;
  };
  const sound = async name => {
    const e = entries.get(name), b = await bytesOf(get(name));
    return b.length === e.size && crc32(b) === e.crc;
  };
  return { names: [...entries.keys()], get, sound };
}

/* ---------- making a backup ---------- */
/* getPhoto(id) gives a Blob, or throws. Photos that cannot be read are listed, never skipped in silence. */
async function pack(closet, getPhoto, onStep = () => { }) {
  const owner = new Map(), files = {}, missing = [], zip = writer();
  for (const item of closet.items) for (const id of photosOf(item)) if (!owner.has(id)) owner.set(id, item);
  let n = 0;
  for (const [id, item] of owner) {
    try {
      const blob = await getPhoto(id);
      if (!blob || !blob.size) throw new Error('empty');
      const name = `photos/${id.replace(/[^\w-]/g, '_')}.${EXT[blob.type] || 'webp'}`;
      await zip.add(name, blob);
      files[id] = name;
    } catch (e) {
      missing.push({ id, piece: item.name });
    }
    onStep(++n, owner.size);
  }
  const about = { app: 'loadout', v: 2, made: new Date().toISOString(), closet, files };
  await zip.add('closet.json', new Blob([JSON.stringify(about)]));
  return { blob: zip.finish(), asked: owner.size, missing };
}

/* ---------- reading one ---------- */
function usable(about) {
  const ok = about && about.app === 'loadout' && about.closet && Array.isArray(about.closet.items);
  if (!ok) throw new Error(NOT_OURS);
  return about;
}

/* until December 2026 a backup was one long JSON file with the photos written as text */
async function openOld(file) {
  let about;
  try { about = JSON.parse(await file.text()); } catch (e) { throw new Error(NOT_OURS); }
  const { closet, made, photos = {} } = usable(about);
  const photo = id => {
    const u = photos[id];
    return typeof u === 'string' && /^data:image\/(webp|jpeg|png);base64,/.test(u) ? fetch(u).then(r => r.blob()) : null;
  };
  return { closet, made, photo };
}

async function open(file) {
  const first = await bytesOf(file.slice(0, 2));
  if (first[0] !== 0x50 || first[1] !== 0x4b) return openOld(file);
  const zip = await reader(file), text = zip.get('closet.json');
  if (!text) throw new Error(NOT_OURS);
  const { closet, made, files = {} } = usable(JSON.parse(await text.text()));
  return { closet, made, photo: id => files[id] ? zip.get(files[id]) : null };
}

/* reads the whole file back and compares it with the sums written in it */
async function check(file) {
  try {
    const zip = await reader(file);
    for (const name of zip.names) if (!await zip.sound(name)) return false;
    return true;
  } catch (e) { return false; }
}

/* ---------- bringing a backup into a closet ---------- */
function compare(here, file) {
  const mine = new Set(here.items.map(i => i.id)), theirs = new Set(file.items.map(i => i.id));
  const missing = file.items.filter(i => !mine.has(i.id));
  return { missing, both: file.items.length - missing.length, onlyHere: here.items.filter(i => !theirs.has(i.id)).length };
}

/* adds pieces to the closet that is here. Nothing already in it changes. */
function addTo(here, file, items) {
  const days = new Set((here.log || []).map(l => l.day));
  const log = [...(file.log || []).filter(l => !days.has(l.day)), ...(here.log || [])].sort((a, b) => a.day < b.day ? -1 : 1);
  const taste = here.taste && here.taste.n ? here.taste : file.taste || here.taste;
  return { ...here, items: [...here.items, ...items], log, taste };
}

const Vault = { PICS, photosOf, crc32, pack, open, check, compare, addTo };
if (typeof module !== 'undefined' && module.exports) module.exports = Vault;
root.Vault = Vault;
})(typeof self !== 'undefined' ? self : globalThis);
