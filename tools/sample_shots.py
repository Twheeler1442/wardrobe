"""Makes the sample closet's pictures by running this app's own studio in Chrome.

    npm start                                  # in another terminal
    pip install playwright pillow
    python3 tools/sample_shots.py path/to/clothing-dataset [http://localhost:8080] [id,id]

Reads the original photos named in img/SOURCES.json and writes, for each piece,
img/<id>.webp (the studio shot) and img/before/<id>.webp (the photo, lined up with it).
Falls back to the small copy in img/shots when an original is not in the folder."""
import base64, glob, io, json, os, sys
from PIL import Image
from playwright.sync_api import sync_playwright

here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
photos, url = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else 'http://localhost:8080'
pieces = json.load(open(f'{here}/img/SOURCES.json'))['pieces']
only = sys.argv[3].split(',') if len(sys.argv) > 3 else list(pieces)
os.makedirs(f'{here}/img/before', exist_ok=True)

RUN = """async ([u, id]) => {
  const im = new Image(); im.src = u; await im.decode();
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0);
  const i = DEMO_ITEMS.find(i => i.id === id), k = await Studio.render(c, null, { guess: true, type: i && i.type }), png = c => c && c.toDataURL('image/png');
  return { ok: k.ok, flags: k.check.flags, studio: !!k.studio, shot: png(k.canvas), before: png(k.before) };
}"""

def picture(data, mode):
    return Image.open(io.BytesIO(base64.b64decode(data.split(',')[1]))).convert(mode)

with sync_playwright() as p:
    chrome = os.environ.get('CHROME') or ('/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None)
    b = p.chromium.launch(executable_path=chrome, args=['--no-sandbox']); page = b.new_page(); page.goto(url); page.wait_for_timeout(600)
    for id in only:
        f = (glob.glob(f'{photos}/**/{pieces[id]}.jpg', recursive=True) or [f'{here}/img/shots/{id}.webp'])[0]
        r = page.evaluate(RUN, ['data:image/jpeg;base64,' + base64.b64encode(open(f, 'rb').read()).decode(), id])
        if not (r['ok'] and r['studio'] and r['before']): print(id, 'SKIPPED', r['ok'], r['studio'], r['flags']); continue
        shot, before = picture(r['shot'], 'RGBA'), picture(r['before'], 'RGB'); shot.thumbnail((620, 620), Image.LANCZOS); before.thumbnail((620, 620), Image.LANCZOS)
        shot.save(f'{here}/img/{id}.webp', quality=82, method=6); before.save(f'{here}/img/before/{id}.webp', quality=70, method=6)
        print(id, shot.size, before.size, 'small copy' if 'shots' in f else '', r['flags'], flush=True)
    b.close()
