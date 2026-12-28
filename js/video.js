/* Turns a video of a closet into a handful of sharp frames, one per view.
   Everything happens on the device. Only the chosen frames ever go to Claude. */
(function (root) {
'use strict';
const wait = (el, ev, ms) => new Promise((ok, no) => { const t = setTimeout(() => done(no, new Error('timeout')), ms), done = (f, v) => { clearTimeout(t); el.removeEventListener(ev, yes); el.removeEventListener('error', bad); f(v); }, yes = () => done(ok), bad = () => done(no, new Error('video')); el.addEventListener(ev, yes); el.addEventListener('error', bad); });
async function open(file) {
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(file); v.load(); if (v.readyState < 1) await wait(v, 'loadedmetadata', 20000);
  if (!Number.isFinite(v.duration)) { v.currentTime = 1e7; await wait(v, 'seeked', 9000).catch(() => { }); }      // clips recorded in a browser have no length until the end is read
  if (!v.videoWidth || !Number.isFinite(v.duration)) throw new Error('video'); try { await v.play(); v.pause(); } catch (e) { } return v;                   // iPhones need one play before they hand over frames
}
async function seek(v, t) { if (Math.abs(v.currentTime - t) < .004 && v.readyState > 1) return; const p = wait(v, 'seeked', 6000); v.currentTime = t; await p; if (v.requestVideoFrameCallback) await Promise.race([new Promise(r => v.requestVideoFrameCallback(r)), new Promise(r => setTimeout(r, 60))]); }
function look(v, c, g) { g.drawImage(v, 0, 0, c.width, c.height); const d = g.getImageData(0, 0, c.width, c.height).data, w = c.width, h = c.height, y = new Float32Array(w * h), sig = new Float32Array(6 * 8 * 3), cnt = new Float32Array(48); let m = 0;
  for (let i = 0; i < y.length; i++) { y[i] = .3 * d[i * 4] + .59 * d[i * 4 + 1] + .11 * d[i * 4 + 2]; m += y[i]; const k = (((i / w) | 0) * 8 / h | 0) * 6 + ((i % w) * 6 / w | 0); cnt[k]++; for (let q = 0; q < 3; q++) sig[k * 3 + q] += d[i * 4 + q]; } for (let k = 0; k < 48; k++) for (let q = 0; q < 3; q++) sig[k * 3 + q] /= cnt[k] * 255;
  let e = 0; for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const p = j * w + i; e += Math.abs(4 * y[p] - y[p - 1] - y[p + 1] - y[p - w] - y[p + w]); } return { sig, sharp: e / y.length / Math.sqrt(Math.max(12, m / y.length)), light: m / y.length }; }
const far = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s / a.length); };

/* -> {frames: [{t, blob, url, w, h}], seconds, dark, fast} */
async function scan(file, opt = {}) {
  const v = await open(file), len = Math.min(v.duration, opt.limit || 150), step = Math.max(.3, len / 200), k = Math.min(1, 160 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas'); c.width = v.videoWidth * k; c.height = v.videoHeight * k; const g = c.getContext('2d', { willReadFrequently: true }), L = [];
  for (let t = Math.min(.1, len / 2); t < len; t += step) { if (opt.stop && opt.stop()) return null; try { await seek(v, t); } catch (e) { continue; } L.push({ t, ...look(v, c, g) }); if (opt.onProgress) opt.onProgress(t / len * .7, null); } if (!L.length) throw new Error('video');
  // a new view starts when the picture has drifted far enough; keep the sharpest, steadiest moment of each
  L.forEach((a, i) => { const n = L[i + 1] || L[i - 1] || a; a.move = far(a.sig, n.sig); a.score = a.sharp / (1 + a.move * 9); }); let th = opt.drift || .085, views; const max = opt.max || 28;
  do { views = []; let cur = null; for (const a of L) { if (!cur || far(a.sig, cur.first.sig) > th || a.t - cur.first.t > 6) { cur = { first: a, best: a }; views.push(cur); } else if (a.score > cur.best.score) cur.best = a; } th *= 1.18; } while (views.length > max);
  let pick = views.map(x => x.best);
  // if the person stopped on pieces, drop the in-between moments; if they panned steadily, keep everything
  const mv = L.map(a => a.move).sort((a, b) => a - b), still = Math.max(.012, mv[mv.length >> 2] * 3), calm = pick.filter(a => a.move <= still); if (calm.length >= Math.max(2, pick.length * .35)) pick = calm; pick = pick.filter((a, i, all) => !all.slice(0, i).some(b => far(a.sig, b.sig) < .045)); const mid = pick.map(a => a.sharp).sort((a, b) => a - b)[pick.length >> 1]; if (pick.length > 3) pick = pick.filter(a => a.sharp > mid * .38);
  const z = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight)), f = document.createElement('canvas'), frames = []; f.width = Math.round(v.videoWidth * z); f.height = Math.round(v.videoHeight * z); const G = f.getContext('2d');
  for (const [i, a] of pick.entries()) { if (opt.stop && opt.stop()) return null; try { await seek(v, a.t); } catch (e) { continue; } G.drawImage(v, 0, 0, f.width, f.height); const blob = await new Promise(r => f.toBlob(r, 'image/jpeg', .86)); if (!blob) continue; const x = { t: a.t, blob, url: URL.createObjectURL(blob), w: f.width, h: f.height, sharp: a.sharp }; frames.push(x); if (opt.onProgress) opt.onProgress(.7 + .3 * (i + 1) / pick.length, x); }
  URL.revokeObjectURL(v.src); v.removeAttribute('src'); v.load(); const light = L.reduce((s, a) => s + a.light, 0) / L.length, move = L.map(a => a.move).sort((a, b) => a - b)[L.length >> 1]; return { frames, seconds: v.duration || len, cut: v.duration > len, dark: light < 50, fast: move / step > .16 };
}
root.Video = { scan };
})(self);
