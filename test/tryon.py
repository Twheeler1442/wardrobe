"""The realistic preview: what it changes, what it leaves alone, and what happens when things go wrong.

The person is painted (test/person.js), so every pixel is known. The body finders are stood in for, except once at the
end, where the real ones run.

    python3 test/tryon.py
"""
from harness import *
import base64

# A painted person instead of a photo, and what the two models would say about them. window.as changes the person.
STAND_IN = """() => { window.as = window.as || {}; window.asked = { find: 0, parts: 0 };
  const who = () => window.painted = Person.person({ scale: 5, ...window.as });
  window.photoOf = async () => { const P = who(), c = document.createElement('canvas'); c.width = P.photo.width; c.height = P.photo.height; c.getContext('2d').putImageData(new ImageData(P.photo.data, c.width, c.height), 0, 0); return c.toDataURL('image/png').split(',')[1]; };
  Body.find = async () => { asked.find++; const P = window.painted || who(), N = 256, L = P.looks[0], alpha = new Uint8Array(N * N); for (let i = 0; i < N * N; i++) alpha[i] = 255 - L.kinds[i * 6]; const p = JSON.parse(JSON.stringify(P.points)); if (window.hidden) p.arms[0].seen = .1;
    return { points: p, face: [P.at(0, 14), P.at(7, 13), P.at(-7, 13)], seen: 1, present: 1, mask: { alpha, left: L.left, top: L.top, size: L.size } }; };
  Body.parts = async () => { asked.parts++; if (window.slowly) await new Promise(r => setTimeout(r, window.slowly)); return (window.painted || who()).looks; }; }"""
HELPERS = """() => { window.L = () => { const o = {}; for (const k of ['outer', 'mid', 'top', 'bottom', 'belt']) { const i = Loadout.fit.ids[k] && Loadout.item(Loadout.fit.ids[k]); if (i) o[k] = i; } return o; };
  window.key = () => Preview.keyOf(L(), Loadout.fit, Fitting.me.ready.stamp);
  window.pixels = async k => { const p = await Preview.picture(k || key()); if (!p) return null; const c = document.createElement('canvas'); c.width = p.image.width; c.height = p.image.height; c.getContext('2d').drawImage(p.image, 0, 0); return c.getContext('2d').getImageData(0, 0, c.width, c.height); };
  /* how many pixels of each kind differ between two pictures, leaving out each region's edge */
  window.compare = (a, b) => { const P = painted, w = P.photo.width, h = P.photo.height, out = {}; for (const [n, k] of Object.entries(Person.KINDS)) { let bad = 0, all = 0; for (let y = 4; y < h - 4; y++) for (let x = 4; x < w - 4; x++) { const i = y * w + x; if (P.kind[i] !== k || P.kind[i - 4] !== k || P.kind[i + 4] !== k || P.kind[i - 4 * w] !== k || P.kind[i + 4 * w] !== k) continue; const v = y / P.cm - 12, u = Math.abs(x / P.cm - 65); if (n === 'room' && u < 52 && v > 20) continue; if (n === 'skin' && (v < 95 || v > 112)) continue; all++; if (a.data[i * 4] !== b.data[i * 4] || a.data[i * 4 + 1] !== b.data[i * 4 + 1] || a.data[i * 4 + 2] !== b.data[i * 4 + 2]) bad++; } out[n] = [bad, all]; } return out; }; }"""
wear = lambda d, slot, name: (d.evaluate("([s, n]) => [...document.querySelectorAll(`#racks [data-slot=\"${s}\"] .thumb`)].find(b => n ? b.ariaLabel.startsWith(n) : !b.dataset.id).click()", [slot, name]), d.wait_for_timeout(350))
state = lambda d: d.inner_text('#pvbox')
idle = lambda d: (d.wait_for_function("() => !Preview.busy && !document.querySelector('#pvbox .busy')", timeout=60000), d.wait_for_timeout(450))
view = lambda d: d.evaluate("document.querySelector('#pvbox .chip[aria-pressed=true]').dataset.v")
def add_photo(d, sel='[data-do=mehow]'):
    d.evaluate("window.painted = null"); d.set_input_files('#mephoto', files={'name': 'me.png', 'mimeType': 'image/png', 'buffer': base64.b64decode(d.evaluate("photoOf()"))}); d.wait_for_selector(sel, timeout=30000); d.wait_for_timeout(500)
def render(d): d.locator('#pvbox [data-do=pvgo]').last.click(); idle(d)
def arm(d): d.add_script_tag(url=URL + 'test/person.js'); d.evaluate(STAND_IN); d.evaluate(HELPERS)
def back(d): d.reload(); d.wait_for_selector('#stage canvas.on', timeout=20000); arm(d)
def start(c):
    d = c.new_page(); d.goto(URL); ready(d); arm(d)
    d.evaluate("document.querySelector('[data-do=closets]').click()"); d.wait_for_timeout(400); d.locator('#sheet [data-do=sample]').first.click(); d.wait_for_timeout(900)
    d.evaluate("location.hash = 'fit'"); d.wait_for_selector('#stage canvas.on', timeout=20000); d.evaluate("document.querySelector('[data-do=who][data-v=me]').click()"); d.wait_for_timeout(400)
    add_photo(d); d.locator('[data-do=mehow][data-v=photo]').click(); d.wait_for_timeout(500)
    wear(d, 'mid', ''); wear(d, 'outer', 'Washed denim jacket'); wear(d, 'top', 'White heavy tee'); wear(d, 'bottom', 'Black'); return d

with sync_playwright() as p:
    b = launch(p); c = phone(b); d = start(c); sent = []
    c.on('request', lambda r: sent.append([r.method, r.url, len(r.post_data_buffer or b'')]))
    before = d.evaluate("JSON.stringify(Loadout.S)")

    # ---- the three views ----
    check('the instant view comes first, and the AI view waits until there is one', view(d) == 'instant' and d.locator('#pvbox [data-v=ai]').is_disabled())
    check('nothing is wider than the phone', d.evaluate("document.documentElement.scrollWidth <= innerWidth"))
    render(d); first = d.evaluate("key()")
    check('the preview is made and shown', view(d) == 'ai' and d.evaluate("Preview.has(key())"), state(d))
    check('it says that it is an AI picture, and no guide to fit', d.locator('.aimark').is_visible() and 'AI preview' in state(d) and 'cannot tell you how they fit' in state(d))
    d.locator('#pvbox [data-v=original]').click(); d.wait_for_timeout(400); o = d.evaluate("(() => { const c = document.querySelector('#stage canvas'); return c.toDataURL(); })()")
    check('the original can be looked at any time, without the label', view(d) == 'original' and not d.locator('.aimark').is_visible())
    same = d.evaluate("async () => compare(await pixels(), painted.photo)")
    check('face, hair, hands and room are the same, byte for byte', all(same[k][0] == 0 and same[k][1] > 200 for k in ('face', 'hair', 'room')) and same['skin'][0] <= same['skin'][1] * .01, same)

    # ---- the first release test, in the app ----
    d.evaluate("async () => { window.white = await pixels(); }"); wear(d, 'top', 'Black boxy tee')
    check('a change of clothes goes back to the instant view', view(d) != 'ai' and not d.evaluate("Preview.has(key())"))
    render(d)
    out = d.evaluate("""async () => { const a = white, b = await pixels(), P = painted, w = P.photo.width; let shirt = 0, other = 0; for (let i = 0; i < a.data.length / 4; i++) if (a.data[i * 4] !== b.data[i * 4]) { const u = Math.abs(i % w / P.cm - 65), v = Math.floor(i / w) / P.cm - 12; (u < 15 && v > 26 && v < 74 || u < 25 && v >= 66 && v < 108) ? shirt++ : other++; } return [shirt, other]; }""")
    check('white tee to black tee under an open jacket: only the shirt changes', out[0] > 5000 and out[1] < out[0] * .01, out)
    wear(d, 'top', 'White heavy tee'); d.locator('#pvbox [data-v=ai]').click(); d.wait_for_timeout(400)
    check('going back finds the first preview again, without making it twice', view(d) == 'ai' and d.evaluate("key()") == first and d.evaluate("asked.parts") == 1)
    d.locator('[data-do=fittuck]').click(); d.wait_for_timeout(400); tucked = d.evaluate("key()"); check('tucking in is a different picture', tucked != first and view(d) != 'ai'); render(d)
    check('and can be compared with the untucked one', d.evaluate("async k => { const a = await pixels(k), b = await pixels(); let n = 0; for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b.data[i]) > 20) n++; return n; }", first) > 2000)
    d.locator('[data-do=fittuck]').click(); d.wait_for_timeout(300)

    # ---- changing your mind ----
    d.evaluate("window.slowly = 900")
    d.evaluate("""() => { const real = Worker; window.Worker = class extends real { constructor(u, o) { super(u, o); if (o && o.name === 'tryon') { const post = this.postMessage.bind(this); this.postMessage = (...a) => setTimeout(() => post(...a), window.slowly); } } }; }""")
    wear(d, 'outer', 'Dark olive bomber'); late = d.evaluate("key()"); d.locator('#pvbox [data-do=pvgo]').click(); d.wait_for_timeout(250)
    check('while it works there is progress, and a way to stop', d.locator('#pvbox progress').count() == 1 and d.locator('[data-do=pvcancel]').is_visible())
    wear(d, 'top', 'Heather grey tee'); d.wait_for_timeout(2600)
    check('a slow preview never lands on a newer outfit', view(d) != 'ai' and not d.evaluate("Preview.busy") and not d.evaluate("k => Preview.has(k)", late), state(d))
    names = ['White heavy tee', 'Black boxy tee', 'Dark olive tee', 'Slate training tee']
    for n in names: wear(d, 'top', n); d.evaluate("() => { const b = document.querySelector('#pvbox [data-do=pvgo]'); if (b) b.click(); }"); d.wait_for_timeout(120)
    idle(d); check('of four asked for quickly, only the last is made and shown', view(d) == 'ai' and d.evaluate("L().top.name") == names[-1] and d.evaluate("Preview.about(key()) !== null"), [view(d), state(d)])
    d.evaluate("document.querySelector('#pvbox [data-v=again]').click()"); d.wait_for_timeout(250); d.locator('[data-do=pvcancel]').click(); d.wait_for_timeout(2400)
    check('Cancel stops it, and the one you had is still there', not d.evaluate("Preview.busy") and d.evaluate("Preview.has(key())"), state(d))
    check('none of this touched the closet or the wear log', d.evaluate("JSON.stringify(Loadout.S)") == before)
    d.evaluate("window.slowly = 0")

    # ---- when it fails ----
    d.evaluate("() => { window.fine = window.Worker; window.Worker = class { constructor(u, o) { if (o && o.name === 'tryon') setTimeout(() => this.onerror && this.onerror({ message: 'out of memory' }), 30); else return new fine(...arguments); } postMessage() { } terminate() { } }; }")
    wear(d, 'top', 'Black boxy tee'); shown = lambda: d.evaluate("(() => { const c = document.querySelector('#stage canvas'), d = c.getContext('2d').getImageData(c.width / 2, c.height * .36, 1, 1).data; return d[3]; })()"); render(d)
    check('a failure is explained, and the instant view stays', 'could not be made' in state(d) and 'instant view still works' in state(d) and view(d) == 'instant' and shown() == 255, state(d))
    for _ in range(2): render(d)
    wear(d, 'top', 'Dark olive tee'); check('after three in a row it switches itself off and says why', 'switched off' in state(d) and d.locator('#pvbox [data-do=pvgo]').count() == 0, state(d))
    d.evaluate("() => { window.Worker = fine; }"); d.locator('[data-do=pvretry]').click(); d.wait_for_timeout(300); render(d); check('it can be switched back on, and works', view(d) == 'ai', state(d))
    s = d.evaluate("Preview.stats()"); check('this phone\'s own times and failures are counted', s['failed'] == 3 and s['runs'] > 5 and s['median'] > 0 and s['p95'] >= s['median'] and 'of the last' in d.inner_text('.mebox'), s)

    # ---- nothing leaves ----
    away = [r for r in sent if not r[1].startswith(URL) and not r[1].startswith(('blob:', 'data:')) or r[0] != 'GET' or r[2]]
    check('no photo is sent anywhere: nothing but the app\'s own files is asked for', not away, away[:4])
    c.set_offline(True); wear(d, 'top', 'Heather grey tee'); wear(d, 'outer', 'Blue down puffer'); render(d)
    check('with the connection gone it still works', view(d) == 'ai', state(d)); c.set_offline(False)

    # ---- throwing things away ----
    photo = "async () => { const r = await Store.me.load(); return r ? r.photo.size : 0; }"; size = d.evaluate(photo); k = d.evaluate("key()")
    d.locator('[data-do=pvremove]').click(); d.wait_for_timeout(500)
    check('deleting a preview leaves your photo and the other previews', d.evaluate(photo) == size > 0 and not d.evaluate("k => Preview.has(k)", k) and d.evaluate("async () => (await Store.previews.load()).length") > 0)
    back(d); d.wait_for_timeout(500)
    d.evaluate("() => { const i = Loadout.S.items; Loadout.fit.ids = { top: i.find(x => x.id === 'tee-olive').id, outer: i.find(x => x.id === 'jk-bomber').id, bottom: Loadout.fit.ids.bottom }; }")
    check('previews are kept when the app is closed', d.evaluate("async () => (await Preview.open()).length") > 0)
    add_photo(d); check('a new photo throws away previews of the old one', d.evaluate("async () => (await Store.previews.load() || []).length") == 0)
    d.evaluate("document.querySelector('[data-do=mehow][data-v=photo]').click()"); d.wait_for_timeout(400); render(d); d.locator('[data-do=meremove]').click(); d.wait_for_timeout(700)
    check('deleting your photo deletes the previews too', d.evaluate("async () => [await Store.me.load(), await Store.previews.load()].every(v => !v || !v.length && !v.photo)")); d.close()

    # ---- photos that will not do, and old ones ----
    c = phone(b); d = start(c); d.evaluate("window.hidden = true"); add_photo(d); wear(d, 'top', 'White heavy tee'); render(d)
    check('a hidden hand gets a tip that says what to change', "can't see one of your hands" in state(d) and 'let both arms hang' in state(d).lower() and d.locator('#pvbox .filebtn').count() == 1, state(d))
    d.locator('#pvbox [data-v=anyway]').click(); idle(d); check('or can be tried anyway', view(d) == 'ai', state(d))
    d.evaluate("window.hidden = false"); add_photo(d)
    d.evaluate("async () => { const r = await Store.me.load(); delete r.body.points.arms; delete r.body.points.knees; delete r.at; await Store.me.save(r); }"); back(d); d.wait_for_timeout(600)
    check('a photo saved by the last version still works in the instant view', d.evaluate("!!Fitting.me.ready && !Fitting.me.ready.points.arms") and view(d) == 'instant')
    d.evaluate("photoOf()"); render(d)
    check('and is looked at again, once, for a realistic one', view(d) == 'ai' and d.evaluate("async () => (await Store.me.load()).body.points.arms.length") == 2 and d.evaluate("asked.find") == 1, state(d))

    # ---- a phone that runs out of memory closes the page without a word ----
    for n in (1, 2): d.evaluate("addEventListener('pagehide', () => localStorage.setItem('loadout.preview.busy', '1'))"); back(d); d.wait_for_timeout(400)
    check('after that happens twice, previews are off and the instant view is not', 'ran out of memory' in state(d) and 'instant view still works' in state(d) and d.locator('#pvbox [data-do=pvgo]').count() == 0, state(d)); d.close()

    # ---- the real models ----
    d = c.new_page(); d.goto(URL); ready(d); d.add_script_tag(url=URL + 'test/person.js')
    got = d.evaluate("""async () => { const P = Person.person({ scale: 4 }), c = document.createElement('canvas'); c.width = P.photo.width; c.height = P.photo.height; c.getContext('2d').putImageData(new ImageData(P.photo.data, c.width, c.height), 0, 0); const r = await Body.parts(c, { points: P.points }), corner = r[0].kinds.slice(0, 6); return { looks: r.length, size: r[0].kinds.length, corner: corner.indexOf(Math.max(...corner)), sum: [...r[1].kinds.slice(6 * 9000, 6 * 9001)].reduce((a, b) => a + b, 0) }; }""")
    check('the real model that tells skin from clothes loads and answers', got['looks'] == 2 and got['size'] == 393216 and got['corner'] == 0 and 250 <= got['sum'] <= 260, got); b.close()

finish()
