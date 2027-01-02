"""The fitting room: every garment hangs where it should, pieces swap, and a photo of you stays on the device.

    python3 test/fitting.py
"""
from harness import *

# Draws one garment alone and reports, in centimetres on the body, where its cloth starts and ends.
HANG = """async list => { const out = {}; for (const i of list) { const s = 3, x0 = 180, y0 = 30, c = document.createElement('canvas'); c.width = 360; c.height = 620; const g = c.getContext('2d');
  await Figure.dress(g, Figure.pointsOf(s, x0, y0), { [Engine.TYPES[i.type].slot]: i }); const d = g.getImageData(0, 0, 360, 620).data; let t = 999, b = 0, l = 999, r = 0;
  for (let y = 0; y < 620; y++) for (let x = 0; x < 360; x++) if (d[(y * 360 + x) * 4 + 3] > 200) { t = Math.min(t, y); b = Math.max(b, y); l = Math.min(l, x); r = Math.max(r, x); }
  out[i.id] = [i.type, (t - y0) / s, (b - y0) / s, (x0 - l) / s, (r - x0) / s].map(v => typeof v === 'number' ? Math.round(v) : v); } return out; }"""
SAMPLES = "DEMO_ITEMS.map(i => ({ ...i, sample: true })).filter(i => i.type !== 'belt')"
STANDINS = "Object.keys(Engine.TYPES).filter(k => k !== 'belt').map(k => ({ id: 'base-' + k, type: k, color: '#446688', pattern: 'solid' }))"
# slot: [where it starts, where it ends], in centimetres from the top of the head
def wrong(found):
    bad = {}
    for k, (type, top, end, left, right) in found.items():
        slot = SLOT[type]
        if slot in ('top', 'mid', 'outer'): ok = 20 <= top <= 36 and 84 <= end <= 142 and left >= 14 and right >= 14 and abs(left - right) <= 24
        elif type in ('shorts', 'gymshorts'): ok = 74 <= top <= 84 and 118 <= end <= 140 and max(left, right) <= 36
        elif slot == 'bottom': ok = 74 <= top <= 84 and 168 <= end <= 180 and max(left, right) <= 32
        elif slot == 'shoes': ok = 145 <= top <= 176 and 178 <= end <= 185 and abs(left - right) <= 8
        else: ok = -6 <= top <= 0 and 6 <= end <= 16
        if not ok: bad[k] = [type, top, end, left, right]
    return bad

shows = lambda d, sel='#stage canvas': d.evaluate("""s => { const c = document.querySelector(s), g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++; return n / (d.length / 4); }""", sel)
sum_of = lambda d: d.evaluate("() => { const c = document.querySelector('#stage canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 7; for (let i = 0; i < d.length; i += 53) h = (h * 31 + d[i]) | 0; return h; }")
def drawn(d): d.wait_for_selector('#stage canvas.on', timeout=20000); d.wait_for_timeout(500)
def go(d, tab): d.evaluate("t => location.hash = t", tab); d.wait_for_timeout(600)
pressed = lambda d, slot: d.evaluate("s => (document.querySelector(`#racks [data-slot=\"${s}\"] .thumb[aria-pressed=true]`) || {}).getAttribute?.('aria-label')", slot)

# What the body finder would say about someone standing in the middle of the photo, wherever it looks. The real one is tried on a blank wall below.
STAND_IN = """() => { const at = { 0: [.5, .11], 7: [.54, .11], 8: [.46, .11], 11: [.6, .21], 12: [.4, .21], 13: [.64, .36], 14: [.36, .36], 15: [.67, .5], 16: [.33, .5], 17: [.68, .55], 18: [.32, .55], 19: [.68, .55], 20: [.32, .55], 23: [.55, .5], 24: [.45, .5], 25: [.55, .7], 26: [.45, .7], 27: [.55, .89], 28: [.45, .89] }; window.asked = 0;
  const was = Studio.ask; Studio.ask = async (m, ...r) => { if (!m.pose) return was(m, ...r); window.asked++; const p = new Float32Array(195), o = new Float32Array(65536);
    for (let i = 0; i < 33; i++) { const [x, y] = at[i] || [.5, .5]; p.set([x * 256, y * 256, 0, window.hidden ? -5 : 5, 5], i * 5); }
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) o[y * 256 + x] = Math.hypot((x - 128) / 26, (y - 24) / 30) < 1 || Math.abs(x - 128) < 30 && y > 40 ? 6 : -6; return { p, outline: o, present: 1 }; }; }"""
PERSON = """async () => { const c = document.createElement('canvas'); c.width = 600; c.height = 1000; const g = c.getContext('2d'); g.fillStyle = '#9ab'; g.fillRect(0, 0, 600, 1000); g.fillStyle = '#c0342b'; g.beginPath(); g.ellipse(300, 95, 55, 80, 0, 0, 7); g.fill(); g.fillRect(200, 190, 200, 760);
  return new Promise(ok => c.toBlob(b => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(b); }, 'image/jpeg', .9)); }"""
RED_HEAD = "() => { const c = document.querySelector('#stage canvas'), g = c.getContext('2d'), d = g.getImageData(c.width / 2 - 5, c.height * .17, 10, 10).data; return d[0] > 150 && d[1] < 90 && d[3] > 200; }"

# Plain-coloured clothes on the mannequin or on a blank photo, and the colour at a few places on the body (centimetres from between the shoulders).
LAYERS = """() => { const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
  window.sample = async (worn, opt, places) => { const S = 4, x0 = 240, y0 = 60, P = Figure.pointsOf(S, x0, y0), look = {}, at = (x, y) => ({ x: x0 + x * S, y: y0 + (35.5 + y) * S });
    for (const [k, [type, color]] of Object.entries(worn)) look[k] = { id: 'base-' + type + color, type, color: hex(color), pattern: 'solid' };
    const body = opt.photo; let elbow = [-24, 29];
    if (body) { P.shoulders[0].y -= (body.lean || 0) * S / 2; P.shoulders[1].y += (body.lean || 0) * S / 2; if (body.arms !== false) P.arms = [-1, 1].map(s => ({ elbow: at(s * 24, 29), wrist: at(s * 26, 54), seen: 1 })); if (body.bend) { P.arms[0] = { elbow: at(-32, 22), wrist: at(-44, 40), seen: 1 }; elbow = [-32, 22]; } }
    const c = document.createElement('canvas'); c.width = 480; c.height = 840; const g = c.getContext('2d', { willReadFrequently: true });
    await Figure.dress(g, P, look, opt); return places.map(p => { const q = p === 'elbow' ? elbow : p, a = at(...q), d = g.getImageData(a.x - 2, a.y - 2, 5, 5).data, s = [0, 0, 0]; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { n++; for (let k = 0; k < 3; k++) s[k] += d[i + k]; } return n ? s.map(v => Math.round(v / n)) : null; }); }; }"""

with sync_playwright() as p:
    b = launch(p); c = phone(b, accept_downloads=True); d = c.new_page(); said = []; d.on('console', lambda m: said.append(m.text[:300]) if m.type in ('warning', 'error') else None); d.goto(URL); ready(d)
    SLOT = d.evaluate("Object.fromEntries(Object.entries(Engine.TYPES).map(([k, t]) => [k, t.slot]))")
    for what, L in (('sample pieces', SAMPLES), ('stand-in pictures', STANDINS)):
        f = d.evaluate(f"async () => ({HANG})({L})"); bad = wrong(f)
        check(f'all {len(f)} {what} hang in the right place', not bad, bad)

    # A different shirt must change the chest pixels through an open jacket only.
    for photo in (False, True):
        visible = d.evaluate("""async photo => {
          const item = id => ({ ...DEMO_ITEMS.find(i => i.id === id), sample: true });
          const c = document.createElement('canvas');
          c.style = 'position:fixed;width:240px;height:500px';
          document.body.append(c);
          try {
            const bg = document.createElement('canvas');
            bg.width = 240; bg.height = 500;
            const points = Figure.pointsOf(2.5, 120, 35);
            points.shoulders[0].y -= 5;
            points.shoulders[1].y += 5;
            const me = photo ? { photo: bg, points } : null;
            const chest = async (id, closed) => {
              await Figure.draw(c, { top: item(id), outer: item('jk-puffer') }, { me, closed });
              return c.getContext('2d').getImageData(c.width / 2, c.height * .35, 1, 1).data[0];
            };
            return await chest('tee-white', false) - await chest('tee-black', false) > 60 &&
              Math.abs(await chest('tee-white', true) - await chest('tee-black', true)) < 10;
          } finally { c.remove(); }
        }""", photo)
        check('the open jacket shows the selected shirt on ' + ('photo' if photo else 'mannequin'), visible)

    # ---- layers, tucking and bodies of every kind ----
    d.evaluate(LAYERS); layer = lambda *a: d.evaluate("a => window.sample(...a)", list(a))
    near = lambda a, b, by=70: a is not None and sum(abs(x - y) for x, y in zip(a, b)) < by
    blue, red, sand, green = [40, 70, 200], [200, 40, 40], [190, 170, 120], [40, 150, 70]
    elbow = [-24, 29]
    check('a vest leaves the sleeves of the shirt showing', near(layer({'top': ['oxford', blue], 'outer': ['vest', red]}, {}, [elbow])[0], blue))
    check('a jacket covers them', near(layer({'top': ['oxford', blue], 'outer': ['denimjacket', red]}, {}, [elbow])[0], red))
    got = layer({'top': ['oxford', blue], 'mid': ['cardigan', green], 'outer': ['denimjacket', red]}, {}, [[0, 30], [14, 30]])
    check('three layers: the open ones show what is under them', near(got[0], blue) and near(got[1], red), got)
    got = layer({'top': ['oxford', blue], 'mid': ['cardigan', green], 'outer': ['denimjacket', red]}, {'midClosed': True}, [[0, 30]])
    check('three layers: a closed cardigan hides the shirt', near(got[0], green), got)
    bad = {}
    for tuck in (True, False):
        for state, o in (('open', {}), ('closed', {'closed': True}), ('coat off', {'coatOff': True})):
            waist, chest = layer({'top': ['oxford', blue], 'bottom': ['chinos', sand], 'outer': ['denimjacket', red]}, {'tuck': tuck, **o}, [[0, 58], [0, 25]])
            if not near(waist, sand if tuck else blue, 110) or not near(chest, red if state == 'closed' else blue): bad[f'{state}, {"tucked" if tuck else "untucked"}'] = [waist, chest]
    check('tucked and untucked are right with the jacket open, closed and off', not bad, bad)
    got = layer({'top': ['oxford', blue], 'bottom': ['chinos', sand], 'belt': ['belt', green]}, {'tuck': True}, [[7, 44.5], [0, 30], [7, 56]])
    check('a belt goes round the waistband of a tucked-in shirt', near(got[0], green, 90) and near(got[1], blue) and near(got[2], sand, 110), got)
    for what, body in (('tilted shoulders', {'lean': 9}), ('a photo saved before arms were recorded', {'arms': False}), ('a bent arm', {'bend': True})):
        got = layer({'top': ['longsleeve', blue], 'outer': ['vest', red]}, {'photo': body}, [[0, 20], [8, 30], 'elbow'])
        check(f'clothes sit right on {what}', near(got[0], blue) and near(got[1], red) and near(got[2], blue), got)

    go(d, 'fit'); check('with an empty closet it says what is needed', 'at least one top' in d.inner_text('#view'))
    d.evaluate("document.querySelector('[data-do=closets]').click()"); d.wait_for_timeout(400); d.locator('#sheet [data-do=sample]').first.click(); d.wait_for_timeout(900)

    # ---- Outfits and Taste ----
    go(d, 'today'); d.wait_for_selector('#looks section:nth-child(3) canvas.on', timeout=20000)
    check('each of the three outfits is on a figure', all(shows(d, f'#looks section:nth-child({n}) canvas') > .1 for n in (1, 2, 3)))
    check('every piece of the outfit can be tapped', d.evaluate("Loadout.looks.every((l, n) => document.querySelectorAll(`#looks section:nth-child(${n + 1}) .parts button`).length === Object.keys(l.look).length)"))
    d.locator('.parts button').first.click(); d.wait_for_timeout(400); check('tapping one offers swaps', 'best first' in d.inner_text('#sheet')); close(d)
    go(d, 'taste'); d.wait_for_selector('.duel button:nth-child(2) canvas.on', timeout=20000); check('the taste question shows two figures', d.locator('.duel canvas.on').count() == 2)

    # ---- the fitting room ----
    go(d, 'today'); want = d.evaluate("Object.values(Loadout.looks[0].look).map(i => i.name)"); d.locator('[data-do=tryon]').click(); drawn(d)
    check('it opens with the outfit you were looking at', all(n in d.inner_text('#fitfacts') for n in want), [want, d.inner_text('#fitfacts')])
    check('the score is the same as on Outfits', d.evaluate("Math.round(Loadout.looks[0].score * 100) + ' out of 100'") in d.inner_text('#fitfacts'))
    check('nothing is wider than the phone', d.evaluate("document.documentElement.scrollWidth <= innerWidth"))
    was, name = sum_of(d), pressed(d, 'bottom'); d.locator('[data-do=fitstep][data-slot=bottom][data-v="1"]').click(); d.wait_for_timeout(900)
    check('the arrow changes the trousers and the figure', pressed(d, 'bottom') != name and sum_of(d) != was)
    name = pressed(d, 'top'); box = d.locator('#stage canvas').bounding_box(); x, y = box['x'] + box['width'] * .6, box['y'] + box['height'] * .36
    d.mouse.move(x, y); d.mouse.down(); d.mouse.move(x - 90, y + 4, steps=5); d.mouse.up(); d.wait_for_timeout(700)
    check('a swipe across the chest changes the top', pressed(d, 'top') != name)
    d.locator('#racks [data-slot=outer] .thumb').first.click(); d.locator('#racks [data-slot=mid] .thumb').first.click(); d.locator('#racks .thumb[aria-label="Blue oxford"]').click(); d.locator('#racks .thumb[aria-label="Khaki chinos"]').click(); d.wait_for_timeout(600)
    check('a button-down with chinos is tucked in by itself', d.locator('[data-do=fittuck]').inner_text() == 'Untuck'); was = sum_of(d)
    d.locator('[data-do=fittuck]').click(); d.wait_for_timeout(600); check('and can be untucked', sum_of(d) != was and d.locator('[data-do=fittuck]').inner_text() == 'Tuck in')
    d.locator('#racks .thumb[aria-label^="Blue down puffer"]').click(); d.wait_for_timeout(600); was = sum_of(d)
    front = d.locator('[data-do=fitfront][data-slot=outer]')
    front.click(); d.wait_for_timeout(600)
    check('the jacket closes over the shirt', front.inner_text().lower().startswith('open') and sum_of(d) != was)
    front.click(); d.wait_for_timeout(600)
    check('reopening restores the same outfit', sum_of(d) == was)
    d.locator('[data-do=fitcoat]').click(); d.wait_for_timeout(600)
    check('the coat comes off and on', sum_of(d) != was)
    seen = set()
    for _ in range(3): d.locator('[data-do=fitnext]').click(); d.wait_for_timeout(500); seen.add(d.inner_text('.wearing'))
    check('Dress me gives a new outfit each time', len(seen) == 3, seen)
    want = d.evaluate("Object.values(Loadout.fit.ids).filter(Boolean).sort()"); d.locator('[data-do=fitwear]').click(); d.wait_for_timeout(600)
    check('Wear this records exactly what is on the figure', 'Wearing this today' in d.inner_text('#sheet') and d.evaluate("Loadout.S.log.at(-1).ids.slice().sort()") == want); close(d)
    go(d, 'closet'); d.locator('.cell', has_text='Green plaid flannel').click(); d.wait_for_timeout(500); d.locator('[data-do=tryitem]').click(); drawn(d)
    check('a piece can be tried on from its own page', pressed(d, 'top') == 'Green plaid flannel', pressed(d, 'top'))

    # ---- your own closet, and you ----
    d.evaluate("document.querySelector('[data-do=closets]').click()"); d.wait_for_timeout(400); d.locator('#sheet [data-do=start]').click(); d.wait_for_timeout(900)
    upload(d, 'tee-white', 'ch-khaki', 'sh-derby'); close(d)
    d.evaluate("() => { const T = { 0: 'tee', 1: 'chinos', 2: 'derby' }; Loadout.S.items.forEach((i, n) => { i.type = T[n]; i.status = 'clean'; }); Store.save('mine', () => Loadout.S); }"); settle(d)
    go(d, 'fit'); drawn(d); check('your own photos hang on the figure', shows(d) > .1)

    d.locator('[data-do=who][data-v=me]').click(); d.wait_for_timeout(500)
    check('Me asks for a photo first, above the figure', d.evaluate("document.querySelector('.mebox').getBoundingClientRect().top < document.querySelector('#stage').getBoundingClientRect().top") and 'stays on this device' in d.inner_text('.mebox'))
    fooled = d.evaluate("""async names => { const out = []; for (const n of names) { const im = new Image(); im.src = `img/shots/${n}.webp`; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); if (!Body.problem(await Body.find(c), c.width, c.height)) out.push(n); } return out; }""", ['polo-green', 'ox-white', 'jn-black', 'g-blur', 'jk-field', 'tee-black', 'ch-olive', 'gs-black', 'bt-chelsea', 'jk-parka'])
    check('clothes on their own are never taken for a person', not fooled, fooled)
    d.set_input_files('#mephoto', f'{ROOT}/img/shots/g-far.webp'); d.wait_for_function("() => /whole person|standing|upright|did not load|could not be used/.test(document.querySelector('#memsg').textContent)", timeout=120000)
    check('the real body finder runs, and turns down a photo with nobody in it', 'not' in d.inner_text('#memsg') and 'load' not in d.inner_text('#memsg') and 'used' not in d.inner_text('#memsg'), [d.inner_text('#memsg'), said])
    import base64; photo = {'name': 'me.jpg', 'mimeType': 'image/jpeg', 'buffer': base64.b64decode(d.evaluate(PERSON))}; d.evaluate(STAND_IN)
    d.evaluate("window.hidden = true"); d.set_input_files('#mephoto', files=photo); d.wait_for_timeout(900); check('a photo that hides the feet is turned down', 'head to shoes' in d.inner_text('#memsg') and d.evaluate("Store.me.load()") is None)
    d.evaluate("window.hidden = false"); d.set_input_files('#mephoto', files=photo); d.wait_for_selector('[data-do=mehow]', timeout=20000); drawn(d)
    check('your head is on the figure', d.evaluate(RED_HEAD)); was = sum_of(d)
    d.locator('[data-do=mehow][data-v=photo]').click(); drawn(d); d.wait_for_timeout(500); check('or your whole photo', shows(d) > .5 and sum_of(d) != was)
    d.locator('[data-do=mehow][data-v=head]').click(); d.wait_for_timeout(600); d.reload(); d.wait_for_function("() => document.querySelector('#stage canvas.on')", timeout=20000); d.wait_for_timeout(600)
    check('you are still there after closing and reopening', d.evaluate(RED_HEAD) and d.locator('[data-do=meremove]').count() == 1)
    closets(d); d.locator('[data-do=backup]').click(); d.wait_for_selector('[data-do=backsave]', timeout=60000)
    import tempfile, zipfile; f = tempfile.mkdtemp() + '/b.loadout'
    with d.expect_download() as got: d.locator('[data-do=backsave]').click()
    got.value.save_as(f); close(d); z = zipfile.ZipFile(f); ids = {i for x in items(d) for i in (x.get('orig'), x.get('photo'), x.get('rough'), x.get('before')) if i}
    check('your photo is not in the backup', len(z.namelist()) == len(ids) + 1 and b'"me"' not in z.read('closet.json'), z.namelist())
    d.locator('[data-do=meremove]').click(); d.wait_for_timeout(700)
    check('deleting your photo removes it for good', d.evaluate("Store.me.load()") is None and not d.evaluate(RED_HEAD))
    check('every figure was drawn', not [t for t in said if 'not drawn' in t], [t for t in said if 'not drawn' in t][:2]); b.close()

finish()
