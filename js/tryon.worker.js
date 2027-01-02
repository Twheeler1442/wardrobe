/* Makes one realistic preview and answers once. Each preview gets its own worker, so Cancel can simply end it. */
'use strict';
if (!self.TryOn) importScripts('drape.js', 'tryon.js');
onmessage = e => {
  const { id, job } = e.data, from = performance.now();
  try {
    const r = self.TryOn.render(job, (share, what) => postMessage({ id, share, what }));
    postMessage({ id, done: true, width: r.width, height: r.height, data: r.data, wrong: r.wrong, notes: r.notes, facts: r.facts, ms: performance.now() - from }, [r.data.buffer]);
  } catch (err) { postMessage({ id, error: String(err && err.message || err) }); }
};
