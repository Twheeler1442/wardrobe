"""Renders the sample wardrobe as flat-lay images.

Each garment is a stack of vector parts. Every part is rasterised, inflated into
a height field (distance transform plus directional fold noise), lit from the
upper left, and textured by material. No photos, no brands, no downloads.

    python3 tools/render_garments.py            # everything
    python3 tools/render_garments.py --base     # only the blank garments that get tinted in the app
"""
import json, math, re, sys, pathlib
import numpy as np, cv2, cairocffi as cairo
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
S = 900                 # working size in px
K = S / 1000            # part coordinates are 0..1000
YY, XX = np.mgrid[0:S, 0:S].astype(np.float32)
LIGHT = np.array([-.42, -.58, .70]); LIGHT = LIGHT / np.linalg.norm(LIGHT)

rng = np.random.default_rng(7)
def _tex(blur):
    n = rng.standard_normal((512, 512)).astype(np.float32)
    n = np.tile(n, (3, 3)); n = cv2.GaussianBlur(n, (0, 0), blur)[512:1024, 512:1024]
    return (n - n.mean()) / n.std()
SOFT, FINE = _tex(9), _tex(1.1)

def noise(tex, ang, lx, ly, seed=0, warp=None):
    a = math.radians(ang); u = XX * math.cos(a) + YY * math.sin(a); v = -XX * math.sin(a) + YY * math.cos(a)
    u, v = u / lx + seed * 37.7, v / ly + seed * 91.3
    if warp is not None: u, v = u + warp * 9, v - warp * 7
    return cv2.remap(tex, (u % 512).astype(np.float32), (v % 512).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)

def rgb(h):
    h = h.lstrip('#'); return np.array([int(h[i:i+2], 16) for i in (0, 2, 4)], np.float32) / 255
def mix(a, b, t): return a * (1 - t) + b * t

# ---- paths -------------------------------------------------------------------
def parse(d):
    out, tok = [], re.findall(r'[MLCQZ]|-?\d+\.?\d*', d); i = 0; cmd = None
    n = {'M': 2, 'L': 2, 'C': 6, 'Q': 4, 'Z': 0}
    while i < len(tok):
        if tok[i] in n: cmd = tok[i]; i += 1
        if cmd == 'Z': out.append(('Z',)); continue
        out.append((cmd, *map(float, tok[i:i + n[cmd]]))); i += n[cmd]
    return out
def flip(segs):
    return [(s[0], *[1000 - v if j % 2 == 0 else v for j, v in enumerate(s[1:])]) for s in segs]
def sym(d):
    """Half outline from centre top to centre bottom, closed with its mirror image."""
    h = parse(d); pts = [h[0][1:3]] + [s[-2:] for s in h[1:]]; out = list(h)
    for s, p0 in zip(reversed(h[1:]), reversed(pts[:-1])):
        m = lambda q: (1000 - q[0], q[1])
        if s[0] == 'L': out.append(('L', *m(p0)))
        if s[0] == 'C': out.append(('C', *m(s[3:5]), *m(s[1:3]), *m(p0)))
        if s[0] == 'Q': out.append(('Q', *m(s[1:3]), *m(p0)))
    return out + [('Z',)]

class Art:
    def __init__(self):
        self.c = np.zeros((S, S, 3), np.float32); self.a = np.zeros((S, S), np.float32); self.xf = (1, 1, 0, 0); self.seed = 1
    def raster(self, segs, width=None, dash=None, cap=True):
        if isinstance(segs, str): segs = parse(segs)
        sf = cairo.ImageSurface(cairo.FORMAT_A8, S, S); cx = cairo.Context(sf); cx.scale(K, K)
        sx, sy, tx, ty = self.xf; cx.translate(tx, ty); cx.scale(sx, sy); cur = (0, 0)
        for s in segs:
            if s[0] == 'M': cx.move_to(*s[1:])
            elif s[0] == 'L': cx.line_to(*s[1:])
            elif s[0] == 'C': cx.curve_to(*s[1:])
            elif s[0] == 'Q':
                x0, y0 = cur; qx, qy, x, y = s[1:]
                cx.curve_to(x0 + 2/3*(qx-x0), y0 + 2/3*(qy-y0), x + 2/3*(qx-x), y + 2/3*(qy-y), x, y)
            else: cx.close_path()
            if len(s) > 1: cur = s[-2:]
        if width:
            cx.set_line_width(width); cx.set_line_join(cairo.LINE_JOIN_ROUND)
            if cap: cx.set_line_cap(cairo.LINE_CAP_ROUND)
            if dash: cx.set_dash(dash)
            cx.stroke()
        else: cx.fill()
        buf = np.frombuffer(sf.get_data(), np.uint8).reshape(S, sf.get_stride())[:, :S]
        return buf.astype(np.float32) / 255
    def over(self, col, m):
        a = m + self.a * (1 - m); safe = np.maximum(a, 1e-4)[..., None]
        self.c = (col * m[..., None] + self.c * (self.a * (1 - m))[..., None]) / safe; self.a = a
    def shade_under(self, m, k, r=9, dx=3, dy=6):
        sh = cv2.GaussianBlur(cv2.warpAffine(m, np.float32([[1, 0, dx], [0, 1, dy]]), (S, S)), (0, 0), r)
        self.c *= (1 - k * sh * (1 - m))[..., None]
    def part(self, segs, color, mat='cotton', puff=1., r=46, fold=None, shadow=.42, clip=None, pattern=None, color2=None, tone=1.):
        m = self.raster(segs)
        if clip is not None: m = m * clip
        self.seed += 1; M = MATS[mat]
        d = cv2.distanceTransform((m > .5).astype(np.uint8), cv2.DIST_L2, 5)
        q = np.clip(d / (r * K), 0, 1); H = puff * M['puff'] * r * .21 * np.sqrt(np.clip(1 - (1 - q) ** 2, 0, 1))
        ang, amp = fold or (78, 1.)
        w = noise(SOFT, 20, 5, 5, self.seed + 3)
        f = noise(SOFT, ang, 2.0, 7.5, self.seed, w * .35) * 2.6 + noise(SOFT, ang + 24, 1.1, 3.6, self.seed + 9, w * .3) * 1.0 + w * 2.2
        H = H + f * amp * M['fold'] * np.clip(q * 1.6, 0, 1)
        H = H + M['relief'](self) if M.get('relief') else H
        H = cv2.GaussianBlur(H, (0, 0), 1.0)
        gx, gy = cv2.Sobel(H, cv2.CV_32F, 1, 0, ksize=3) / 8, cv2.Sobel(H, cv2.CV_32F, 0, 1, ksize=3) / 8
        g = M.get('gain', 1.7); nz = 1 / np.sqrt((gx * g) ** 2 + (gy * g) ** 2 + 1)
        lam = (-gx * g * LIGHT[0] - gy * g * LIGHT[1] + LIGHT[2]) * nz / LIGHT[2]
        ao = 1 - .26 * np.exp(-d / 4.) - .08 * np.exp(-d / 24.)
        sh = (.30 + .70 * np.clip(lam, .1, 1.6)) * ao * (1.03 - .07 * YY / S) * tone
        base = rgb(color); lum = float(base @ np.array([.3, .59, .11]))
        alb = np.broadcast_to(base, (S, S, 3)).copy()
        if pattern: alb = PATTERNS[pattern](self, alb, rgb(color2 or '#f2f0ea'))
        t = M['tex'](self) if M.get('tex') else noise(FINE, 0, 1, 1, self.seed) * .012
        alb = alb * (1 + t * (1.25 - .5 * lum))[..., None]
        if M.get('fade'): alb = mix(alb, np.minimum(alb * 1.5 + .07, 1), (np.clip(noise(SOFT, 88, 5, 16, 4) * .16 + .18, 0, .5) * M['fade'])[..., None])
        spec = np.clip(lam - 1.02, 0, 1) * (M.get('sheen', .10) + .16 * (1 - lum) ** 2)
        col = np.clip(alb * sh[..., None] + spec[..., None], 0, 1)
        self.shade_under(m, shadow); self.over(col, m); return m
    def seam(self, d, dark=.34, w=2.4, stitch=None, off=(3, 0), clip=None):
        m = self.raster(d, w) * (self.a if clip is None else clip)
        self.c *= (1 - dark * m)[..., None]
        lt = cv2.warpAffine(m, np.float32([[1, 0, 1.6], [0, 1, 1.6]]), (S, S)); self.c = np.clip(self.c + (.07 * lt * (1 - m))[..., None], 0, 1)
        if stitch: self.stitch(d, stitch, off, clip=clip)
    def stitch(self, d, color, off=(0, 0), w=2.2, dash=(7, 4.5), clip=None):
        old = self.xf; self.xf = (old[0], old[1], old[2] + off[0], old[3] + off[1]); m = self.raster(d, w, dash) * (self.a if clip is None else clip); self.xf = old
        sh = cv2.warpAffine(m, np.float32([[1, 0, 1], [0, 1, 1.4]]), (S, S)); self.c *= (1 - .3 * sh)[..., None]
        self.c = mix(self.c, np.broadcast_to(rgb(color), self.c.shape), (m * .9)[..., None])
    def dot(self, x, y, r, color, holes=True, metal=False):
        e = f'M{x-r} {y}C{x-r} {y-r*.55} {x-r*.55} {y-r} {x} {y-r}C{x+r*.55} {y-r} {x+r} {y-r*.55} {x+r} {y}C{x+r} {y+r*.55} {x+r*.55} {y+r} {x} {y+r}C{x-r*.55} {y+r} {x-r} {y+r*.55} {x-r} {y}Z'
        self.part(e, color, 'metal' if metal else 'button', r=r * .9, shadow=.6)
        if holes and not metal:
            for dx, dy in ((-.28, -.28), (.28, -.28), (-.28, .28), (.28, .28)):
                m = self.raster(f'M{x+dx*r} {y+dy*r}L{x+dx*r+.1} {y+dy*r}', r * .24); self.c *= (1 - .6 * m)[..., None]
    def zip(self, x, y0, y1, color='#a9aca6', w=11):
        self.part(f'M{x-w} {y0}L{x+w} {y0}L{x+w} {y1}L{x-w} {y1}Z', '#3a3c38', 'flat', r=8, shadow=.3)
        m = self.raster(f'M{x} {y0+4}L{x} {y1-3}', w * 1.05, (3.4, 3.2), cap=False)
        self.c = mix(self.c, np.broadcast_to(rgb(color), self.c.shape), (m * .95)[..., None])
        self.part(f'M{x-8} {y0+8}L{x+8} {y0+8}L{x+6} {y0+52}L{x-6} {y0+52}Z', color, 'metal', r=6, shadow=.6)
    def ribs(self, d, step=7, horiz=False, k=.17):
        m = self.raster(d); t = (YY if horiz else XX) / K; w = .5 + .5 * np.cos(t / step * 2 * math.pi)
        self.c *= (1 - k * w * m)[..., None]
    def image(self, size=560):
        # soft contact shadow, then crop to the garment with a small margin
        sh = cv2.GaussianBlur(cv2.warpAffine(self.a, np.float32([[1, 0, 5], [0, 1, 11]]), (S, S)), (0, 0), 11) * .30
        a = self.a + sh * (1 - self.a); c = self.c * (self.a / np.maximum(a, 1e-4))[..., None]
        out = np.dstack([c, a]); out = (np.clip(out, 0, 1) * 255 + .5).astype(np.uint8)
        ys, xs = np.where(self.a > .05); y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max(); pad = 22
        im = Image.fromarray(out).crop((max(0, x0 - pad), max(0, y0 - pad), min(S, x1 + pad), min(S, y1 + pad)))
        im.thumbnail((size, size), Image.LANCZOS); return im

# ---- materials and patterns --------------------------------------------------
tw = lambda s, a, p: np.sin((XX * math.cos(a) + YY * math.sin(a)) * 2 * math.pi / p)
MATS = {
 'cotton': dict(puff=.8, fold=.62), 'jersey': dict(puff=.8, fold=.75), 'flat': dict(puff=.4, fold=0), 'button': dict(puff=1.3, fold=0, sheen=.35),
 'metal': dict(puff=1.6, fold=0, sheen=.9, gain=2.6),
 'poplin': dict(puff=.7, fold=.95), 'twill': dict(puff=.75, fold=.62, tex=lambda s: tw(s, .9, 4.2) * .022 + noise(FINE, 0, 1, 1, s.seed) * .016),
 'denim': dict(puff=.75, fold=.72, fade=1., tex=lambda s: tw(s, .9, 3.6) * .05 + noise(FINE, 90, .8, 3, s.seed) * .06),
 'wool': dict(puff=.8, fold=.38, sheen=.03, tex=lambda s: noise(FINE, 0, .8, .8, s.seed) * .06 + noise(FINE, 30, 1.6, 1.6, s.seed + 2) * .035),
 'knit': dict(puff=1.0, fold=.6, sheen=.04, tex=lambda s: np.sin(XX * 2 * math.pi / 6.2) * .06 + np.sin(YY * 2 * math.pi / 5.4 + np.sin(XX * 2 * math.pi / 6.2) * 1.4) * .055),
 'fleece': dict(puff=1.0, fold=.75, sheen=.03, tex=lambda s: noise(FINE, 0, 1.2, 1.2, s.seed) * .03),
 'nylon': dict(puff=.95, fold=1.3, sheen=.34), 'shell': dict(puff=.8, fold=1.05, sheen=.2),
 'puffer': dict(puff=1.0, fold=1.0, sheen=.3, relief=lambda s: 10.5 * np.abs(np.sin((YY / K - 150) * math.pi / 92)) ** .55 + noise(SOFT, 90, 1.2, 1.1, s.seed) * 1.1),
 'leather': dict(puff=1.25, fold=.42, sheen=.42, tex=lambda s: noise(FINE, 0, 1.4, 1.4, s.seed) * .022 + noise(SOFT, 0, 3, 3, s.seed) * .035),
 'suede': dict(puff=1.1, fold=.4, sheen=.03, tex=lambda s: noise(FINE, 0, 1.5, 1.5, s.seed) * .05 + noise(SOFT, 0, 2, 2, s.seed) * .05),
 'rubber': dict(puff=.9, fold=0, sheen=.12), 'mesh': dict(puff=1.1, fold=.2, tex=lambda s: np.sin(XX * 1.5) * np.sin(YY * 1.5) * .09),
 'canvas': dict(puff=.95, fold=.5, tex=lambda s: (np.sin(XX * 1.9) + np.sin(YY * 1.9)) * .022 + noise(FINE, 0, 1, 1, s.seed) * .03),
 'corduroy': dict(puff=.8, fold=.6, tex=lambda s: np.sin(XX * 2 * math.pi / 7.5) * .13),
}
def band(t, p, a, b): t = (t % p) / p; return ((t > a) & (t < b)).astype(np.float32)
def plaid(s, alb, c2):
    x, y = XX / K + noise(SOFT, 0, 4, 4, 5) * 2, YY / K + noise(SOFT, 0, 4, 4, 8) * 2
    k = band(x, 104, .0, .42) * .5 + band(y, 104, .0, .42) * .5; out = mix(alb, alb * .34, (k * .95)[..., None])
    l = np.maximum(band(x, 104, .68, .73), band(y, 104, .68, .73)); return mix(out, np.broadcast_to(c2, alb.shape), (l * .62)[..., None])
def stripe(s, alb, c2): return mix(alb, np.broadcast_to(c2, alb.shape), band(YY / K + noise(SOFT, 0, 5, 5, 6) * 2, 58, 0, .36)[..., None])
def pinstripe(s, alb, c2): return mix(alb, np.broadcast_to(c2, alb.shape), (band(XX / K, 30, 0, .16) * .8)[..., None])
def camo(s, alb, c2):
    n1, n2, n3 = (noise(SOFT, 10, 2.8, 1.7, k) for k in (31, 32, 33)); out = alb.copy()
    for n, c, th in ((n1, alb[0, 0] * .55, .35), (n2, c2, .55), (n3, alb[0, 0] * .28, .95)): out = np.where((n > th)[..., None], c, out)
    return out
def heather(s, alb, c2): return np.clip(alb * (1 + (noise(FINE, 90, .9, 2.6, 12) * .085))[..., None], 0, 1)
PATTERNS = dict(plaid=plaid, stripe=stripe, pinstripe=pinstripe, camo=camo, heather=heather)
def dk(c, t=.7):
    v = np.clip(rgb(c) * t, 0, 1); return '#%02x%02x%02x' % tuple(int(x * 255) for x in v)
def lt(c, t=.2):
    v = mix(rgb(c), np.ones(3), t); return '#%02x%02x%02x' % tuple(int(x * 255) for x in v)

# ---- tops and layers ---------------------------------------------------------
def torso(o, c, mat, *, w=0, hem=880, sleeve='long', hemrib=None, neck='crew', c2=None, pat=None, trim=None, cuffrib=False, tail=False, slw=0, lining=None, slmat=None, slcolor=None):
    """Body plus sleeves. Returns the body mask so details can be clipped to it."""
    trim = trim or c; X = lambda v: v + w; kw = dict(pattern=pat, color2=c2)
    sc, sm = slcolor or c, slmat or mat
    if neck != 'hood': o.part(sym(f'M500 92C545 92 585 100 {X(600)} 122C590 190 560 240 500 252'), dk(lining or c, .62), 'flat', r=30, shadow=.1)
    if sleeve == 'short':
        s = f'M{X(700)} 150C{X(775)} 180 {X(850)} 262 {X(908)} 372C{X(880)} 402 {X(826)} 428 {X(784)} 436C{X(762)} 390 {X(735)} 352 {X(704)} 330Z'; e = f'M{X(896)} 352C{X(866)} 382 {X(816)} 406 {X(775)} 415'
    elif sleeve == 'long':
        s = f'M{X(694)} 150C{X(765)} 172 {X(812)} 250 {X(832)} 350C{X(858)} 490 {X(880+slw)} 640 {X(896+slw)} 806C{X(872+slw)} 822 {X(828)} 828 {X(800)} 822C{X(784)} 680 {X(752)} 500 {X(704)} 352Z'; e = f'M{X(893+slw)} 772C{X(866)} 788 {X(828)} 794 {X(797)} 788'
    if sleeve:
        for f in (0, 1):
            p = flip(parse(s)) if f else parse(s); o.part(p, sc, sm, r=42, fold=((98 if f else 82) if sleeve == 'long' else 60 + 60 * f, 1.15), **(kw if slcolor is None else {}))
            q = flip(parse(e)) if f else parse(e)
            if cuffrib:
                cu = parse(f'M{X(890+slw)} 762C{X(866)} 778 {X(828)} 784 {X(794)} 778L{X(802)} 846C{X(830)} 852 {X(872+slw)} 846 {X(894+slw)} 830Z'); cu = flip(cu) if f else cu
                o.part(cu, trim, 'knit', r=26, shadow=.3); o.ribs(cu, 6.5)
            else: o.seam(q, .22, stitch=lt(sc, .12) if sleeve == 'short' else None, off=(0, -5))
    if tail: b = f'M500 {hem}C560 {hem+4} {X(640)} {hem-8} {X(690)} {hem-52}'
    bottom = f'C{X(690)} {hem-120} {X(684)} 700 {X(690)} {hem-56}C{X(650)} {hem-4} 570 {hem+8} 500 {hem+6}' if tail else f'C{X(694)} 520 {X(692)} 740 {X(698)} {hem-8}C{X(640)} {hem+4} 570 {hem+8} 500 {hem+8}'
    nk = dict(crew=(176, 560, 172), v=(300, 548, 230), shirt=(205, 555, 170), hood=(230, 560, 190), open=(150, 540, 150), scoop=(230, 566, 215)).get(neck, (176, 560, 172))
    body = sym(f'M500 {nk[0]}C{nk[1]} {nk[2]} 598 150 604 112C{X(640)} 122 {X(680)} 136 {X(706)} 152C{X(722)} 220 {X(716)} 300 {X(704)} 372{bottom}')
    m = o.part(body, c, mat, r=58, fold=(84, 1.), **kw)
    for f in (0, 1):
        p = parse(f'M{X(706)} 152C{X(722)} 220 {X(716)} 300 {X(704)} 372'); o.seam(flip(p) if f else p, .26)
    if hemrib:
        h = sym(f'M500 {hem-46}C570 {hem-46} {X(640)} {hem-50} {X(697)} {hem-60}L{X(684)} {hem+16}C{X(640)} {hem+26} 570 {hem+30} 500 {hem+30}'); o.part(h, trim, 'knit', r=26, shadow=.25); o.ribs(h, 6.5)
    elif not tail: o.seam(parse(f'M{302-w} {hem-28}C420 {hem-14} 580 {hem-14} {X(698)} {hem-28}'), .16, stitch=lt(c, .1), off=(0, 5))
    return m
def crewband(o, c, mat='knit', w=30, y=176):
    d = f'M396 112C402 {y-26} 440 {y} 500 {y}C560 {y} 598 {y-26} 604 112L{604+w*.62} 119C{596+w*.9} {y-4} {566+w*.5} {y+w} 500 {y+w}C{434-w*.5} {y+w} {404-w*.9} {y-4} {396-w*.62} 119Z'
    o.part(d, c, mat, r=20, shadow=.35, tone=.98); o.seam(f'M{396-w*.62} 119C{404-w*.9} {y-4} {434-w*.5} {y+w} 500 {y+w}C{566+w*.5} {y+w} {596+w*.9} {y-4} {604+w*.62} 119', .2)
def shirtcollar(o, c, mat, pat=None, c2=None, spread=0, stand=True, size=1.):
    k = dict(pattern=pat, color2=c2)
    if stand: o.part(sym('M500 128C548 124 584 112 596 88C560 74 540 72 500 72'), dk(c, .8), 'flat', r=20)
    p = parse(f'M604 86C640 108 652 128 {650+spread} 150L{590+spread} {232+18*size}C566 226 526 214 504 196C540 180 584 140 590 90Z')
    o.part(p, c, mat, r=26, shadow=.55, **k); o.part(flip(p), c, mat, r=26, shadow=.55, **k)
def placket(o, c, mat, y0, y1, n, btn, pat=None, c2=None, w=20, x=500, metal=False, r=8.5):
    o.part(f'M{x-w} {y0}L{x+w} {y0}L{x+w} {y1}L{x-w} {y1}Z', c, mat, r=12, shadow=.25, pattern=pat, color2=c2)
    for i in range(n): o.dot(x, y0 + 26 + i * (y1 - y0 - 60) / max(1, n - 1), r, btn, metal=metal)
def pocket(o, c, mat, x, y, w=104, h=118, flap=False, btn=None, pat=None, c2=None, stitch=None, metal=False):
    for f in (0, 1):
        p = parse(f'M{x} {y}L{x+w} {y}L{x+w} {y+h-16}L{x+w/2} {y+h}L{x} {y+h-16}Z'); p = flip(p) if f else p
        o.part(p, c, mat, r=18, shadow=.3, pattern=pat, color2=c2)
        if stitch: o.stitch(p, stitch, (0, 0))
        if flap:
            q = parse(f'M{x-5} {y-8}L{x+w+5} {y-8}L{x+w+3} {y+26}L{x+w/2} {y+44}L{x-3} {y+26}Z'); q = flip(q) if f else q; o.part(q, c, mat, r=16, shadow=.5)
            if stitch: o.stitch(q, stitch, (0, -3))
        if btn: o.dot(1000 - x - w/2 if f else x + w/2, y + 24, 8, btn, metal=metal)
        if not flap and f == 0 and w < 0: break
def slant(o, c, mat, x0=586, y0=600, x1=640, y1=730, w=20):
    for f in (0, 1):
        p = parse(f'M{x0} {y0}L{x0+w} {y0-6}L{x1+w} {y1-6}L{x1} {y1}Z'); o.part(flip(p) if f else p, c, mat, r=9, shadow=.5)

def tee(o, i): torso(o, i.c, 'jersey', sleeve='short', pat=i.p, c2=i.c2); crewband(o, i.trim or i.c)
def tank(o, i):
    o.part(sym('M500 96C540 98 575 104 598 118C590 200 560 262 500 270'), dk(i.c, .62), 'flat')
    o.part(sym('M500 262C562 258 590 200 596 116L648 124C652 230 676 330 716 372C704 560 704 740 712 876C640 888 570 892 500 892'), i.c, 'jersey', r=58, pattern=i.p, color2=i.c2)
    o.seam('M352 124C348 230 324 330 284 372M648 124C652 230 676 330 716 372', .2, stitch=lt(i.c, .1), off=(0, 0)); o.seam('M404 116C410 200 438 258 500 262C562 258 590 200 596 116', .2)
def longsleeve(o, i): torso(o, i.c, 'jersey', pat=i.p, c2=i.c2, cuffrib=True); crewband(o, i.trim or i.c)
def henley(o, i):
    torso(o, i.c, 'jersey', pat=i.p, c2=i.c2, cuffrib=True); o.part('M478 196L522 196L520 372L480 372Z', i.c, 'jersey', r=14, shadow=.3)
    for y in (226, 278, 330): o.dot(500, y, 8.5, '#e8e2d2')
    crewband(o, i.trim or i.c)
def polo(o, i):
    torso(o, i.c, 'mesh' if i.mat == 'mesh' else 'jersey', sleeve='short', pat=i.p, c2=i.c2); placket(o, i.c, 'jersey', 190, 360, 3, '#ece8dc'); shirtcollar(o, i.trim or i.c, 'knit', spread=4)
def oxford(o, i, mat='poplin'):
    torso(o, i.c, mat, neck='shirt', tail=True, hem=900, pat=i.p, c2=i.c2)
    placket(o, i.c, mat, 196, 896, 7, '#efeadf' if i.p != 'plaid' else '#d8cdb8', pat=i.p, c2=i.c2)
    p = parse('M572 330L676 330L676 436L624 456L572 436Z'); o.part(p, i.c, mat, r=16, shadow=.25, pattern=i.p, color2=i.c2)
    for f in (0, 1):
        q = parse('M893 742C866 758 828 764 794 758L800 832C830 838 872 832 897 816Z'); o.part(flip(q) if f else q, i.c, mat, r=20, shadow=.35, pattern=i.p, color2=i.c2)
    shirtcollar(o, i.c, mat, i.p, i.c2)
    for x in (406, 594): o.dot(x, 236, 5.5, '#efeadf', holes=False)
def flannel(o, i): oxford(o, i, 'fleece'); 
def sweater(o, i): torso(o, i.c, 'knit', w=6, cuffrib=True, hemrib=True, pat=i.p, c2=i.c2, hem=850); crewband(o, i.trim or i.c, w=36); o.ribs('M380 112L620 112L640 220L360 220Z', 7, k=.05)
def quarterzip(o, i):
    torso(o, i.c, 'knit' if i.mat == 'knit' else 'fleece', w=4, cuffrib=True, hemrib=True, hem=856, pat=i.p, c2=i.c2)
    o.part(sym('M500 78C552 78 592 88 610 104C622 140 626 172 616 206C580 226 540 232 500 232'), i.trim or i.c, 'knit', r=30, shadow=.45); o.ribs(sym('M500 78C552 78 592 88 610 104C622 140 626 172 616 206C580 226 540 232 500 232'), 7, k=.12)
    o.zip(500, 84, 410)
def hoodie(o, i, zipped=False):
    o.part(sym('M500 40C600 40 660 90 668 160C660 220 600 268 500 276'), dk(i.c, .62), 'flat', r=40)
    torso(o, i.c, 'fleece', w=10, neck='hood', cuffrib=True, hemrib=True, hem=856, pat=i.p, c2=i.c2)
    for f in (0, 1):
        p = parse('M500 34C612 34 688 92 688 170C688 236 610 292 512 322C520 296 516 276 506 262C584 246 620 206 618 168C614 116 566 84 500 84Z'); o.part(flip(p) if f else p, i.c, 'fleece', r=34, shadow=.5)
    k = sym('M500 590L612 590C622 640 650 680 686 706L686 800C620 808 560 810 500 810'); o.part(k, i.c, 'fleece', r=22, shadow=.4); o.stitch('M612 596C622 644 650 684 684 708M388 596C378 644 350 684 316 708', lt(i.c, .15))
    if zipped: o.zip(500, 300, 878)
    else:
        for x, l in ((470, 470), (532, 440)): o.part(f'M{x-5} 300L{x+5} 300L{x+7} {l}L{x-3} {l}Z', lt(i.c, .55) if i.dark else '#f1efe8', 'cotton', r=5, shadow=.6)
def denimjacket(o, i):
    st = '#c98a45' if i.mat != 'corduroy' else lt(i.c, .2); mat = i.mat if i.mat in ('corduroy',) else 'denim'
    torso(o, i.c, mat, neck='shirt', hem=780)
    for f in (0, 1):
        F = (lambda p: flip(parse(p)) if f else parse(p)); o.seam(F('M540 330L700 330'), .4, stitch=st, off=(0, 6)); o.seam(F('M560 350L540 730M650 350L604 730'), .32, stitch=st, off=(5 if not f else -5, 0))
        o.part(F('M888 736C866 750 828 756 792 750L800 826C830 832 872 826 896 810Z'), i.c, mat, r=20, shadow=.4); o.stitch(F('M886 746C866 760 828 766 796 760'), st)
    pocket(o, i.c, mat, 562, 338, 104, 100, True, '#b88a55', stitch=st, metal=True)
    b = sym('M500 728L694 720L690 796C620 806 560 808 500 808'); o.part(b, i.c, mat, r=22, shadow=.4); o.stitch('M310 734L690 734M312 786L688 786', st)
    placket(o, i.c, mat, 190, 806, 6, '#b88a55', w=26, metal=True, r=10); o.stitch('M480 206L480 800M520 206L520 800', st); shirtcollar(o, i.trim or i.c, i.trimmat or mat, spread=8, size=1.6)
    if not i.trim: o.stitch('M644 150L590 250M356 150L410 250', st, (-7, -5))
def bomber(o, i):
    torso(o, i.c, 'nylon', w=16, cuffrib=True, hemrib=True, hem=790, trim=i.trim or dk(i.c, .8), slw=6); slant(o, dk(i.c, .85), 'nylon', 596, 520, 650, 650, 24)
    n = sym('M500 96C552 96 596 100 616 112C622 140 616 168 604 184C570 214 536 222 500 222'); o.part(n, i.trim or dk(i.c, .8), 'knit', r=26, shadow=.45); o.ribs(n, 7)
    o.zip(500, 208, 816, w=13)
def fieldjacket(o, i):
    torso(o, i.c, 'canvas', w=14, neck='shirt', hem=900); pocket(o, i.c, 'canvas', 566, 330, 116, 130, True, dk(i.c, .5)); pocket(o, i.c, 'canvas', 566, 640, 130, 170, True, dk(i.c, .5))
    o.part('M470 200L530 200L530 902L470 902Z', i.c, 'canvas', r=16, shadow=.45); o.stitch('M478 204L478 896M522 204L522 896', dk(i.c, .6))
    for y in (300, 440, 580, 720, 850): o.dot(500, y, 9, dk(i.c, .45))
    o.seam('M300 560C420 570 580 570 700 560', .3, stitch=dk(i.c, .6), off=(0, 6)); shirtcollar(o, i.trim or i.c, i.trimmat or 'canvas', spread=14, size=2)
def puffer(o, i):
    torso(o, i.c, 'puffer', w=22, hem=840, slw=14); slant(o, dk(i.c, .8), 'nylon', 606, 590, 640, 720, 18)
    o.part(sym('M500 62C560 62 606 72 624 96C636 140 634 186 616 214C578 236 540 240 500 240'), i.trim or i.c, 'puffer', r=34, shadow=.5); o.zip(500, 76, 846, w=13)
def vest(o, i):
    o.part(sym('M500 92C545 92 585 100 612 122C590 190 560 240 500 252'), dk(i.c, .6), 'flat')
    o.part(sym('M500 176C560 172 598 150 610 112L706 150C690 240 704 340 742 392C726 540 722 700 728 832C640 846 570 850 500 850'), i.c, 'puffer', r=58); slant(o, dk(i.c, .8), 'nylon', 606, 590, 640, 720, 18)
    o.part(sym('M500 62C560 62 606 72 624 96C636 140 634 186 616 214C578 236 540 240 500 240'), i.trim or i.c, 'puffer', r=34, shadow=.5); o.zip(500, 76, 846, w=13)
def shell(o, i, mat='shell', long=0):
    o.part(sym('M500 34C610 34 672 90 680 164C668 224 600 270 500 280'), dk(i.c, .55), 'flat', r=40)
    torso(o, i.c, mat, w=18, neck='hood', hem=880 + long)
    for f in (0, 1):
        F = (lambda p: flip(parse(p)) if f else parse(p)); o.part(F('M500 26C622 26 704 88 704 172C704 240 620 300 510 330C520 300 518 280 506 266C590 250 628 210 626 170C620 112 570 78 500 78Z'), i.trim or i.c, i.trimmat or mat, r=36, shadow=.5)
    slant(o, dk(i.c, .8), mat, 600, 580, 650, 730, 22); o.part(f'M474 300L526 300L526 {884+long}L474 {884+long}Z', i.c, mat, r=16, shadow=.45); o.seam(f'M482 304L482 {880+long}', .2)
def parka(o, i):
    i.trimmat = i.trimmat or 'suede'; shell(o, i, 'canvas', 40); pocket(o, i.c, 'canvas', 580, 640, 130, 170, True, dk(i.c, .5))
    for y in (380, 520, 660, 800): o.dot(500, y, 9, '#3b3a36')
def blazer(o, i, hem=900, mat='wool', w=8, db=False):
    o.part(sym('M500 90C545 90 585 98 608 120C590 190 560 420 500 520'), '#ebe8e2' if i.dark else dk(i.c, .5), 'flat', r=20, tone=.92)
    o.part(sym('M500 92C540 92 572 98 590 110C580 150 550 166 500 170'), dk(i.c, .55), 'flat', r=20)
    torso_open(o, i, mat, w, hem)
    for f in (0, 1):
        F = (lambda p: flip(parse(p)) if f else parse(p)); o.part(F(f'M{584+w} 612L{690+w} 600L{692+w} 640L{586+w} 652Z'), i.c, mat, r=12, shadow=.4, pattern=i.p, color2=i.c2)
    o.part('M320 356L404 344L406 366L322 378Z' if False else 'M596 356L680 344L682 366L598 378Z', i.c, mat, r=8, shadow=.35, pattern=i.p, color2=i.c2)
    for y in ((560, 660) if hem < 920 else (560, 660, 760)): o.dot(484, y, 11, '#2b2622' if not i.btn else i.btn)
def torso_open(o, i, mat, w, hem):
    X = lambda v: v + w; k = dict(pattern=i.p, color2=i.c2)
    s = f'M{X(694)} 150C{X(765)} 172 {X(812)} 250 {X(828)} 350C{X(850)} 490 {X(868)} 640 {X(880)} 810C{X(850)} 824 {X(816)} 828 {X(790)} 822C{X(776)} 680 {X(748)} 500 {X(704)} 352Z'
    for f in (0, 1):
        o.part(flip(parse(s)) if f else parse(s), i.c, mat, r=42, fold=(98 if f else 82, .9), **k)
        for y in (770, 790): o.dot(1000 - X(806) if f else X(806), y - 2, 6, i.btn or '#2b2622', holes=False)
    fr = f'M600 108C{X(640)} 120 {X(680)} 134 {X(706)} 152C{X(722)} 220 {X(716)} 300 {X(704)} 372C{X(684)} 500 {X(690)} 740 {X(704)} {hem-20}C{X(650)} {hem+6} 560 {hem+4} 520 {hem-30}C486 800 470 700 470 540C520 420 580 260 600 108Z'
    o.part(flip(parse(fr)), i.c, mat, r=54, **k); o.part(parse(fr), i.c, mat, r=54, shadow=.55, **k)
    for f in (0, 1):
        F = (lambda p: flip(parse(p)) if f else parse(p)); lap = F('M592 92C612 96 628 106 634 122L672 236L640 262L664 300C620 390 560 470 482 548C520 430 566 300 584 190Z' if not f else 'M592 92C612 96 628 106 634 122L672 236L640 262L664 300C626 380 580 440 520 520C530 420 566 300 584 190Z')
        o.part(lap, i.c, mat, r=20, shadow=.55, tone=1.04, **k); o.seam(F('M640 262L600 236'), .4)
def overcoat(o, i): o.xf = (.83, .83, 85, 4); blazer(o, i, 1160, 'wool', 18); o.xf = (1, 1, 0, 0)
def cardigan(o, i):
    torso(o, i.c, 'knit', w=8, neck='v', cuffrib=True, hemrib=True, hem=850, pat=i.p, c2=i.c2); b = 'M396 112C420 220 450 280 482 320L482 878L522 878L522 320C552 280 580 220 604 112L634 122C610 240 580 300 540 340L540 880L462 880L462 340C420 300 390 240 366 122Z'
    o.part('M462 330L540 330L540 880L462 880Z', i.c, 'knit', r=18, shadow=.35); o.part('M604 112L634 122C610 240 580 310 538 350L500 330C550 280 584 210 604 112Z', i.c, 'knit', r=14); o.part('M396 112L366 122C390 240 420 310 462 350L500 330C450 280 416 210 396 112Z', i.c, 'knit', r=14)
    for y in (380, 490, 600, 710, 820): o.dot(500, y, 10, '#4a3a2c')

# ---- bottoms -----------------------------------------------------------------
def legs(o, i, mat, *, hem=950, taper=0, w=0, cuff=None, crease=False, st=None, pockets='slant', fly=True, waist=True, split=430):
    k = dict(pattern=i.p, color2=i.c2)
    v = lambda t: split + (hem - split) * t
    leg = f'M500 110L{668+w} 100C{690+w} 220 {704+w} 330 {700+w} {split+10}C{696+w} {v(.36)} {676+w-taper} {v(.7)} {664+w-taper} {hem}C{630+w} {hem+10} 590 {hem+12} {544+taper} {hem+6}C540 {v(.7)} 530 {v(.33)} 512 {split}L500 {split-20}Z'
    o.part(sym('M500 78C560 78 610 82 662 90L664 130C610 146 560 150 500 150'), dk(i.c, .55), 'flat', r=20)
    for f in (1, 0): o.part(flip(parse(leg)) if f else parse(leg), i.c, mat, r=60, fold=(94 if f else 86, 1.0), shadow=.35, **k)
    o.seam(f'M500 120L500 {split-10}', .4)
    if fly: o.seam('M536 128C540 210 536 262 502 296', .25, stitch=st or lt(i.c, .1), off=(-4, 0))
    for f in (0, 1):
        F = (lambda p: flip(parse(p)) if f else parse(p))
        if pockets == 'jean': o.seam(F(f'M{584+w*.5} 138C{592+w*.5} 190 {630+w} 214 {684+w} 212'), .42, stitch=st, off=(0, 6)); o.dot(1000 - 588 if f else 588, 146, 5, '#b88a55', metal=True)
        elif pockets: o.seam(F(f'M{606+w} 140L{668+w} 268'), .4, stitch=st or lt(i.c, .08), off=(-5 if not f else 5, 2))
        if crease: o.seam(F(f'M{600+w*.6} 180C{608+w*.6} 420 {606+w*.4} 700 {602+w*.3} {hem-6}'), .2)
        if cuff:
            q = F(f'M{669+w-taper} {hem-52}C{630+w} {hem-44} 590 {hem-42} {540+taper} {hem-48}L{552+taper} {hem+22}C590 {hem+28} 630 {hem+26} {656+w-taper} {hem+16}Z'); o.part(q, i.trim or i.c, cuff, r=22, shadow=.35)
            if cuff == 'knit': o.ribs(q, 6.5)
        else: o.seam(F(f'M{663+w-taper} {hem-26}C{630+w} {hem-16} 590 {hem-14} {544+taper} {hem-20}'), .2, stitch=st or lt(i.c, .1), off=(0, 5))
    if waist == 'rib':
        q = sym(f'M500 80C560 80 620 84 {670+w} 92L{674+w} 150C620 160 560 162 500 162'); o.part(q, i.trim or i.c, 'knit', r=22, shadow=.4); o.ribs(q, 8)
        for x, l in ((478, 260), (520, 236)): o.part(f'M{x-5} 150L{x+5} 150L{x+6} {l}L{x-4} {l}Z', '#efece4' if i.dark else dk(i.c, .5), 'cotton', r=5, shadow=.6)
    elif waist:
        q = sym(f'M500 98C560 98 620 94 {668+w} 86L{672+w} 134C620 144 560 148 500 148'); o.part(q, i.c, mat, r=18, shadow=.35, **k)
        if st: o.stitch(f'M{332-w} 96C440 108 560 108 {668+w} 96', st); o.stitch(f'M{330-w} 128C440 142 560 142 {670+w} 128', st)
        for x in (404, 596, 660 + w, 340 - w): o.part(f'M{x-8} 82L{x+8} 82L{x+8} 158L{x-8} 158Z', i.c, mat, r=8, shadow=.5)
        o.dot(500, 122, 10, '#b88a55' if st else dk(i.c, .6), metal=bool(st))
def jeans(o, i): legs(o, i, 'denim', st='#c98a45' if not i.black else '#4a4a4d', pockets='jean', taper=6)
def chinos(o, i): legs(o, i, 'twill', taper=8)
def trousers(o, i): legs(o, i, 'wool', crease=True, taper=4, hem=956)
def joggers(o, i): legs(o, i, 'fleece', w=6, taper=22, cuff='knit', waist='rib', fly=False, hem=920)
def cargo(o, i):
    legs(o, i, 'canvas', w=10)
    for f in (0, 1):
        F = (lambda p: flip(parse(p)) if f else parse(p)); o.part(F('M618 500L712 494L706 640L620 646Z'), i.c, 'canvas', r=20, shadow=.4, pattern=i.p, color2=i.c2); o.part(F('M612 490L718 482L716 530L614 538Z'), i.c, 'canvas', r=14, shadow=.5, pattern=i.p, color2=i.c2)
def shorts(o, i): legs(o, i, 'twill', hem=600, w=26, taper=-14, split=400)
def gymshorts(o, i): legs(o, i, 'nylon', hem=560, w=40, taper=-34, waist='rib', fly=False, pockets=None, split=380)

# ---- shoes, seen from the side, as a pair --------------------------------------
def pair(draw):
    def f(o, i):
        o.xf = (.84, .84, 128, -64); draw(o, i); o.xf = (.92, .92, 6, 118); draw(o, i); o.xf = (1, 1, 0, 0)
    return f
LOW = 'M150 640C138 590 142 520 164 470C186 440 214 446 236 470C290 516 352 502 404 430C424 408 462 408 484 428C540 496 640 552 748 582C846 606 892 632 894 690L894 700L150 700Z'
def laces(o, col, pts):
    for x, y, a, b in pts: o.part(f'M{x} {y}C{x-6} {y-8} {x+2} {y-18} {x+12} {y-17}L{x+a+8} {y+b-17}C{x+a+20} {y+b-15} {x+a+18} {y+b} {x+a+6} {y+b+1}Z', col, 'cotton', r=8, shadow=.65)
def sneaker(o, i):
    o.part('M130 672C124 740 136 764 176 768L860 768C906 766 922 738 912 676L500 660Z', i.sole or '#f3f1ea', 'rubber', r=30); o.part('M392 440C392 396 420 372 446 376C476 380 500 410 510 450L470 500L400 480Z', dk(i.c, .9), 'canvas', r=20); o.part(LOW, i.c, i.mat if i.mat in ('suede', 'canvas') else 'leather', r=60, fold=(30, .7))
    o.seam('M150 600C230 610 300 590 350 520M352 520C400 600 430 660 440 698M560 520C540 590 560 660 600 698M700 572C690 620 700 660 720 698', .28, stitch=lt(i.c, .15), off=(4, 3)); laces(o, i.lace or '#f6f4ee', [(396, 520, 62, -34), (426, 556, 66, -38), (462, 588, 66, -40), (502, 614, 62, -38)])
    o.part('M150 610C142 560 144 510 164 470L206 456C196 520 200 570 214 626Z', i.trim or dk(i.c, .9), 'leather', r=22, shadow=.3); o.seam('M136 716L908 716', .16)
def runner(o, i):
    o.part('M112 640C96 720 112 776 176 782L700 776C820 772 930 746 926 690C900 664 700 660 500 660Z', i.sole or '#f3f1ea', 'rubber', r=36); o.part('M120 742C180 760 620 756 910 716L900 748C820 780 300 800 170 782C136 778 122 764 120 742Z', dk(i.trim or i.c, .8), 'rubber', r=12, shadow=.2)
    o.part(LOW, i.c, 'mesh', r=64, fold=(30, .5)); o.part('M300 700C330 620 380 560 430 520L470 560C430 600 400 650 390 700ZM430 700C440 650 470 610 510 590L560 620C530 650 510 680 505 700Z', i.trim or lt(i.c, .4), 'rubber', r=16, shadow=.4)
    o.part('M150 640C138 590 142 520 164 470L214 462C200 530 210 600 236 690L152 698Z', i.trim or dk(i.c, .8), 'rubber', r=20, shadow=.3); o.part('M760 584C846 606 892 632 894 690L894 700L780 700C800 660 790 620 760 584Z', dk(i.c, .85), 'rubber', r=24, shadow=.25)
    laces(o, i.lace or '#f6f4ee', [(400, 500, 60, -32), (432, 536, 62, -34), (468, 568, 62, -36)])
BOOT = 'M168 690C150 600 188 530 190 430C190 350 180 280 186 214C260 196 350 196 432 210C436 300 424 380 446 446C480 520 610 556 726 588C840 616 890 640 892 700L892 712L166 712Z'
def bsole(o, c, heel=True): o.part('M154 700L904 700C914 730 906 752 884 754L420 754L410 790L160 790C148 760 150 730 154 700Z', c, 'rubber', r=20)
def chelsea(o, i):
    bsole(o, i.sole or '#221d1a'); o.part(BOOT, i.c, i.mat if i.mat == 'suede' else 'leather', r=70, fold=(20, .8)); g = 'M262 212C300 206 340 206 372 212C384 300 372 400 330 486C290 420 258 300 262 212Z'
    o.part(g, dk(i.c, .5), 'knit', r=16, shadow=.2); o.ribs(g, 7); o.part('M196 214L228 208L222 150C214 132 196 134 192 150Z', dk(i.c, .75), 'canvas', r=9, shadow=.4); o.seam('M330 486C360 580 380 650 384 706', .26)
def workboot(o, i):
    bsole(o, i.sole or '#d9cdb4' if not i.dark else i.sole or '#26221f'); o.part('M400 160L470 176C474 280 480 380 520 470L440 460Z', dk(i.c, .8), 'leather', r=20); o.part(BOOT, i.c, i.mat if i.mat == 'suede' else 'leather', r=70, fold=(20, .8))
    o.part('M560 540C640 566 700 580 744 592C846 618 890 640 892 706L600 712C612 650 600 590 560 540Z', i.c, 'leather', r=44, shadow=.4); o.stitch('M572 560C606 606 612 660 604 704', lt(i.c, .5), (6, 0)); o.seam('M190 430C260 450 360 440 440 420', .28, stitch=lt(i.c, .45), off=(0, 6)); o.part('M176 214C260 192 350 192 438 206L438 244C350 232 260 232 180 250Z', dk(i.c, .7), 'leather', r=16, shadow=.35)
    laces(o, i.lace or '#c9b48a', [(392, 268, 62, -10), (388, 318, 66, -10), (390, 368, 68, -10), (402, 418, 70, -12), (428, 466, 70, -18), (470, 508, 66, -20)])
    for x, y in ((398, 266), (394, 316), (396, 366), (408, 416), (434, 466), (476, 506)): o.dot(x, y, 7, '#a88a58', metal=True)
def derby(o, i):
    o.part('M140 690L900 690C914 716 906 738 884 740L400 740L392 774L150 774C138 744 138 716 140 690Z', i.sole or '#1f1a17', 'rubber', r=18); o.part(LOW.replace('748 582', '758 590').replace('846 606', '880 620'), i.c, i.mat if i.mat == 'suede' else 'leather', r=62, fold=(25, .55))
    o.seam('M690 560C672 610 676 660 690 700M700 562C682 612 686 662 700 700', .3); o.part('M396 440C430 500 500 552 580 580C560 632 540 656 520 668C440 650 370 600 336 530Z', i.c, 'leather', r=22, shadow=.4); laces(o, dk(i.c, .4) if not i.dark else '#4a4644', [(404, 520, 58, -34), (440, 552, 58, -36), (480, 580, 56, -36)]); o.seam('M330 530C320 600 330 660 350 700', .26)
def loafer(o, i):
    o.part('M140 696L900 696C914 722 906 740 884 742L400 742L392 772L150 772C138 744 138 720 140 696Z', i.sole or '#241c17', 'rubber', r=18); o.part('M150 640C140 590 146 540 168 500C190 474 216 484 240 504C300 556 380 580 440 520C470 496 510 500 540 520C620 566 700 584 770 600C860 620 894 646 896 700L150 706Z', i.c, i.mat if i.mat == 'suede' else 'leather', r=60, fold=(20, .5))
    o.seam('M540 540C640 590 760 610 846 650', .32); o.part('M430 536C470 520 510 530 540 552L560 700L440 700C450 640 446 590 430 536Z', i.c, 'leather', r=20, shadow=.45); o.part('M446 604L548 600L550 630L450 634Z', dk(i.c, .5), 'flat', r=8, shadow=.2)
# ---- accessories ---------------------------------------------------------------
def belt(o, i):
    for a, b in ((300, 0), (235, 6)): o.xf = (1, .62, 0, 190); o.part(ring(500, 500, a, a - 34), dk(i.c, 1 - b * .02), 'leather', r=17, shadow=.5)
    o.xf = (1, 1, 0, 0); o.part('M196 560L300 520L318 580L214 622Z', i.trim or '#b9b2a2', 'metal', r=14, shadow=.6); o.part('M222 566L286 542L296 574L232 600Z', dk(i.c, .7), 'leather', r=10, shadow=.1)
def ring(x, y, r, q):
    k = .5523; e = lambda r, s: [('M', x + r, y), ('C', x + r, y + s*k*r, x + k*r, y + s*r, x, y + s*r), ('C', x - k*r, y + s*r, x - r, y + s*k*r, x - r, y), ('C', x - r, y - s*k*r, x - k*r, y - s*r, x, y - s*r), ('C', x + k*r, y - s*r, x + r, y - s*k*r, x + r, y), ('Z',)]
    return e(r, 1) + e(q, -1)
def cap(o, i):
    o.part('M230 560C220 360 340 240 520 240C700 240 800 380 792 560C620 600 400 600 230 560Z', i.c, 'twill', r=90, pattern=i.p, color2=i.c2); o.seam('M520 240C470 340 456 470 462 584M520 240C640 320 690 440 700 578M520 240C380 290 300 420 300 572', .26, stitch=lt(i.c, .2), off=(4, 0))
    o.part('M226 556C400 604 560 604 660 574C600 640 420 720 230 712C120 706 90 670 110 640C140 604 180 580 226 556Z', i.trim or i.c, 'twill', r=36, shadow=.5); o.stitch('M200 606C340 646 500 640 590 612M170 640C320 680 470 668 550 640', lt(i.trim or i.c, .25)); o.dot(520, 242, 14, i.trim or i.c, holes=False)
def beanie(o, i):
    o.part('M250 620C230 400 330 230 500 226C670 230 770 400 750 620Z', i.c, 'knit', r=100, pattern=i.p, color2=i.c2); d = 'M232 560C400 600 600 600 768 560L776 690C610 736 390 736 224 690Z'; o.part(d, i.c, 'knit', r=36, shadow=.5); o.ribs(d, 13, k=.26); o.ribs('M250 620C230 400 330 230 500 226C670 230 770 400 750 620Z', 15, k=.12)

TYPES = dict(tee=tee, tank=tank, longsleeve=longsleeve, henley=henley, polo=polo, oxford=oxford, flannel=flannel, sweater=sweater, quarterzip=quarterzip, hoodie=hoodie, cardigan=cardigan,
  denimjacket=denimjacket, bomber=bomber, fieldjacket=fieldjacket, puffer=puffer, vest=vest, shell=shell, parka=parka, blazer=blazer, overcoat=overcoat,
  jeans=jeans, chinos=chinos, trousers=trousers, joggers=joggers, cargo=cargo, shorts=shorts, gymshorts=gymshorts,
  sneaker=pair(sneaker), runner=pair(runner), chelsea=pair(chelsea), workboot=pair(workboot), derby=pair(derby), loafer=pair(loafer), belt=belt, cap=cap, beanie=beanie)

class Spec:
    def __init__(self, **k):
        self.__dict__.update(dict(c='#888888', c2=None, p=None, mat='', trim=None, trimmat=None, sole=None, lace=None, btn=None)); self.__dict__.update(k)
        self.dark = float(rgb(self.c) @ np.array([.3, .59, .11])) < .4; self.black = self.dark and float(np.ptp(rgb(self.c))) < .06
def render(kind, size=560, **k):
    o = Art(); TYPES[kind](o, Spec(**k)); return o.image(size)

def main():
    items = json.loads(re.search(r'=\s*(\[.*\])\s*;', (ROOT / 'js/demo.js').read_text(), re.S).group(1)) if (ROOT / 'js/demo.js').exists() else []
    if '--base' in sys.argv: items = []
    for it in items:
        a = dict(it.get('art', {})); render(it['type'], c=it['color'], c2=it.get('color2'), p=it.get('pattern') if it.get('pattern') != 'solid' else None, **a).save(ROOT / 'img' / f"{it['id']}.webp", quality=84, method=5)
    for t in TYPES: render(t, 420, c='#f6f6f6', trim='#ececec' if t in ('bomber',) else None).save(ROOT / 'img/base' / f'{t}.webp', quality=82, method=5)
    print(len(items), 'items,', len(TYPES), 'base types')
if __name__ == '__main__': main()
