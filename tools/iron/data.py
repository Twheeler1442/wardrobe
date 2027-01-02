"""Training pairs: a garment without and with extra creases, and the creases that were added."""
import numpy as np, cv2, torch
from synth import gb, noise, N; import paint
cv2.setNumThreads(1)
class D(torch.utils.data.Dataset):
    def __init__(s, n, real=.5, seed=0): s.n, s.real, s.seed = n, real, seed; s.B = np.load('bases.npy', mmap_mode='r'); s.W = np.load('bank.npy', mmap_mode='r')
    def __len__(s): return s.n
    def wr(s, r):
        w = np.array(s.W[r.integers(len(s.W))], np.float32); w = np.rot90(w, r.integers(4)); w = w[:, ::-1] if r.random() < .5 else w; z = r.uniform(.75, 1.9)
        if z > 1: n = int(N / z); a, b = r.integers(0, N - n + 1, 2); w = cv2.resize(w[a:a + n, b:b + n].copy(), (N, N), interpolation=cv2.INTER_CUBIC)
        return w.copy()
    def __getitem__(s, k):
        r = np.random.default_rng((s.seed, k)); b = np.array(s.B[r.integers(len(s.B))]); b = b[:, ::-1].copy() if r.random() < .5 else b; m = b[..., 3].astype(np.float32); real = r.random() < s.real
        w = s.wr(r) * r.uniform(.3, 1.35); w = w + s.wr(r) * r.uniform(0, .6) if r.random() < .3 else w; w = np.zeros_like(w) if r.random() < .06 else w
        if real:
            a = np.log(b[..., :3].astype(np.float32) + 8); d = paint.features(r, m) * .8 if r.random() < .75 else 0
            # cloth in the same photo, without and with extra creases and painted details
            x0, x1 = a, a + w[..., None] + d
        else:
            a = np.log(np.exp(hue_base(r)) + 8) * np.ones((N, N, 3), np.float32); a = a + paint.pattern(r) + paint.features(r, m) + paint.weave(r); g = noise(r, N, 70, 70, 0) * r.uniform(0, .12); a = a + g[..., None]; x0, x1 = a, a + w[..., None]
        q = [np.clip(np.exp(v) - 8 + r.standard_normal((N, N, 1)) * r.uniform(0, 3), 0, 255).astype(np.float32) for v in (x0, x1)]; f = r.uniform(.5, 1.15); q = [np.clip(v * f, 0, 255) for v in q]
        if r.random() < .5: j = int(r.integers(55, 95)); q = [cv2.imdecode(cv2.imencode('.jpg', v[..., ::-1], [1, j])[1], 1)[..., ::-1].astype(np.float32) for v in q]
        X = [prep(v, m) for v in q]; n = gb(m, 42); hp = (w - gb(w * m, 42) / np.maximum(n, 1e-3)) * m
        # where the camera sees only black or blown-out white there is no shading left to learn
        return torch.from_numpy(X[1]), torch.from_numpy(X[0]), torch.from_numpy(hp[None].astype(np.float32)), torch.tensor(float(real))
def hue_base(r): L = r.uniform(2.9, 5.45); c = r.normal(0, 1, 3); c -= c.mean(); return np.minimum(L + c * r.uniform(0, .45), 5.5).astype(np.float32)
def prep(v, m):
    """what the phone feeds the model: brightness against the garment's own average, and two colour ratios"""
    L = np.log(v + 8); Y = (L * (.3, .59, .11)).sum(-1); n = max(1, m.sum()); Y0 = (Y * m).sum() / n; rg = L[..., 0] - L[..., 1]; bg = L[..., 2] - L[..., 1]; return np.stack([(Y - Y0) * 2 * m, (rg - (rg * m).sum() / n) * 2 * m, (bg - (bg * m).sum() / n) * 2 * m, m]).astype(np.float32)
if __name__ == '__main__':
    d = D(40, seed=5); import time; t = time.time(); R = []
    for i in range(12): a, b, c, e = d[i]; f = lambda v: np.clip(150 * np.exp(v.numpy() / 2), 0, 255) * a[3].numpy() + 255 * (1 - a[3].numpy()); R.append(np.vstack([f(a[0]), f(b[0]), np.clip(128 + 300 * c[0].numpy(), 0, 255)]))
    print((time.time() - t) / 12); cv2.imwrite('data.png', np.hstack(R).astype(np.uint8)[:, ::1])
