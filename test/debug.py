from harness import *
with sync_playwright() as p:
    b = launch(p); c = phone(b); d = c.new_page(); d.on('console', lambda m: print('CONSOLE', m.type, m.text[:400], flush=True)); d.goto(URL); ready(d)
    for clear in ('true', 'false'):
        d.evaluate("""clear => { document.querySelector('#zz')?.remove(); document.body.insertAdjacentHTML('beforeend', '<input type=file id=zz>'); window.log = []; document.querySelector('#zz').onchange = e => { const f = e.target.files[0], t = performance.now(), mark = s => log.push(s + ' ' + Math.round(performance.now() - t)); mark(f.name + ' ' + f.size);
          createImageBitmap(f, { imageOrientation: 'from-image' }).then(b => mark('bitmap ' + b.width), x => mark('bitmap failed ' + x)); if (clear) e.target.value = '';
          f.arrayBuffer().then(b => mark('bytes ' + b.byteLength), x => mark('bytes failed ' + x)); const i = new Image(); i.onload = () => mark('image ' + i.width); i.onerror = () => mark('image failed'); i.src = URL.createObjectURL(f); }; }""", clear == 'true')
        d.set_input_files('#zz', f'{ROOT}/img/shots/g-far.webp'); d.wait_for_timeout(4000); print('clear', clear, d.evaluate('log'))
    d.evaluate("document.querySelector('[data-do=closets]').click()"); d.wait_for_timeout(400); d.locator('#sheet [data-do=sample]').first.click(); d.wait_for_timeout(900); d.evaluate("location.hash='fit'"); d.wait_for_timeout(1500); d.locator('[data-do=who][data-v=me]').click(); d.wait_for_timeout(800)
    print(d.evaluate("[...document.querySelectorAll('#mephoto')].length"), d.inner_text('.mebox'))
    d.set_input_files('#mephoto', f'{ROOT}/img/shots/g-far.webp')
    for n in range(6): d.wait_for_timeout(1500); print(n, d.evaluate("[...document.querySelectorAll('#memsg')].map(m => [m.hidden, m.textContent])"))
    b.close()
