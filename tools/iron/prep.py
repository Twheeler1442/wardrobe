"""python prep.py PHOTOS u2netp.onnx   cuts the garments out of the photo set and draws 3,000 wrinkle maps"""
import sys, glob, os, numpy as np, cv2, multiprocessing as mp
from synth import wrinkles, N
cv2.setNumThreads(1)
def bank(i): return wrinkles(1000 + i).astype(np.float16)
net = None
def base(f):
    global net
    if net is None:
        import onnxruntime as ort; o = ort.SessionOptions(); o.intra_op_num_threads = 1; net = ort.InferenceSession(sys.argv[2], o)
    im = cv2.imread(f)[:, :, ::-1]; h, w = im.shape[:2]
    def P(x): x = cv2.resize(x, (320, 320), interpolation=cv2.INTER_AREA); return net.run(None, {net.get_inputs()[0].name: ((x / max(1, x.max()) - (.485, .456, .406)) / (.229, .224, .225)).transpose(2, 0, 1)[None].astype(np.float32)})[0][0, 0]
    p = cv2.resize(P(im), (w, h)); m = (p > .5).astype(np.uint8); k, l, s, _ = cv2.connectedComponentsWithStats(m)
    if k < 2: return None
    b = 1 + np.argmax(s[1:, 4]); x, y, bw, bh, a = s[b]
    if a < .08 * w * h or x < 2 and x + bw > w - 3: return None
    q = int(.05 * max(bw, bh)) + 2; x0, y0, x1, y1 = max(0, x - q), max(0, y - q), min(w, x + bw + q), min(h, y + bh + q); c = im[y0:y1, x0:x1]; p2 = np.maximum(cv2.resize(P(c), (x1 - x0, y1 - y0)), p[y0:y1, x0:x1]) ; z = (N - 8) / max(c.shape[:2]); c = cv2.resize(c, None, fx=z, fy=z, interpolation=cv2.INTER_AREA if z < 1 else cv2.INTER_CUBIC); p2 = cv2.resize(p2, (c.shape[1], c.shape[0]))
    m = (p2 > .6).astype(np.uint8); m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)); m = cv2.erode(m, np.ones((3, 3), np.uint8)); o = np.zeros((N, N, 4), np.uint8); oy, ox = (N - c.shape[0]) // 2, (N - c.shape[1]) // 2; o[oy:oy + c.shape[0], ox:ox + c.shape[1], :3] = c; o[oy:oy + c.shape[0], ox:ox + c.shape[1], 3] = m; return o if m.mean() > .15 else None
if __name__ == '__main__':
    with mp.Pool(2) as p:
        F = [f for f in sorted(glob.glob(sys.argv[1] + '/**/*.jpg', recursive=True)) if os.path.basename(os.path.dirname(f)) not in ('hat', 'shoes')]; np.random.default_rng(0).shuffle(F); R = [x for x in p.imap(base, F[:2600], 8) if x is not None]; np.save('bases.npy', np.stack(R)); print('bases', len(R), flush=True)
        W = np.zeros((3000, N, N), np.float16)
        for i, x in enumerate(p.imap(bank, range(3000), 16)): W[i] = x
        np.save('bank.npy', W); print('bank', W.std(), flush=True)
