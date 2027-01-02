/* Runs the models off the main thread, so the page stays smooth: one finds the garment, one finds the
   creases in it, one finds your joints in a photo of you, and one tells your hair, skin and clothes apart. */
import * as ort from '../ml/ort.wasm.bundle.min.mjs';
const N = 320, MEAN = [.485, .456, .406], STD = [.229, .224, .225], at = f => new URL('../ml/' + f, import.meta.url);
ort.env.wasm.numThreads = 1; ort.env.logLevel = 'error';
const get = async (f, as) => { const r = await fetch(at(f)); if (!r.ok) throw new Error(f + ' ' + r.status); return r[as](); };
const load = async f => { const t = atob((await get(f, 'json')).onnx), b = new Uint8Array(t.length); for (let i = 0; i < b.length; i++) b[i] = t.charCodeAt(i); return b; };
const start = b => ort.InferenceSession.create(b, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
let lens, iron, pose, parts, runner;
const wasm = () => runner = runner || get('ort-wasm-simd-threaded.wasm', 'arrayBuffer').then(w => { ort.env.wasm.wasmBinary = w; });
const openLens = () => lens = lens || Promise.all([wasm(), load('u2netp.json')]).then(([, b]) => start(b));
const openIron = () => iron = iron || Promise.all([wasm(), load('iron.json')]).then(async ([, b]) => { await openLens(); return start(b); });

/* where is the garment? RGBA in, likelihood out */
async function find(rgba) {
  const s = await openLens(), n = N * N, x = new Float32Array(n * 3); let top = 1;
  for (let i = 0; i < n * 4; i++) if (i % 4 < 3 && rgba[i] > top) top = rgba[i];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (rgba[i * 4 + c] / top - MEAN[c]) / STD[c];
  const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) }), p = Float32Array.from(r[s.outputNames[0]].data); let peak = 0; for (const v of p) if (v > peak) peak = v;
  return { p, peak };
}
/* where are the creases? Log colours and a mask in, the shading to take off out */
async function press(x, w, h) { const s = await openIron(), r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 4, h, w]) }); return { p: Float32Array.from(r[s.outputNames[0]].data) }; }

/* where is the body? A 256 pixel square in, 33 points and an outline out. Only downloaded when it is asked for. */
const openPose = () => pose = pose || Promise.all([wasm(), load('pose.json')]).then(([, b]) => start(b)).catch(e => { pose = null; throw e; });
async function body(rgba) {
  const s = await openPose(), n = rgba.length / 4, side = Math.sqrt(n), x = new Float32Array(n * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4) for (let c = 0; c < 3; c++) x[j++] = rgba[i + c] / 255;
  const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, side, side, 3]) });
  return { p: Float32Array.from(r[s.outputNames[0]].data), outline: Float32Array.from(r[s.outputNames[2]].data), present: r[s.outputNames[1]].data[0] };
}

/* what is each pixel of a person? A 256 pixel square in; how likely background, hair, body, face, clothes and
   anything else are, out, as bytes. Only downloaded for the realistic preview. */
const openParts = () => parts = parts || Promise.all([wasm(), load('parts.json')]).then(([, b]) => start(b)).catch(e => { parts = null; throw e; });
async function sort(rgba) {
  const s = await openParts(), n = rgba.length / 4, side = Math.sqrt(n), x = new Float32Array(n * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4) for (let c = 0; c < 3; c++) x[j++] = rgba[i + c] / 255;
  const r = (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, side, side, 3]) }))[s.outputNames[0]].data, kinds = new Uint8ClampedArray(n * 6);
  for (let i = 0; i < n; i++) { let all = 0; for (let c = 0; c < 6; c++) all += Math.exp(r[i * 6 + c]); for (let c = 0; c < 6; c++) kinds[i * 6 + c] = 255 * Math.exp(r[i * 6 + c]) / all; }
  return { kinds };
}

/* one job at a time: the runner cannot do two at once */
let line = Promise.resolve();
onmessage = e => { const { id, rgba, iron: x, w, h, pose: person, parts: whole } = e.data; line = line.then(async () => { try { const r = whole ? await sort(whole) : person ? await body(person) : x ? await press(x, w, h) : rgba ? await find(rgba) : (await openLens(), openIron().catch(() => { }), {}); postMessage({ id, ok: true, ...r }, r.p ? [r.p.buffer] : []); } catch (err) { postMessage({ id, error: String(err && err.message || err) }); } }); };
