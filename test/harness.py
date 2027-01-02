"""What the browser tests share: a local server, a phone-sized browser, and a list of checks.

    python3 test/browser.py                 Chrome
    BROWSER=webkit python3 test/browser.py  the engine inside Safari (playwright install webkit)
"""
import functools, http.server, json, os, sys, tempfile, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
ENGINE = os.environ.get('BROWSER', 'chromium')
SHOT = lambda n: f'{ROOT}/img/shots/{n}.webp'
IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1'
# Safari cannot save WebP. It says nothing and hands back a PNG.
NO_WEBP = """(() => { const real = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.toBlob = function (cb, type, q) { return real.call(this, cb, type === 'image/webp' ? 'image/png' : type, q); }; })()"""

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def handle(self):
        try: super().handle()
        except (BrokenPipeError, ConnectionResetError): pass

server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=server.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{server.server_port}/'
errors, done = [], []

def check(name, ok, more=''):
    done.append((name, bool(ok)))
    print(('ok    ' if ok else 'FAIL  ') + name + (f'  {more}' if more != '' and not ok else ''), flush=True)

class Kept:
    """Safari's engine treats an ordinary test window as a private one, and a private window cannot keep files.
    So each phone gets its own folder on disk, like a real one."""
    def __init__(self, p): self.p, self.open, self.private = p, [], p.webkit.launch()
    def new_context(self, **k):
        c = self.p.webkit.launch_persistent_context(tempfile.mkdtemp(), **k); self.open.append(c); return c
    def close(self):
        for c in self.open:
            try: c.close()
            except Exception: pass
        self.private.close()

def launch(p):
    if ENGINE == 'webkit': return Kept(p)
    chrome = next((c for c in [os.environ.get('CHROME'), '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'] if c and os.path.exists(c)), None)
    return p.chromium.launch(executable_path=chrome, args=['--no-sandbox'])

def phone(b, private=False, **k):
    c = (getattr(b, 'private', b) if private else b).new_context(**{'viewport': {'width': 390, 'height': 844}, 'has_touch': True, 'is_mobile': True, **k})
    c.on('weberror', lambda e: errors.append(str(e.error)[:300]))
    return c

def finish():
    bad = [e for e in errors if not any(k in e for k in ('net::', 'Load failed', 'Importing a module script failed'))]
    check('no errors in the page', not bad, bad)
    wrong = [n for n, ok in done if not ok]
    print(f'\n{len(done) - len(wrong)} of {len(done)} passed')
    sys.exit(1 if wrong else 0)

# the saved closet, straight from storage
CLOSET = """() => new Promise(ok => { const r = indexedDB.open('loadout', 1); r.onsuccess = () => {
  const q = r.result.transaction('kv').objectStore('kv').get('mine');
  q.onsuccess = () => { r.result.close(); ok(q.result || null); }; }; })"""
def closet(d): return d.evaluate(CLOSET) or {}
def items(d): return closet(d).get('items', [])
def ready(d): d.wait_for_function("() => document.querySelector('#files, .cell, #looks, .homefirst')", timeout=20000)
def settle(d): d.wait_for_timeout(700)
def close(d): d.evaluate("document.querySelector('#sheet').close()"); d.wait_for_timeout(300)
def closets(d): d.evaluate("document.querySelector('[data-do=closets]').click()"); d.wait_for_timeout(300)
def upload(d, *names):
    if not d.locator('#files').count():
        d.locator('[data-do=add]').first.click(); d.wait_for_selector('#files', state='attached')
    d.set_input_files('#files', [SHOT(n) for n in names]); d.wait_for_selector('.rev', timeout=180000)
    d.wait_for_function("n => document.querySelectorAll('.rev').length >= n && !document.querySelector('#sheet .busy')", arg=len(names), timeout=180000)
    settle(d)
def by_hand(d, *names):
    """adds pieces with no photo, which takes no time"""
    for name in names:
        d.evaluate("""n => { const S = Loadout.S; S.items.push({ id: 'h' + n.replace(/\\W/g, ''), name: n, type: 'tee', color: '#446688', pattern: 'solid', status: 'clean', wears: 0, since: 0 }); }""", name)
    d.evaluate("async () => { Store.save('mine', () => Loadout.S); await Store.flush('mine', Loadout.S); }")
# every picture of every piece loads and has a size
ALL_LOAD = """async () => { for (const i of Loadout.S.items) for (const id of Store.photosOf(i)) { const im = new Image(); im.src = await Store.photo(id); await im.decode(); if (!im.width) return false; } return true; }"""
