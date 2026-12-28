"""Makes the sample closet's "original photos": the same garments, wrinkled and badly lit,
on a door, a bed or a floor. Also makes the good and bad examples in the photo guide.

    python3 tools/render_shots.py
"""
import json, re, pathlib, sys
import numpy as np, cv2
from PIL import Image
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import render_garments as G
ROOT = G.ROOT; W, H = 720, 960; OUT = ROOT / 'img/shots'; OUT.mkdir(parents=True, exist_ok=True)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
def tex(t, lx, ly, seed=0, ang=0):
    a = np.radians(ang); u = xx * np.cos(a) + yy * np.sin(a); v = -xx * np.sin(a) + yy * np.cos(a)
    return cv2.remap(t, ((u / lx + seed * 53.1) % 512).astype(np.float32), ((v / ly + seed * 17.7) % 512).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
def solid(c): return np.broadcast_to(G.rgb(c), (H, W, 3)).astype(np.float32).copy()

def door(seed):
    """white louvred closet door"""
    c = solid('#dcd6c9'); s = np.ones((H, W), np.float32); inner = (xx > 70) & (xx < W - 70) & (yy > 60)
    p = (yy % 30) / 30; s = np.where(inner, .80 + .22 * p - .28 * (p < .12), s)
    for x in (70, W - 70): s *= 1 - .34 * np.exp(-((xx - x) / 3.) ** 2)
    s *= 1 - .3 * np.exp(-((yy - 60) / 3.) ** 2); return c * (s * (1 + tex(G.FINE, 1, 3, seed) * .012))[..., None]
def wall(seed): return solid('#cfc8ba') * (1 + tex(G.SOFT, 6, 6, seed) * .02 + tex(G.FINE, 1, 1, seed) * .012)[..., None]
def bed(seed):
    f = tex(G.SOFT, 2.4, 9, seed, 22) * 3 + tex(G.SOFT, 1.5, 5, seed + 3, -30) * 1.6; gx, gy = cv2.Sobel(f, cv2.CV_32F, 1, 0, ksize=5), cv2.Sobel(f, cv2.CV_32F, 0, 1, ksize=5)
    return solid('#b9bcc0') * np.clip(1 - (gx * .5 + gy * .8) * .009 + tex(G.FINE, 1, 1, seed) * .02, .6, 1.25)[..., None]
def floor(seed):
    row = np.floor(xx / 118); g = tex(G.SOFT, .8, 14, seed) * .10 + tex(G.FINE, 1, 9, seed) * .05; tone = np.take(np.random.default_rng(seed).uniform(.84, 1.08, 12), row.astype(int) % 12)
    seam = 1 - .5 * np.exp(-((xx % 118) / 2.) ** 2); off = (yy + row * 377) % 640; seam *= 1 - .45 * np.exp(-(off / 2.) ** 2); return solid('#8d6846') * ((1 + g) * tone * seam)[..., None]
SCENES = dict(door=door, wall=wall, bed=bed, floor=floor)

def garment(it, seed, wrinkle=2.):
    keep = {k: v['fold'] for k, v in G.MATS.items()}
    for v in G.MATS.values(): v['fold'] *= wrinkle
    o = G.Art(); o.seed = seed * 7 + 1; G.TYPES[it['type']](o, G.Spec(c=it['color'], c2=it.get('color2'), p=it.get('pattern') if it.get('pattern') != 'solid' else None, **it.get('art', {})))
    for k, v in keep.items(): G.MATS[k]['fold'] = v
    return o.c, o.a
def place(bg, c, a, seed, size=.86, dx=0., dy=0., rot=None, droop=True, hang=False, shadow=.5):
    r = np.random.default_rng(seed); S = G.S; k = size * W / S; rot = r.uniform(-4.5, 4.5) if rot is None else rot
    if droop:  # sleeves and hems never hang straight
        m = np.mgrid[0:S, 0:S].astype(np.float32); y, x = m; w = np.sin(y / S * 5 + r.uniform(0, 6)) * 9 * (y / S) + np.sin(x / S * 7 + r.uniform(0, 6)) * 5
        c = cv2.remap(c * a[..., None], x + w, y, cv2.INTER_LINEAR); a = cv2.remap(a, x + w, y, cv2.INTER_LINEAR)
    else: c = c * a[..., None]
    M = cv2.getRotationMatrix2D((S / 2, S / 2), rot, k); M[:, 2] += (W / 2 - S / 2 + dx * W, H / 2 - S / 2 + dy * H); q = r.uniform(-.00006, .00006, 2); P = np.vstack([M, [0, 0, 1]]); P = np.array([[1, 0, 0], [0, 1, 0], [q[0], q[1], 1 - q[0] * W / 2 - q[1] * H / 2]]) @ P
    c = cv2.warpPerspective(c, P, (W, H), flags=cv2.INTER_AREA); a = np.clip(cv2.warpPerspective(a, P, (W, H), flags=cv2.INTER_AREA), 0, 1)
    if hang:
        h = np.zeros((H, W), np.float32); n = (P @ np.array([S * .5, S * .11, 1])); X, Y = n[0] / n[2], n[1] / n[2]; pts = lambda L: np.array([[X + u, Y + v] for u, v in L], np.int32).reshape(-1, 1, 2)
        cv2.polylines(h, [pts([(-120, 46), (-30, 6), (0, -12), (30, 6), (120, 46)])], False, 1, 13, cv2.LINE_AA); cv2.polylines(h, [pts([(0, -12), (0, -40), (16, -54), (12, -74), (-8, -74), (-14, -62)])], False, 1, 6, cv2.LINE_AA)
        bg = bg * (1 - .4 * cv2.GaussianBlur(np.roll(h, (9, 6), (0, 1)), (0, 0), 6))[..., None]; bg = bg * (1 - h[..., None]) + np.array(G.rgb('#3a3632')) * h[..., None]
    sh = cv2.GaussianBlur(cv2.warpAffine(a, np.float32([[1, 0, 9], [0, 1, 15]]), (W, H)), (0, 0), 13); bg = bg * (1 - shadow * sh * (1 - a))[..., None]; return c + bg * (1 - a[..., None]), a
def camera(im, seed, exposure=1., warm=1., noise=.018, blur=.7):
    r = np.random.default_rng(seed + 99); gx, gy = r.uniform(-.24, .24), r.uniform(-.2, .1); L = 1 + gx * (xx / W - .5) * 2 + gy * (yy / H - .5) * 2; L *= 1 - .22 * (((xx / W - .5) * 1.5) ** 2 + ((yy / H - .5) * 1.4) ** 2)
    im = im * (L * .86 * exposure)[..., None] * np.array([1.05, .985, .87 if warm else 1.]) if warm else im * (L * .86 * exposure)[..., None]
    im = cv2.GaussianBlur(im.astype(np.float32), (0, 0), blur) + r.standard_normal((H, W, 1)).astype(np.float32) * noise + r.standard_normal((H, W, 3)).astype(np.float32) * noise * .5; return np.clip(im, 0, 1)
def save(im, name, q=76, size=(480, 640)): Image.fromarray((im * 255 + .5).astype(np.uint8)).resize(size, Image.LANCZOS).save(OUT / f'{name}.webp', quality=q, method=5)

LOW = {'jeans', 'chinos', 'trousers', 'joggers', 'cargo', 'shorts', 'gymshorts'}; FEET = {'sneaker', 'runner', 'chelsea', 'workboot', 'derby', 'loafer'}; SMALL = {'belt', 'cap', 'beanie'}
def scene_of(it, n): return 'floor' if it['type'] in FEET else 'bed' if it['type'] in LOW | SMALL else ('wall' if G.Spec(c=it['color']).dark or n % 3 else 'door')
def main():
    items = json.loads(re.search(r'const DEMO_ITEMS = (\[.*?\n\]);', (ROOT / 'js/demo.js').read_text(), re.S).group(1)); by = {i['id']: i for i in items}
    only = sys.argv[1:]
    for n, it in enumerate(items):
        if only and it['id'] not in only: continue
        sc = scene_of(it, n); c, a = garment(it, n + 3, 1.5 if it['type'] in FEET | SMALL or G.rgb(it['color']).mean() > .72 else 2.1); top = sc in ('door', 'wall')
        im, _ = place(SCENES[sc](n), c, a, n, size=.8 if it['type'] in SMALL else .96, dy=.04 if top else 0, hang=top); save(camera(im, n), it['id'])
    if only: return
    f = by['fl-red']; c, a = garment(f, 5, 2.)
    im, _ = place(wall(2), c, a, 4, size=.98, dy=.04, rot=1, hang=True); save(camera(im, 4, 1.12, 0), 'g-good')
    save(camera(im, 4, .30, 1, .03), 'g-dark'); b = camera(im, 4, 1.05, 0); K = np.zeros((41, 41), np.float32); cv2.line(K, (4, 26), (36, 14), 1, 3); save(np.clip(cv2.filter2D(b.astype(np.float32), -1, K / K.sum()), 0, 1), 'g-blur')
    im, _ = place(wall(2), c, a, 4, size=.36, dy=.02, rot=1, hang=False); save(camera(im, 4, 1.05, 0), 'g-far'); im, _ = place(wall(2), c, a, 4, size=1.7, dx=.24, dy=.12, rot=2); save(camera(im, 4, 1.05, 0), 'g-crop')
    bg = floor(4)
    for k, (i, dx, dy, rot, s) in enumerate([('jn-black', -.3, .22, 38, .8), ('hd-grey', .34, .26, -25, .8), ('polo-green', -.32, -.26, 64, .7), ('ch-khaki', .36, -.22, -52, .8), ('fl-red', .02, .02, 12, .92), ('tee-white', .30, .40, 80, .5)]): cc, aa = garment(by[i], k + 20, 2.); bg, _ = place(bg, cc, aa, k + 30, size=s, dx=dx, dy=dy, rot=rot)
    save(camera(bg, 8, .95), 'g-busy')
    # a closet rail for the video guide and for testing: pieces hung side by side
    R = 2160; rail = np.concatenate([wall(k) for k in (1, 1, 1)], 1)
    for k, i in enumerate(['jk-field', 'ox-blue', 'sw-burg', 'jk-denim', 'hd-grey']):
        cc, aa = garment(by[i], k + 40, 1.7); x = -20 + k * 372 if k else 0; bgc = rail[:, x:x + W] if x + W <= R else None
        if bgc is None: x = R - W; bgc = rail[:, x:x + W]
        rail[:, x:x + W], _ = place(bgc.copy(), cc, aa, k + 50, size=.62, dy=.02, hang=True)
    rod = np.exp(-((np.mgrid[0:H, 0:R][0] - 232) / 9.) ** 2)[..., None]; rail = rail * (1 - rod) + rod * .42; rail = np.clip(cv2.GaussianBlur(rail.astype(np.float32), (0, 0), .8) * np.array([1.0, .95, .86]) * .9, 0, 1); Image.fromarray((rail * 255).astype(np.uint8)).resize((1620, 720), Image.LANCZOS).save(OUT / 'g-rail.webp', quality=74, method=5)
    print(len(list(OUT.glob('*.webp'))), 'shots')
if __name__ == '__main__': main()
