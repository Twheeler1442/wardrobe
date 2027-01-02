"""Things that belong to a garment and must survive ironing: prints, stripes, seams, pockets, buttons, knits."""
import numpy as np, cv2
from synth import gb, noise, N
def line(shape, pts, w, closed=False): m = np.zeros(shape, np.float32); cv2.polylines(m, [np.int32(np.array(pts) * 16)], closed, 1., max(1, int(w)), cv2.LINE_8, 4); return m
def grid(): return np.meshgrid(np.arange(N, dtype=np.float32), np.arange(N, dtype=np.float32))
def hue(r, lo=.1, hi=1.4): c = r.normal(0, 1, 3); c -= c.mean(); return (r.uniform(-hi, hi) + c * r.uniform(0, .5)).astype(np.float32)
def seam(r, pts, closed=False):
    s = (N, N); w = r.uniform(.5, 1.1); a = line(s, pts, 1, closed); o = -gb(a, w) * r.uniform(.25, 1.3)
    q = np.array(pts, float); t = np.roll(q, -1, 0) - q; t = np.stack([-t[:, 1], t[:, 0]], 1); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-6
    if r.random() < .7: o += gb(line(s, q + t * r.uniform(1.5, 3), 1, closed), .7) * r.uniform(-.5, .7)
    if r.random() < .6:                                          # a row of stitches
        b = line(s, q + t * r.uniform(2, 5), 1, closed); x, y = grid(); o += b * (np.sin((x + y) * r.uniform(1.2, 2.5)) > 0) * r.uniform(-.5, .5)
    if r.random() < .5: o += gb(a, r.uniform(2, 4)) * r.uniform(-.6, .3)   # the soft shadow beside a thick seam
    return o[..., None] * np.ones(3, np.float32)
def features(r, mask):
    """log-colour layer added on top of cloth"""
    o = np.zeros((N, N, 3), np.float32); x, y = grid(); ys, xs = np.where(mask > 0); x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max(); w, h = x1 - x0, y1 - y0; cx = (x0 + x1) / 2; P = lambda a, b: (x0 + a * w, y0 + b * h)
    if r.random() < .6:                                          # front opening with buttons
        c = .5 + r.normal(0, .04); d = r.uniform(.02, .05); top, bot = r.uniform(0, .1), r.uniform(.5, 1); bend = r.normal(0, .02)
        for e in ((-d, d) if r.random() < .8 else (0,)): o += seam(r, [P(c + e + bend * t * (1 - t) * 4, top + (bot - top) * t) for t in np.linspace(0, 1, 9)])
        if r.random() < .8:
            col = hue(r, .2, 1.2); n = int(r.integers(2, 9)); q = r.uniform(1.6, 3.6)
            for t in np.linspace(.06, .95, n): bx, by = P(c + bend * t * (1 - t) * 4, top + (bot - top) * t); m = np.clip(q - np.hypot(x - bx, y - by) + .5, 0, 1); rim = np.clip(1 - np.abs(np.hypot(x - bx, y - by) - q), 0, 1); o += m[..., None] * col - rim[..., None] * r.uniform(.1, .6)
    for _ in range(r.integers(0, 3)):                            # pockets
        a, b = r.uniform(.1, .75), r.uniform(.12, .75); pw, ph = r.uniform(.1, .24), r.uniform(.07, .22); k = r.uniform(0, .05); q = [P(a, b), P(a + pw, b), P(a + pw, b + ph * .8), P(a + pw / 2, b + ph + k), P(a, b + ph * .8)]; o += seam(r, q, True)
        if r.random() < .4: o += seam(r, [P(a, b + .03), P(a + pw, b + .03)])
    for _ in range(r.integers(1, 6)):                            # other seams
        a = r.uniform(0, 1, 2); ang = r.choice([0, np.pi / 2, r.uniform(0, np.pi)]) + r.normal(0, .08); L = r.uniform(.2, 1); c = r.normal(0, .8); q = []; p = np.array(P(*a)); T = 12
        for i in range(T): q.append(p.copy()); p = p + np.array([np.cos(ang), np.sin(ang)]) * L * max(w, h) / T; ang += c / T
        o += seam(r, q)
    if r.random() < .5:                                          # collar and neck hole
        d = r.uniform(.06, .16); q = [P(.5 + np.sin(t) * d, r.uniform(.0, .02) + (1 - np.cos(t)) * d * .5) for t in np.linspace(-1.6, 1.6, 15)]; o += seam(r, q); m = np.zeros((N, N), np.float32); cv2.fillPoly(m, [np.int32(q)], 1.); o += gb(m, .7)[..., None] * (hue(r, .2, .8))
    if r.random() < .45:                                         # ribbing at a hem or cuff
        v = r.random() < .5; t = r.uniform(.03, .1); e = y > y1 - t * h if v else y < y0 + t * h; o += (np.sin(x * r.uniform(1.2, 2.6)) * e * r.uniform(.05, .35))[..., None]
        o += seam(r, [P(0, 1 - t if v else t), P(1, 1 - t if v else t)])
    if r.random() < .4:                                          # a print or logo
        m = np.zeros((N, N), np.uint8); a, b = P(r.uniform(.25, .7), r.uniform(.15, .6)); k = r.random()
        if k < .45: cv2.putText(m, ''.join(r.choice(list('ABCDEFGHKMNORSTUVXYZ0123456789'), int(r.integers(2, 9)))), (int(a - 40), int(b)), int(r.choice([0, 1, 2, 3, 4])), r.uniform(.3, 1.6), 255, int(r.integers(1, 5)), cv2.LINE_8)
        elif k < .75: cv2.fillPoly(m, [np.int32([(a + np.cos(t) * r.uniform(4, 42), b + np.sin(t) * r.uniform(4, 42)) for t in np.sort(r.uniform(0, 6.28, int(r.integers(3, 11))))])], 255)
        else:
            for _ in range(int(r.integers(2, 7))): cv2.circle(m, (int(a + r.normal(0, 22)), int(b + r.normal(0, 22))), int(r.integers(2, 20)), int(r.uniform(80, 255)), -1 if r.random() < .6 else int(r.integers(1, 4)))
        o += gb(m.astype(np.float32) / 255, .6)[..., None] * hue(r, .3, 1.5)
    return o
def pattern(r):
    x, y = grid(); o = np.zeros((N, N, 3), np.float32); k = r.random(); a = r.normal(0, .12) + (np.pi / 2 if r.random() < .5 else 0); u = x * np.cos(a) + y * np.sin(a); v = -x * np.sin(a) + y * np.cos(a); b = noise(r, N, 35, 35, 0) * r.uniform(0, 5); u = u + b; v = v + noise(r, N, 35, 35, 0) * r.uniform(0, 5)
    sq = lambda t, p, d: np.clip((np.abs((t / p + 50) % 1 - .5) * 2 - (1 - d)) * p * .6, 0, 1)
    if k < .22: p = r.uniform(3, 30); o += sq(u, p, r.uniform(.2, .6))[..., None] * hue(r, .1, 1.1)
    elif k < .42:
        for _ in range(int(r.integers(1, 4))): p = r.uniform(7, 44); d = r.uniform(.08, .6); c = hue(r, .1, .7); q = r.uniform(0, 30); o += (sq(u + q, p, d)[..., None] + sq(v + q, p, d)[..., None]) * c
    elif k < .52: p = r.uniform(5, 18); q = r.uniform(.8, p * .3); o += np.clip(q - np.hypot((u + 500) % p - p / 2, (v + 500) % p - p / 2) + .5, 0, 1)[..., None] * hue(r, .2, 1)
    elif k < .64:                                                # cable and ribbed knits
        p = r.uniform(4, 16); z = np.sin(u / p * 6.28 + np.sin(v / r.uniform(6, 20) * 6.28) * r.uniform(0, 1.8)); o += (z * r.uniform(.04, .22))[..., None]
    elif k < .7:
        for _ in range(3): o += (noise(r, N, 8, 12, r.uniform(0, 180)) > r.uniform(.1, .9))[..., None] * hue(r, .1, .6)
    return o
def weave(r):
    o = r.standard_normal((N, N)).astype(np.float32) * r.uniform(.0, .05); 
    if r.random() < .5: o += noise(r, N, r.uniform(.4, .8), r.uniform(1, 5), r.choice([0, 90]) + r.normal(0, 4)) * r.uniform(.01, .13)
    return o[..., None] * np.ones(3, np.float32)
