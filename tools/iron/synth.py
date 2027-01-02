"""Synthetic wrinkles: height fields lit from the side, as log-brightness maps (0 = no change)."""
import numpy as np, cv2
N = 320
def gb(a, s):
    if s < 7: return cv2.GaussianBlur(a, (0, 0), max(.3, s), borderType=cv2.BORDER_REFLECT)
    k = int(s // 3.5); h, w = a.shape[:2]; t = cv2.resize(a, (max(4, round(w / k)), max(4, round(h / k))), interpolation=cv2.INTER_AREA); return cv2.resize(cv2.GaussianBlur(t, (0, 0), s / k, borderType=cv2.BORDER_REFLECT), (w, h), interpolation=cv2.INTER_LINEAR)

def noise(r, n, sx, sy, ang):
    a = r.standard_normal((n, n)).astype(np.float32); m = cv2.getRotationMatrix2D((n / 2, n / 2), ang, 1)
    if min(sx, sy) > 14: k = int(min(sx, sy) // 4); q = n // k + 2; t = cv2.GaussianBlur(a[:q, :q].copy(), (0, 0), sigmaX=sx / k, sigmaY=sy / k); a = cv2.resize(t, (n, n), interpolation=cv2.INTER_CUBIC)
    else: a = cv2.GaussianBlur(a, (0, 0), sigmaX=max(.5, sx), sigmaY=max(.5, sy))
    a = cv2.warpAffine(a, m, (n, n), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    return a / (a.std() + 1e-6)

def warp(a, r, amp, s):
    n = a.shape[0]; dx, dy = (gb(r.standard_normal((n, n)).astype(np.float32), s) for _ in 'xy'); dx *= amp / (dx.std() + 1e-6); dy *= amp / (dy.std() + 1e-6)
    x, y = np.meshgrid(np.arange(n, dtype=np.float32), np.arange(n, dtype=np.float32)); return cv2.remap(a, x + dx, y + dy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)

def folds(r, n):
    """long curved ridges, mostly running one or two ways"""
    h = np.zeros((n, n), np.float32); base = r.uniform(0, np.pi); two = r.random() < .5
    for w in (1.3, 2.2, 3.8, 6.5, 11):
        k = r.poisson({1.3: 7, 2.2: 9, 3.8: 9, 6.5: 6, 11: 4}[w] * r.uniform(.3, 1.6)); lay = np.zeros((n, n), np.float32)
        for _ in range(k):
            a = base + r.normal(0, .35) + (np.pi / 2 if two and r.random() < .35 else 0); L = r.uniform(5, 26) * w ** .75 + 12; c = r.normal(0, .9) / L; x, y = r.uniform(0, n, 2); s = int(L / 2) + 4; P = []
            for t in range(s): P.append((x, y)); x += 2 * np.cos(a); y += 2 * np.sin(a); a += c * 2
            A = r.uniform(.35, 1) * (1 if r.random() < .65 else -1)
            for t in range(s - 1):
                q = np.sin(np.pi * (t + .5) / (s - 1)) ** .7 * A; p0, p1 = P[t], P[t + 1]; cv2.line(lay, (int(p0[0] * 16), int(p0[1] * 16)), (int(p1[0] * 16), int(p1[1] * 16)), float(q), 1 if w < 3 else 2, cv2.LINE_8, 4)
        sharp = r.uniform(.15, .8); h += w * (gb(lay, w) * w * (1 - sharp) * 2.2 + gb(lay, w * .45) * w * .45 * sharp * 2.2)
    return h

def crumple(r, n):
    """flat facets that meet in sharp creases, like a shirt from the bottom of the basket"""
    k = int(r.integers(14, 90)); pts = r.uniform(-20, n + 20, (k, 2)).astype(np.float32); g = r.normal(0, 1, (k, 2)).astype(np.float32); x, y = np.meshgrid(np.arange(n, dtype=np.float32), np.arange(n, dtype=np.float32)); x2 = x + gb(r.standard_normal((n, n)).astype(np.float32), 9) * 90; y2 = y + gb(r.standard_normal((n, n)).astype(np.float32), 9) * 90
    d = np.stack([(x2 - p[0]) ** 2 + (y2 - p[1]) ** 2 for p in pts]); i = np.argmin(d, 0); h = ((x2 - pts[i, 0]) * g[i, 0] + (y2 - pts[i, 1]) * g[i, 1]); d1 = np.sqrt(np.partition(d, 1, 0)[:2]); ridge = np.exp(-(d1[1] - d1[0]) / r.uniform(2, 6))
    return gb(h * .12 + ridge * r.uniform(1, 4) * np.sign(r.normal()), r.uniform(.7, 2))

def pressed(r, n):
    """straight fold lines from being stored folded"""
    h = np.zeros((n, n), np.float32); x, y = np.meshgrid(np.arange(n, dtype=np.float32), np.arange(n, dtype=np.float32))
    for _ in range(int(r.integers(1, 5))):
        v = r.random() < .5; c = r.uniform(.12, .88) * n; t = r.normal(0, .03); d = (x if v else y) - c - t * (y if v else x); w = r.uniform(.8, 2.4); h += r.normal(0, 1) * (np.abs(d) * r.uniform(.05, .3) + np.exp(-np.abs(d) / w) * w * r.uniform(.5, 2)) * np.clip(noise(r, n, 60, 60, 0) * .4 + .8, 0, 1.4)
    return h

def light(h, r):
    gx = cv2.Sobel(h, cv2.CV_32F, 1, 0, ksize=3) / 8; gy = cv2.Sobel(h, cv2.CV_32F, 0, 1, ksize=3) / 8; a = r.uniform(0, 2 * np.pi); e = r.uniform(.45, 1.1); z = np.sqrt(1 + gx * gx + gy * gy); L = (np.sin(e) - np.cos(e) * (gx * np.cos(a) + gy * np.sin(a))) / z
    amb = r.uniform(.25, .65); s = amb + (1 - amb) * np.clip(L, 0, None) / np.sin(e); ao = np.clip(gb(h, 4) - h, 0, None); s *= np.exp(-ao * r.uniform(0, .35)); return np.log(np.clip(s, .12, 4))

def wrinkles(seed, n=N):
    r = np.random.default_rng(seed); parts = [(folds, 1.0, .9), (crumple, .9, .5), (pressed, .8, .28)]; h = np.zeros((n, n), np.float32)
    for f, a, p in parts:
        if r.random() < p: q = warp(f(r, n), r, r.uniform(1, 9), r.uniform(8, 30)) if f is not pressed else f(r, n); q = q.astype(np.float32); g = np.hypot(cv2.Sobel(q, cv2.CV_32F, 1, 0), cv2.Sobel(q, cv2.CV_32F, 0, 1)) / 8; h += q / (np.sqrt((g ** 2).mean()) + 1e-6) * a * r.uniform(.4, 1)
    s1 = r.uniform(5, 16); q = noise(r, n, s1, s1 * r.uniform(1, 4.5), r.uniform(0, 180)); q = np.abs(q) if r.random() < .5 else q; g = np.hypot(cv2.Sobel(q, cv2.CV_32F, 1, 0), cv2.Sobel(q, cv2.CV_32F, 0, 1)) / 8; h += q / (np.sqrt((g ** 2).mean()) + 1e-6) * r.uniform(.1, .9)
    if r.random() < .75: h *= np.clip(noise(r, n, 45, 45, 0) * .45 + .75, .1, 1.7)          # some areas are flatter than others
    g = np.hypot(cv2.Sobel(h, cv2.CV_32F, 1, 0), cv2.Sobel(h, cv2.CV_32F, 0, 1)) / 8; h = h.astype(np.float32); h *= r.uniform(.1, .75) / (np.sqrt((g ** 2).mean()) + 1e-6); s = light(h, r); return (s - s.mean()).astype(np.float32)

if __name__ == '__main__':
    import time; t = time.time(); o = np.hstack([np.vstack([np.exp(wrinkles(i * 7 + j)) for j in range(3)]) for i in range(6)]); print((time.time() - t) / 18); cv2.imwrite('wrinkles.png', np.clip(o * 165, 0, 255))
