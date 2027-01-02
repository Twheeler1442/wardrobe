"""Times the realistic preview and measures what it costs, in a real browser with the real models.

    python3 tools/preview-benchmark.py            12 previews of a painted person
    python3 tools/preview-benchmark.py 30 me.jpg  30 previews of a photo of your own. It is not copied or sent anywhere.

Prints what has to be downloaded, the median and 95th percentile time, the failures, and the most memory the page used.
A desktop is several times faster than a phone. The app keeps the same counts on each phone by itself and switches the
preview off where it fails (js/preview.js); this is for comparing one version with the next.
"""
import base64, mimetypes, os, sys, threading, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'test'))
from harness import *
COUNT = int(sys.argv[1]) if len(sys.argv) > 1 else 12
PHOTO = sys.argv[2] if len(sys.argv) > 2 else None
NEEDS = ['ml/ort-wasm-simd-threaded.wasm', 'ml/ort.wasm.bundle.min.mjs', 'ml/pose.json', 'ml/parts.json', 'js/drape.js', 'js/tryon.js', 'js/tryon.worker.js']

def memory():
    """the biggest browser process, in MB. Linux only."""
    most = 0
    for pid in filter(str.isdigit, os.listdir('/proc')) if os.path.isdir('/proc') else []:
        try:
            if b'--type=renderer' not in open(f'/proc/{pid}/cmdline', 'rb').read(): continue
            most = max(most, next(int(l.split()[1]) for l in open(f'/proc/{pid}/status') if l.startswith('VmRSS')) // 1024)
        except (OSError, StopIteration): pass
    return most

RUN = """async ([url, count]) => { let c = document.createElement('canvas'), body;
  if (url) { const im = new Image(); im.src = url; await im.decode(); const k = Math.min(1, 1400 / Math.max(im.width, im.height)); c.width = im.width * k; c.height = im.height * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); body = await Body.find(c); const no = Body.problem(body, c.width, c.height); if (no) throw new Error(no); }
  else { const P = Person.person({ scale: 6.5 }); c.width = P.photo.width; c.height = P.photo.height; c.getContext('2d').putImageData(new ImageData(P.photo.data, c.width, c.height), 0, 0); body = { points: P.points }; }
  const own = k => DEMO_ITEMS.filter(i => Engine.TYPES[i.type].slot === k).map(i => ({ ...i, sample: true })), T = own('top'), O = own('outer'), B = own('bottom'), times = []; let failed = 0, refused = 0;
  for (let n = 0; n < count; n++) { const look = { top: T[n * 5 % T.length], outer: O[n * 3 % O.length], bottom: B[n * 2 % B.length] }, from = performance.now(); try { const r = await Preview.make(look, { closed: n % 3 === 2 }, { photo: c, body, stamp: 'b' + (n % 4 ? 0 : n) }); r.ok ? times.push(performance.now() - from) : refused++; } catch (e) { failed++; } }
  times.sort((a, b) => a - b); const at = q => Math.round(times[Math.min(times.length - 1, Math.ceil(times.length * q) - 1)] || 0); return { size: [c.width, c.height], median: at(.5), p95: at(.95), failed, refused }; }"""

with sync_playwright() as p:
    b = launch(p); d = phone(b).new_page(); d.goto(URL); ready(d); d.add_script_tag(url=URL + 'test/person.js'); idle = memory(); peak, over = [idle], threading.Event()
    threading.Thread(target=lambda: [peak.append(memory()) or time.sleep(.05) for _ in iter(over.is_set, True)], daemon=True).start()
    r = d.evaluate(RUN, [f'data:{mimetypes.guess_type(PHOTO)[0]};base64,' + base64.b64encode(open(PHOTO, 'rb').read()).decode() if PHOTO else None, COUNT]); over.set(); b.close()

print('Downloaded once, for the preview')
for f in NEEDS: print(f'  {os.path.getsize(os.path.join(ROOT, f)) / 1e6:6.1f} MB  {f}')
print(f'  {sum(os.path.getsize(os.path.join(ROOT, f)) for f in NEEDS) / 1e6:6.1f} MB  in all\n\n{COUNT} previews of a {r["size"][0]} by {r["size"][1]} photo')
print(f'  median           {r["median"] / 1000:.1f} s\n  95th percentile  {r["p95"] / 1000:.1f} s\n  failed           {r["failed"]}\n  turned down      {r["refused"]}\n  memory           {max(peak)} MB at the most, {idle} MB before')
