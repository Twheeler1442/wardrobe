from harness import *
with sync_playwright() as p:
    b = launch(p); c = phone(b); d = c.new_page(); d.on('console', lambda m: print('CONSOLE', m.type, m.text[:400], flush=True)); d.goto(URL); ready(d)
    d.set_default_timeout(400000)
    print(d.evaluate("""async () => { const t = performance.now(), log = [], mark = s => log.push(s + ' ' + Math.round(performance.now() - t));
      const c = document.createElement('canvas'); c.width = 600; c.height = 900; c.getContext('2d').fillRect(0, 0, 600, 900);
      try { const r = await Studio.ask({}, 100000); mark('warm'); } catch (e) { mark('warm failed ' + e.message); }
      for (let n = 0; n < 3; n++) try { const x = new Uint8ClampedArray(256 * 256 * 4).fill(120); const r = await Studio.ask({ pose: x }, 200000, [x.buffer]); mark('pose ' + Object.keys(r) + ' ' + r.p.length + ' ' + r.outline.length + ' ' + r.p[0]); } catch (e) { mark('pose failed ' + e.message); }
      try { const r = await Body.find(c); mark('find ' + r.seen + ' ' + Body.problem(r, 600, 900)); } catch (e) { mark('find failed ' + e.message); }
      return log; }"""))
    b.close()
