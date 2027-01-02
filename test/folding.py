"""Folding, packing and the hands-free photo, in a real browser at phone size.

    python3 test/folding.py
"""
from harness import *

def go(d, tab): d.evaluate("t => location.hash = t", tab); d.wait_for_timeout(600)
def sample(d): d.evaluate("document.querySelector('[data-do=closets]').click()"); d.wait_for_timeout(400); d.locator('#sheet [data-do=sample]').first.click(); d.wait_for_timeout(900)
# how much of the picture has cloth on it, and a number that changes when the picture does
INK = "() => { const c = document.querySelector('#foldpic'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0, h = 7; for (let i = 3; i < d.length; i += 4) { if (d[i] > 200) n++; if (i % 212 === 3) h = (h * 31 + d[i - 1] + d[i]) | 0; } return [n / (d.length / 4), h]; }"
def fold(d, name, way=None):
    d.locator('.cell', has_text=name).first.click(); d.wait_for_timeout(400); d.locator('#sheet [data-do=fold]').click()
    if way: d.locator(f'[data-do=foldway][data-v={way}]').click()
    d.wait_for_selector('#foldsteps button', timeout=20000); d.wait_for_timeout(300)
last = "() => document.querySelectorAll('#foldsteps li').length"
current = lambda d: d.evaluate("() => [...document.querySelectorAll('#foldsteps li')].findIndex(l => l.getAttribute('aria-current') === 'step') + 1")

# folds every sample piece and every stand-in picture to the end, and measures the result against the start
ALL = """async () => { const bad = [], one = async (i, k) => { const C = await FoldShow.cloth(i); if (Fold.keepsShape(i.type)) return; if (!C.G) return bad.push([k, 'not measured']);
    const a = Fold.edges(Fold.lay(C.G).layers); for (const [w] of Fold.ways(i.type)) { const g = Fold.guide(i, w, C.G), e = Fold.edges(g.end.layers), t = Engine.TYPES[i.type];
      if (g.size.long * g.size.wide > a.w * a.h * .56) bad.push([k, w, 'not smaller']); if (e.w > 36) bad.push([k, w, 'wide ' + Math.round(e.w)]); if (['top', 'mid'].includes(t.slot) && (C.G.half < 19 || C.G.half > 33)) bad.push([k, 'half ' + C.G.half]); } const b = await FoldShow.bundle(i); if (!b || b.width < 20) bad.push([k, 'no bundle']); };
  for (const i of DEMO_ITEMS) await one({ ...i, sample: true }, i.id); for (const k of Object.keys(Engine.TYPES)) await one({ id: 'b' + k, type: k, color: '#446688', pattern: 'solid' }, 'stand-in ' + k); return bad; }"""
# a camera that films a drawing of a person
FILM = """() => { const c = document.createElement('canvas'); c.width = 540; c.height = 960; const g = c.getContext('2d'); let n = 0; window.tracks = [];
  setInterval(() => { g.fillStyle = '#9ab'; g.fillRect(0, 0, 540, 960); g.fillStyle = '#c0342b'; g.beginPath(); g.ellipse(270, 91, 50, 77, 0, 0, 7); g.fill(); g.fillRect(180, 182, 180, 730); g.fillStyle = ++n % 2 ? '#000' : '#fff'; g.fillRect(0, 0, 4, 4); }, 60);
  const get = async () => { if (window.refuse) throw new DOMException('no', 'NotAllowedError'); const s = c.captureStream(15); window.tracks.push(...s.getTracks()); return s; };
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: get } }); }"""
STAND_IN = """() => { const at = { 0: [.5, .11], 7: [.54, .11], 8: [.46, .11], 11: [.6, .21], 12: [.4, .21], 13: [.64, .36], 14: [.36, .36], 15: [.67, .5], 16: [.33, .5], 17: [.68, .55], 18: [.32, .55], 19: [.68, .55], 20: [.32, .55], 23: [.55, .5], 24: [.45, .5], 25: [.55, .7], 26: [.45, .7], 27: [.55, .89], 28: [.45, .89] };
  const was = Studio.ask; Studio.ask = async (m, ...r) => { if (!m.pose) return was(m, ...r); if (window.broken) throw new Error('no model'); const p = new Float32Array(195), o = new Float32Array(65536);
    for (let i = 0; i < 33; i++) { const [x, y] = at[i] || [.5, .5]; p.set([x * 256, y * 256, 0, window.hidden ? -5 : 5, 5], i * 5); }
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) o[y * 256 + x] = Math.hypot((x - 128) / 26, (y - 24) / 30) < 1 || Math.abs(x - 128) < 30 && y > 40 ? 6 : -6; return { p, outline: o, present: 1 }; }; }"""

with sync_playwright() as p:
    b = launch(p); c = phone(b); d = c.new_page(); d.goto(URL); ready(d)
    go(d, 'laundry'); check('with no clothes there is no folding button', d.locator('[data-do=foldpick]').count() == 0)
    sample(d); bad = d.evaluate(ALL); check('every kind of clothing folds down neatly, in every method', not bad, bad)

    # ---- folding ----
    go(d, 'closet'); fold(d, 'Chambray shirt'); n = d.evaluate(last)
    check('the steps are listed and it starts by itself', n >= 5 and d.wait_for_function("() => document.querySelector('#foldsteps [aria-current]')", timeout=8000))
    d.locator('[data-do=foldback]').click(); d.wait_for_timeout(300); at = current(d); d.wait_for_timeout(2500); check('a tap stops it playing', current(d) == at)
    d.locator('[data-do=foldgo]').first.click(); d.wait_for_timeout(1300); ink, was = d.evaluate(INK); d.locator('[data-do=foldnext]').click(); d.wait_for_timeout(1900)
    check('Next step folds it', current(d) == 2 and d.evaluate(INK)[1] != was)
    d.locator('[data-do=foldgo]').last.click(); d.wait_for_timeout(1200); small = d.evaluate(INK)[0]
    check('it ends up smaller, with the size in inches', small < ink and 'inches' in d.inner_text('#foldsize') and d.inner_text('[data-do=foldnext]') == 'Start over', [ink, small])
    check('the picture stays on screen at the last step', d.evaluate("() => { const a = document.querySelector('.foldstage').getBoundingClientRect(), s = document.querySelector('#sheet').getBoundingClientRect(), l = document.querySelector('#foldsteps [aria-current]').getBoundingClientRect(), k = document.querySelector('#sheet .stick').getBoundingClientRect(); return a.top >= s.top - 2 && a.height > 150 && l.top >= a.bottom - 2 && l.bottom <= k.top + 2; }"))
    d.locator('[data-do=foldway][data-v=bag]').click(); d.wait_for_selector('#foldsteps button'); check('the bag method says why', 'creases' in d.inner_text('#sheet')); close(d)
    fold(d, 'Slate training tee', 'ranger'); check('tees have a ranger roll', 'locks itself' in d.inner_text('#foldsteps')); close(d)
    fold_shoes = d.locator('.cell', has_text='Black dress shoes').first; fold_shoes.click(); d.wait_for_timeout(400); d.locator('#sheet [data-do=fold]').click(); d.wait_for_timeout(300)
    check('shoes get storage advice, not folds', d.locator('#foldpic').count() == 0 and d.locator('#foldsteps li').count() >= 2); close(d)
    go(d, 'laundry'); d.locator('[data-do=foldpick]').click(); d.wait_for_timeout(400); kinds = d.evaluate("new Set(Loadout.S.items.map(i => i.type)).size")
    check('Laundry lists one of each kind you own', d.locator('#sheet .alts button').count() == kinds)
    d.locator('#sheet .alts button').first.click(); d.wait_for_selector('#foldsteps button', timeout=20000); check('and opens its steps', True); close(d)

    # ---- packing ----
    go(d, 'pack'); d.wait_for_function("() => { const m = [...document.querySelectorAll('.bagmap')]; return m.length && m.every(c => c.dataset.ready); }", timeout=60000)
    names = d.evaluate("[...document.querySelectorAll('.layers [data-check]')].map(i => i.dataset.check).sort()"); want = d.evaluate("[...Loadout.packed.items, ...Loadout.packed.extras].sort()")
    check('the packing order has every piece once', names == want, [names, want])
    check('each layer has a picture with something in it', d.evaluate("[...document.querySelectorAll('.bagmap')].every(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, s = new Set(); for (let i = 0; i < d.length; i += 404) s.add(d[i] >> 4 << 8 | d[i + 1] >> 4 << 4 | d[i + 2] >> 4); return s.size > 12; })"))
    check('nothing is wider than the phone', d.evaluate("document.documentElement.scrollWidth <= innerWidth"))
    d.locator('.layers input').first.check(); check('ticking a piece counts it', d.inner_text('#packcount').startswith('1 of'), d.inner_text('#packcount'))
    d.reload(); ready(d) if d.locator('.cell').count() else d.wait_for_selector('.layers', timeout=20000); check('and it is still ticked after a reload', d.locator('.layers input').first.is_checked())
    for bag in ('backpack', 'checked'):
        d.locator(f'[data-do=bag][data-v={bag}]').click(); d.wait_for_timeout(500); check(f'the order is worked out again for a {bag}', d.evaluate("document.querySelectorAll('.layers [data-check]').length === Loadout.packed.items.length + Loadout.packed.extras.length"))
    d.locator('.layers [data-do=fold]').nth(1).click(); d.wait_for_selector('#foldsteps li'); check('a piece in the list shows how it goes in the bag', d.locator('[data-do=foldway][data-v=bag]').get_attribute('aria-pressed') == 'true'); close(d)
    look = d.evaluate("Object.values(Loadout.packed.plan[0].look.look).map(i => i.name)"); d.locator('[data-do=dayfit]').first.click(); d.wait_for_selector('#stage canvas.on', timeout=20000)
    check('a day of the trip can be seen on the figure', all(x in d.inner_text('#fitfacts') for x in look), [look, d.inner_text('#fitfacts')])

    # ---- a photo of you, with nobody holding the phone ----
    d.evaluate(FILM); d.evaluate(STAND_IN); d.evaluate("document.querySelector('[data-do=who][data-v=me]').click()"); d.wait_for_timeout(500)
    d.evaluate("window.refuse = true"); d.locator('[data-do=selfie]').click(); d.wait_for_timeout(500); check('with the camera blocked it says what to do', 'upload a photo' in d.inner_text('#camsay')); d.locator('[data-do=camclose]').click(); d.wait_for_timeout(300)
    d.evaluate("window.refuse = false; window.hidden = true"); d.locator('[data-do=selfie]').click(); d.wait_for_function("() => /head to shoes/.test((document.querySelector('#camsay') || {}).textContent)", timeout=15000); check('it says to step back until all of you is in', True)
    d.evaluate("window.hidden = false"); d.wait_for_function("() => document.querySelector('#camcount').textContent === '3'", timeout=15000); check('then counts down by itself', True)
    d.wait_for_selector('[data-do=mehow]', timeout=30000); d.wait_for_timeout(600); check('and you are the model', d.evaluate("async () => !!(await Store.me.load())") and not d.evaluate("document.querySelector('#cam').open"))
    check('the camera is switched off afterwards', d.evaluate("window.tracks.length > 0 && window.tracks.every(t => t.readyState === 'ended')"), d.evaluate("window.tracks.map(t => t.readyState)"))
    d.evaluate("window.broken = true"); d.locator('[data-do=selfie]').click(); d.wait_for_function("() => /use the timer/.test(document.querySelector('#camsay').textContent)", timeout=15000); d.locator('[data-do=camtimer]').click(); d.wait_for_timeout(400)
    check('without the body finder the timer still works', d.inner_text('#camcount') == '10'); d.locator('[data-do=camclose]').click(); d.wait_for_timeout(300)
    check('closing it early switches it off too', d.evaluate("window.tracks.length > 1 && window.tracks.every(t => t.readyState === 'ended')")); c.close()

    # ---- your own photos, and someone who prefers no motion ----
    c = phone(b, reduced_motion='reduce'); d = c.new_page(); d.goto(URL); ready(d); upload(d, 'tee-white', 'ch-khaki'); close(d)
    d.evaluate("() => { Loadout.S.items.forEach((i, n) => { i.type = n ? 'chinos' : 'tee'; i.status = 'clean'; }); Store.save('mine', () => Loadout.S); }"); settle(d); go(d, 'laundry'); go(d, 'closet')
    for n in (0, 1):
        d.locator('.cell').nth(n).click(); d.wait_for_timeout(400); d.locator('#sheet [data-do=fold]').click(); d.wait_for_selector('#foldsteps button', timeout=20000); d.wait_for_timeout(1600); still = current(d)
        d.locator('[data-do=foldgo]').last.click(); d.wait_for_timeout(500); check(f'your own {"pants fold" if n else "shirt folds"} too, and nothing moves by itself', still == 0 and d.evaluate(INK)[0] > .02, still); close(d)
    c.close(); b.close()

finish()
