"""Runs the real app in Chrome at phone size: uploads photos, irons them, and checks that nothing is ever lost.

    pip install playwright        # uses the Chrome you already have; otherwise: playwright install chromium
    python3 test/browser.py
"""
import http.server, json, os, sys, tempfile, threading, functools
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
SHOT = lambda n: f'{ROOT}/img/shots/{n}.webp'
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT)); threading.Thread(target=server.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{server.server_port}/'
errors, done = [], []

def check(name, ok, more=''):
    done.append((name, ok)); print(('ok    ' if ok else 'FAIL  ') + name + (f'  {more}' if more != '' and not ok else ''), flush=True)

CLOSET = "() => new Promise(ok => { const r = indexedDB.open('loadout', 1); r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').get('mine'); q.onsuccess = () => { r.result.close(); ok(q.result || null); }; }; })"
items = lambda d: (d.evaluate(CLOSET) or {}).get('items', [])
# how much small-scale light and dark is left in the cloth: lower is smoother
CREASE = """async id => { const im = new Image(); im.src = await Store.photo(id); await im.decode(); const c = document.createElement('canvas'), k = 300 / Math.max(im.width, im.height); c.width = im.width * k; c.height = im.height * k; const g = c.getContext('2d'); g.drawImage(im, 0, 0, c.width, c.height); const { data: d, width: w, height: h } = g.getImageData(0, 0, c.width, c.height); let s = 0, n = 0; const y = i => .3 * d[i * 4] + .59 * d[i * 4 + 1] + .11 * d[i * 4 + 2]; for (let v = 8; v < h - 8; v++) for (let u = 8; u < w - 8; u++) { const i = v * w + u; if ([i, i - 8, i + 8, i - 8 * w, i + 8 * w].some(j => d[j * 4 + 3] < 250)) continue; s += Math.abs(4 * y(i) - y(i - 8) - y(i + 8) - y(i - 8 * w) - y(i + 8 * w)) / (y(i) + 10); n++; } return s / n; }"""

def phone(b, **k):
    c = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, **k)
    c.on('weberror', lambda e: errors.append(str(e.error)[:300]))
    return c
def ready(d): d.wait_for_function("() => document.querySelector('#files, .cell, #looks')", timeout=20000)
def settle(d): d.wait_for_timeout(700)
def upload(d, *names):
    if not d.locator('#files').count(): d.locator('[data-do=add]').first.click(); d.wait_for_selector('#files', state='attached')
    d.set_input_files('#files', [SHOT(n) for n in names]); d.wait_for_selector('.rev', timeout=180000)
    d.wait_for_function("n => document.querySelectorAll('.rev').length >= n && !document.querySelector('#sheet .busy')", arg=len(names), timeout=180000); settle(d)
close = lambda d: (d.evaluate("document.querySelector('#sheet').close()"), d.wait_for_timeout(300))

with sync_playwright() as p:
    chrome = next((c for c in [os.environ.get('CHROME'), '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'] if c and os.path.exists(c)), None)
    b = p.chromium.launch(executable_path=chrome, args=['--no-sandbox'])
    c = phone(b); d = c.new_page(); d.goto(URL); ready(d)

    check('opens on your own closet, empty, with upload first', d.evaluate("document.querySelector('#files') && !document.querySelector('.cell') && /all in one place/.test(document.body.innerText)"))
    check('nothing is wider than the phone', d.evaluate("document.documentElement.scrollWidth <= innerWidth"))

    upload(d, 'ch-khaki', 'tee-white'); L = items(d)
    check('two photos become two saved pieces', len(L) == 2, L)
    check('each keeps the original, the lined-up photo and an un-ironed copy', all(i.get('orig') and i.get('photo') and i.get('before') and i.get('rough') for i in L), L)
    check('the review shows a before and after to slide', d.locator('.rev .cmp').count() == 2)
    gain = [1 - d.evaluate(CREASE, i['photo']) / d.evaluate(CREASE, i['rough']) for i in L]
    check('ironing takes creases out of both', min(gain) > .2, gain); print('      creases reduced by', [f'{g:.0%}' for g in gain])
    close(d)
    check('new pieces are not faded in the closet', d.locator('.cell').count() == 2 and d.evaluate("[...document.querySelectorAll('.cell .pic')].every(p => +getComputedStyle(p).opacity === 1)"))

    d.locator('.cell').first.click(); d.wait_for_selector('#sheet .cmp img'); settle(d); box = d.locator('#sheet .cmp').bounding_box()
    d.mouse.move(box['x'] + box['width'] * .5, box['y'] + 80); d.mouse.down(); d.mouse.move(box['x'] + box['width'] * .2, box['y'] + 80, steps=4); d.mouse.up()
    check('dragging the slider moves it', d.evaluate("Math.abs(parseFloat(document.querySelector('#sheet .cmp').style.getPropertyValue('--x')) - 20) < 3"))
    name = d.locator('#sheet h2').first.inner_text(); one = lambda: next(i for i in items(d) if i['name'] == name); was = one()
    d.locator('[data-do=iron][data-v="0"]').click(); d.wait_for_timeout(1200); a = one()
    check('"As it was" shows the creases again', a['photo'] == was['rough'] and a['iron'] == 0, a)
    d.locator('[data-do=iron][data-v="0.5"]').click(); d.wait_for_timeout(1500); h = one(); k = [d.evaluate(CREASE, x) for x in (was['rough'], h['photo'], was['photo'])]
    check('"Lightly ironed" lands in between', k[0] > k[1] > k[2], k)
    d.locator('[data-do=iron][data-v="1"]').click(); d.wait_for_timeout(1500)
    check('"Ironed" brings the smooth one back', one()['photo'] == was['photo'], one())
    check('the field for country of make is left alone', 'made' not in one()); close(d)

    d.reload(); ready(d); d.wait_for_selector('.cell')
    check('still there after closing and reopening', d.locator('.cell').count() == 2)

    # a closet from before the iron existed
    d.evaluate("() => new Promise(ok => { const r = indexedDB.open('loadout', 1); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'), s = t.objectStore('kv'), q = s.get('mine'); q.onsuccess = () => { const S = q.result; S.items = S.items.map(i => { const { rough, flat, before, studio, iron, ...o } = i; return { ...o, photo: i.rough, note: 'kept' }; }); S.rev++; s.put(S, 'mine'); }; t.oncomplete = () => { r.result.close(); ok(); }; }; })")
    d.reload(); ready(d); d.wait_for_selector('[data-do=ironall]'); d.locator('[data-do=ironall]').click()
    d.wait_for_function("() => !document.querySelector('[data-do=ironall]') && !/Ironing \\d/.test(document.querySelector('#view').innerText)", timeout=180000); settle(d); L = items(d)
    check('older pieces can be ironed all at once, keeping their details', len(L) == 2 and all(i.get('rough') and i.get('before') and i.get('note') == 'kept' for i in L), L)

    # two tabs open on the same closet
    e = c.new_page(); e.goto(URL); ready(e); e.wait_for_selector('.cell')
    d.locator('.cell').first.click(); d.wait_for_timeout(500); d.locator('#sheet [data-do=edititem], #sheet [data-do=edit]').first.click(); d.wait_for_timeout(300); d.locator('#sheet [data-edit=name]').fill('Renamed in tab one'); d.locator('#sheet [data-edit=name]').blur(); settle(d)
    upload(e, 'fl-red'); close(e); settle(e); L = items(e)
    check('two open tabs keep both sets of changes', len(L) == 3 and any(i['name'] == 'Renamed in tab one' for i in L), [i['name'] for i in L]); e.close(); close(d)

    # backup, wipe, restore
    d.reload(); ready(d); d.wait_for_selector('.cell'); tmp = tempfile.mkdtemp(); text = d.evaluate("async () => (await Store.backup(JSON.parse(JSON.stringify(%s)))).text()" % '(await new Promise(ok => { const r = indexedDB.open("loadout", 1); r.onsuccess = () => { const q = r.result.transaction("kv").objectStore("kv").get("mine"); q.onsuccess = () => ok(q.result); }; }))')
    f = f'{tmp}/b.json'; open(f, 'w').write(text); c2 = phone(b); n = c2.new_page(); n.goto(URL); ready(n); n.evaluate("document.querySelector('[data-do=closets]').click()"); n.wait_for_selector('#restore', state='attached'); n.set_input_files('#restore', f); n.wait_for_selector('.cell', timeout=30000); settle(n); L = items(n)
    check('a backup restores on another phone, photos and all', len(L) == 3 and n.evaluate("async ids => { for (const id of ids) { const im = new Image(); im.src = await Store.photo(id); await im.decode(); if (!im.width) return false; } return true; }", [i[k] for i in L for k in ('orig', 'photo', 'rough', 'before')]), len(L)); c2.close()

    # the sample closet is separate
    d.evaluate("document.querySelector('[data-do=closets]').click()"); d.wait_for_timeout(400); d.locator('#sheet [data-do=sample]').first.click(); d.wait_for_timeout(1200)
    d.evaluate("location.hash = 'closet'"); d.wait_for_timeout(700); check('the sample closet opens and says what it is', d.locator('.cell').count() > 30 and 'These are sample clothes' in d.inner_text('#view'))
    d.locator('#view [data-do=start]').first.click(); d.wait_for_timeout(900); check('and yours is untouched', d.locator('.cell').count() == 3 and len(items(d)) == 3)
    for tab in ('today', 'laundry', 'taste', 'pack', 'gaps'):
        d.evaluate("t => location.hash = t", tab); d.wait_for_timeout(700)
        check(f'{tab} opens with only three pieces, nothing sticking out', len(d.inner_text('#view')) > 20 and d.evaluate("document.documentElement.scrollWidth <= innerWidth"))

    # no model (offline on the first visit, or an old phone)
    c3 = phone(b); c3.route('**/ml/**', lambda r: r.abort()); n = c3.new_page(); n.goto(URL); ready(n); upload(n, 'tee-white'); L = items(n)
    check('without the models a photo is still cut out and saved', len(L) == 1 and bool(L[0].get('photo')), L); c3.close()
    c4 = phone(b); c4.route('**/ml/iron.json', lambda r: r.abort()); n = c4.new_page(); n.goto(URL); ready(n); upload(n, 'tee-white'); L = items(n)
    check('without the iron the studio shot still works', len(L) == 1 and bool(L[0].get('photo')) and not L[0].get('rough'), L); c4.close()
    b.close()

errors = [e for e in errors if 'net::' not in e]
check('no errors in the page', not errors, errors)
bad = [n for n, ok in done if not ok]; print(f'\n{len(done) - len(bad)} of {len(done)} passed'); sys.exit(1 if bad else 0)
