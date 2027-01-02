"""Nothing is ever lost: backups, restores, and what an iPhone does differently.

    python3 test/safety.py
"""
import json, os, tempfile, zipfile
from harness import *

tmp = tempfile.mkdtemp()

def save_backup(d, name):
    """the way a person does it: make the file, then save it"""
    closets(d); d.locator('[data-do=backup]').click(); d.wait_for_selector('[data-do=backsave]', timeout=60000)
    said = d.inner_text('#sheet')
    with d.expect_download() as f: d.locator('[data-do=backsave]').click()
    path = f'{tmp}/{name}'; f.value.save_as(path); settle(d)
    return path, said

def choose(d, path):
    closets(d); d.set_input_files('#restore', path); d.wait_for_selector('.restoring', timeout=30000)
    return d.inner_text('#sheet')

with sync_playwright() as p:
    b = launch(p)

    # ---- restoring never throws away what is here ----
    c = phone(b, accept_downloads=True); d = c.new_page(); d.goto(URL); ready(d)
    upload(d, 'tee-white'); close(d); first = items(d)[0]['id']
    old, said = save_backup(d, 'old.loadout')
    check('the backup says what is in it before it is saved', '1 piece' in said and '4 photos' in said, said)
    check('the file is a zip with the photos in it', len([n for n in zipfile.ZipFile(old).namelist() if n.startswith('photos/')]) == 4)
    check('the closet remembers when it was backed up', (closet(d).get('backed') or {}).get('pieces') == 1, closet(d).get('backed'))
    close(d)
    d.evaluate("document.querySelector('[data-do=closets]').click()"); d.wait_for_timeout(300)
    check('and says so', 'Last backup: today' in d.inner_text('#sheet'), d.inner_text('#sheet')); close(d)

    by_hand(d, 'Blue one', 'Blue two', 'Blue three'); d.reload(); ready(d)
    d.locator('.cell').first.click(); d.wait_for_timeout(300)
    d.evaluate("id => { Loadout.S.items = Loadout.S.items.filter(i => i.id !== id); Store.save('mine', () => Loadout.S); }", first); settle(d); close(d); d.reload(); ready(d)
    said = choose(d, old)
    check('an older file is compared with what is here first', '1\npiece in the file' in said and '3\npieces here now' in said and len(items(d)) == 3, said)
    d.locator('[data-do=restoreadd]').click(); d.wait_for_function("() => !document.querySelector('#sheet').open", timeout=30000); settle(d)
    names = [i['name'] for i in items(d)]
    check('adding keeps all three and brings back the one that was missing', len(names) == 4 and {'Blue one', 'Blue two', 'Blue three'} <= set(names), names)
    check('with its photos', d.evaluate(ALL_LOAD))

    said = choose(d, old)
    check('when nothing is missing it says so and adding is not offered', 'already here' in said and not d.locator('[data-do=restoreadd]').count(), said)
    d.locator('[data-do=restoreall]').click(); d.wait_for_timeout(200)
    check('replacing asks a second time and has changed nothing yet', d.locator('[data-do=restoreall][data-v=yes]').count() == 1 and len(items(d)) == 4)
    d.locator('[data-do=restoreall][data-v=yes]').click(); d.wait_for_function("() => !document.querySelector('#sheet').open", timeout=30000); settle(d)
    check('replacing leaves only what is in the file', len(items(d)) == 1, [i['name'] for i in items(d)])

    # the next day: the undo button is long gone, and the clean-up of unused photos has run
    d.evaluate("""() => new Promise(ok => { const r = indexedDB.open('loadout', 1); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'), s = t.objectStore('kv'), q = s.get('aside');
      q.onsuccess = () => { s.put(q.result.map(a => ({ ...a, at: a.at - 2 * 864e5 })), 'aside'); }; t.oncomplete = () => { r.result.close(); ok(); }; }; })""")
    d.reload(); ready(d); closets(d)
    check('two days later the old closet is still offered', d.locator('[data-do=bringback]').count() == 1, d.inner_text('#sheet'))
    d.locator('[data-do=bringback]').click(); d.wait_for_function("() => !document.querySelector('#sheet').open", timeout=30000); settle(d)
    check('and comes back whole, photos too', len(items(d)) == 4 and d.evaluate(ALL_LOAD), [i['name'] for i in items(d)])

    closets(d)
    d.evaluate("""() => new Promise(ok => { const r = indexedDB.open('loadout', 1); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'), s = t.objectStore('kv'), q = s.get('aside');
      q.onsuccess = () => { s.put(q.result.map(a => ({ ...a, at: a.at - 8 * 864e5 })), 'aside'); }; t.oncomplete = () => { r.result.close(); ok(); }; }; })""")
    d.reload(); ready(d); closets(d)
    check('after a week it is let go', d.locator('[data-do=bringback]').count() == 0); close(d)

    open(f'{tmp}/not.json', 'w').write('hello'); closets(d); d.set_input_files('#restore', f'{tmp}/not.json'); d.wait_for_timeout(500)
    check('a file that is not a backup is refused and nothing changes', 'not a Loadout backup' in d.inner_text('#sheet') and len(items(d)) == 4); close(d)

    # ---- a backup that is missing something says so ----
    it = next(i for i in items(d) if i.get('photo')); gone = it['before']
    d.evaluate("id => new Promise(ok => { const r = indexedDB.open('loadout', 1); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').delete(id); t.oncomplete = () => { r.result.close(); ok(); }; }; })", gone)
    d.reload(); ready(d); closets(d); d.locator('[data-do=backup]').click(); d.wait_for_selector('[data-do=backsave]', timeout=60000); said = d.inner_text('#sheet')
    check('a photo that cannot be read is named, and the file is not called complete', '1 photo could not be read' in said and it['name'] in said and 'Ready' not in said, said); close(d)

    # ---- a reminder once enough has been added ----
    by_hand(d, *[f'Extra {n}' for n in range(16)]); d.reload(); ready(d)
    check('fifteen new pieces without a backup brings a reminder', 'since your last backup' in d.inner_text('#view'), d.inner_text('#view')[:300]); c.close()

    # ---- old backups, made before this format ----
    c = phone(b); d = c.new_page(); d.goto(URL); ready(d)
    dot = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
    json.dump({'app': 'loadout', 'v': 1, 'made': '2026-12-20T09:00:00.000Z', 'photos': {'phold1': dot}, 'closet': {'items': [{'id': 'x1', 'name': 'From before', 'type': 'tee', 'color': '#123456', 'photo': 'phold1', 'orig': 'phold1'}]}}, open(f'{tmp}/v1.json', 'w'))
    closets(d); d.set_input_files('#restore', f'{tmp}/v1.json'); d.wait_for_selector('.cell', timeout=30000); settle(d)
    check('a backup in the old format still restores, and into an empty closet it needs no questions', [i['name'] for i in items(d)] == ['From before'] and d.evaluate(ALL_LOAD)); c.close()

    # ---- an iPhone: Safari cannot save WebP ----
    c = phone(b, accept_downloads=True); c.add_init_script(NO_WEBP); d = c.new_page(); d.goto(URL); ready(d); upload(d, 'tee-white', 'fl-red')
    check('the review shows both pictures', d.evaluate("[...document.querySelectorAll('.rev .cmp img')].every(i => i.complete && i.naturalWidth > 100)")); close(d)
    SIZES = """() => new Promise(ok => { const r = indexedDB.open('loadout', 1); r.onsuccess = () => { const o = {}, q = r.result.transaction('kv').objectStore('kv').openCursor();
      q.onsuccess = () => { const k = q.result; if (!k) { r.result.close(); return ok(o); } if (k.value instanceof Blob) o[k.key] = [k.value.size, k.value.type]; k.continue(); }; }; })"""
    size = d.evaluate(SIZES); each = [sum(size[i[k]][0] for k in ('orig', 'photo', 'rough', 'before')) / 1024 for i in items(d)]
    check('a piece stays under 400 KB', max(each) < 400, each); print('      KB per piece', [round(e) for e in each])
    d.reload(); ready(d); d.wait_for_function("() => [...document.querySelectorAll('.cell img')].every(i => i.naturalWidth > 100)", timeout=20000)
    check('and still shows in the closet after reopening', d.locator('.cell').count() == 2 and d.evaluate(ALL_LOAD))

    # the small version has to look the same as the big one
    far = d.evaluate("""async () => { const out = []; for (const n of ['tee-white', 'tee-black', 'fl-red', 'sh-derby', 'jk-puffer']) {
      const im = new Image(); im.src = `img/${n}.webp`; await im.decode(); const a = document.createElement('canvas'); a.width = im.width; a.height = im.height; a.getContext('2d').drawImage(im, 0, 0);
      const small = await Pictures.encode(a), back = new Image(); back.src = await Pictures.url(small); await back.decode(); let worst = 0;
      for (const ground of ['#fff', '#000', '#ff5f1f']) { const px = s => { const c = document.createElement('canvas'); c.width = a.width; c.height = a.height; const g = c.getContext('2d'); g.fillStyle = ground; g.fillRect(0, 0, c.width, c.height); g.drawImage(s, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
        const x = px(a), y = px(back); let s = 0; for (let i = 0; i < x.length; i++) s += (x[i] - y[i]) ** 2; worst = Math.max(worst, Math.sqrt(s / x.length)); }
      out.push([n, +worst.toFixed(2), Math.round(small.size / 1024)]); } return out; }""")
    check('the small copy looks the same on white, black and orange', all(f[1] < 3.5 for f in far), far); print('      difference out of 255, KB', far)

    f, said = save_backup(d, 'iphone.loadout')
    print('      two-piece iPhone backup', os.path.getsize(f) // 1024, 'KB'); close(d)
    c2 = phone(b); n = c2.new_page(); n.goto(URL); ready(n); closets(n); n.set_input_files('#restore', f); n.wait_for_selector('.cell', timeout=30000); settle(n)
    check('an iPhone backup opens on another phone', len(items(n)) == 2 and n.evaluate(ALL_LOAD)); c2.close()

    # pictures saved as PNG before this was fixed are made smaller, a few at a time, and only once the new copy reads back
    d.evaluate("""async () => { const id = Loadout.S.items[0].photo, im = new Image(); im.src = await Store.photo(id); await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0);
      const png = await new Promise(ok => c.toBlob(ok, 'image/png')); await new Promise(ok => { const r = indexedDB.open('loadout', 1); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').put(png, id); t.oncomplete = () => { r.result.close(); ok(); }; }; }); }""")
    pid = items(d)[0]['photo']; before = d.evaluate(SIZES)[pid]; d.reload(); ready(d); d.evaluate("() => Store.slim()"); after = d.evaluate(SIZES)[pid]
    check('big pictures from before are shrunk in place', before[1] == 'image/png' and after[0] < before[0] / 2 and d.evaluate(ALL_LOAD), [before, after]); c.close()

    # ---- a private window, where Safari refuses to keep files ----
    c = phone(b, private=True); d = c.new_page(); d.goto(URL); ready(d); upload(d, 'tee-white'); close(d); L = items(d)
    check('a photo saves in a private window too', len(L) == 1 and d.evaluate(ALL_LOAD), L); c.close()
    c = phone(b); c.add_init_script("""(() => { const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, k) { if (v instanceof Blob) throw new DOMException('no files here', 'DataCloneError'); return put.call(this, v, k); }; })()""")
    d = c.new_page(); d.goto(URL); ready(d); upload(d, 'tee-white'); close(d); d.reload(); ready(d); d.wait_for_selector('.cell')
    check('and where the browser refuses files it keeps the bytes', len(items(d)) == 1 and d.evaluate(ALL_LOAD)); c.close()

    # ---- an iPhone: Safari and the Home Screen do not share a closet ----
    c = phone(b, user_agent=IPHONE); d = c.new_page(); d.goto(URL); ready(d); t = d.inner_text('#view')
    check('on an iPhone in Safari the Home Screen step comes before the first upload', 'Add to Home Screen' in t and not d.locator('#files').count(), t[:300])
    check('with nothing wider than the phone', d.evaluate("document.documentElement.scrollWidth <= innerWidth"))
    d.locator('[data-do=stayhere]').click(); d.wait_for_timeout(300)
    check('staying in Safari is still possible', d.locator('#files').count() == 1)
    by_hand(d, 'Only one'); d.reload(); ready(d)
    check('a closet in Safari is told how to move', d.locator('[data-do=movehome]').count() == 1, d.inner_text('#view')[:300])
    d.locator('[data-do=movehome]').click(); d.wait_for_timeout(300); t = d.inner_text('#sheet .how')
    check('backup first, then the Home Screen, then restore', t.find('backup') < t.find('Home Screen') < t.find('Restore'), t); c.close()
    c = phone(b, user_agent=IPHONE); c.add_init_script("Object.defineProperty(navigator, 'standalone', { get: () => true })"); d = c.new_page(); d.goto(URL); ready(d)
    check('opened from the Home Screen, upload comes first', d.locator('#files').count() == 1 and 'Add to Home Screen' not in d.inner_text('#view')); c.close()
    c = phone(b); d = c.new_page(); d.goto(URL); ready(d)
    check('on anything else, upload comes first', d.locator('#files').count() == 1); c.close()
    b.close()

finish()
