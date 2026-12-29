/* Runs the cut-out model off the main thread, so the page stays smooth.
   In: an RGBA picture. Out: how likely each spot is to be the garment, on a 320 x 320 grid. */
import * as ort from '../ml/ort.wasm.bundle.min.mjs';
const N = 320, MEAN = [.485, .456, .406], STD = [.229, .224, .225], at = f => new URL('../ml/' + f, import.meta.url);
ort.env.wasm.numThreads = 1; ort.env.logLevel = 'error';
const get = async (f, as) => { const r = await fetch(at(f)); if (!r.ok) throw new Error(f + ' ' + r.status); return r[as](); };
let ready; const open = () => ready = ready || (async () => { const [w, m] = await Promise.all([get('ort-wasm-simd-threaded.wasm', 'arrayBuffer'), get('u2netp.json', 'json')]), t = atob(m.onnx), b = new Uint8Array(t.length); for (let i = 0; i < b.length; i++) b[i] = t.charCodeAt(i); ort.env.wasm.wasmBinary = w; return ort.InferenceSession.create(b, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }); })();
onmessage = async e => {
  const { id, rgba } = e.data; try { const s = await open(); if (!rgba) return postMessage({ id, ok: true }); const n = N * N, x = new Float32Array(n * 3); let top = 1; for (let i = 0; i < n * 4; i++) if (i % 4 < 3 && rgba[i] > top) top = rgba[i];
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (rgba[i * 4 + c] / top - MEAN[c]) / STD[c]; const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, N, N]) }), p = Float32Array.from(r[s.outputNames[0]].data); let lo = 1, hi = 0; for (const v of p) { if (v < lo) lo = v; if (v > hi) hi = v; }
    postMessage({ id, p, peak: hi }, [p.buffer]); } catch (err) { postMessage({ id, error: String(err && err.message || err) }); }
};
