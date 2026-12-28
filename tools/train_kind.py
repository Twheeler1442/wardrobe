"""Trains the small garment-type guesser in ml/kind.json.

    git clone https://github.com/alexeygrigorev/clothing-dataset-small photos
    pip install numpy opencv-python onnxruntime scikit-learn
    python tools/train_kind.py photos u2netp.onnx

It never sees the raw photo. It gets what js/studio.js can work out on a phone: the garment's outline
(24 x 24), its inner edges (12 x 12, twice), its proportions and its middle colour. u2netp.onnx is the
original file from https://github.com/danielgatis/rembg/releases (v0.0.0).
"""
import base64, glob, json, os, sys
import cv2, numpy as np, onnxruntime as ort
from sklearn.model_selection import StratifiedKFold
from sklearn.neural_network import MLPClassifier

root, model = sys.argv[1], sys.argv[2]
NAME = {'t-shirt': 'tee', 'undershirt': 'tank', 'outwear': 'jacket', 'hat': 'cap'}
SKIP = {'dress', 'skirt'}
net = ort.InferenceSession(model)
inp, out = net.get_inputs()[0].name, net.get_outputs()[0].name
MEAN, STD = np.array((.485, .456, .406)), np.array((.229, .224, .225))


def features(path):
    im = cv2.imread(path)[:, :, ::-1]
    x = cv2.resize(im, (320, 320), interpolation=cv2.INTER_AREA)
    p = net.run([out], {inp: ((x / max(x.max(), 1) - MEAN) / STD).transpose(2, 0, 1)[None].astype(np.float32)})[0][0, 0]
    m = (p > .6).astype(np.uint8)
    lab = cv2.cvtColor(x.astype(np.float32) / 255, cv2.COLOR_RGB2LAB)[cv2.erode(m, np.ones((9, 9))) > 0]
    ys, xs = np.where(cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5))) > 0)
    if len(xs) < 200 or len(lab) < 200:
        return None
    h, w = im.shape[:2]
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    g = cv2.cvtColor(x, cv2.COLOR_RGB2GRAY).astype(np.float32) / 255
    small = lambda a, n: cv2.resize(a[y0:y1, x0:x1], (n, n), interpolation=cv2.INTER_AREA).ravel()
    edge = lambda dx, dy: np.minimum(small(np.abs(cv2.Sobel(g, cv2.CV_32F, dx, dy)), 12), 1)
    med = np.median(lab, 0) / (100, 60, 60)
    return np.concatenate([[np.log((x1 - x0) * w / ((y1 - y0) * h))], small(p, 24), edge(1, 0), edge(0, 1), med]).astype(np.float32)


X, y = [], []
for f in sorted(glob.glob(os.path.join(root, '**', '*.jpg'), recursive=True)):
    c = os.path.basename(os.path.dirname(f))
    v = None if c in SKIP else features(f)
    if v is not None:
        X.append(v); y.append(NAME.get(c, c))
X, y = np.array(X), np.array(y)
C = sorted(set(y)); mu, sd = X.mean(0), X.std(0) + .05


def norm(x, mirrored=False):
    if mirrored:
        flip = lambda a, n: a.reshape(-1, n, n)[:, :, ::-1].reshape(-1, n * n)
        x = np.hstack([x[:, :1], flip(x[:, 1:577], 24), flip(x[:, 577:721], 12), flip(x[:, 721:865], 12), x[:, 865:]])
    return (x - mu) / sd


def fit(ids):
    m = MLPClassifier((40,), alpha=3, learning_rate_init=1.2e-3, max_iter=60, early_stopping=True, random_state=1)
    return m.fit(np.vstack([norm(X[ids]), norm(X[ids], True)]), np.concatenate([y[ids], y[ids]]))


P = np.zeros((len(y), len(C)))
for tr, te in StratifiedKFold(5, shuffle=True, random_state=2).split(X, y):
    P[te] = fit(tr).predict_proba(norm(X[te]))
guess = np.array(C)[P.argmax(1)]; sure = P.max(1) > .8
print(f'{len(y)} photos, 5-fold: first guess {np.mean(guess == y):.1%}, in the top three '
      f'{np.mean([t in np.array(C)[np.argsort(-q)[:3]] for t, q in zip(y, P)]):.1%}, '
      f'when sure ({sure.mean():.0%} of photos) {np.mean(guess[sure] == y[sure]):.1%}')

m = fit(np.arange(len(y)))
pack = lambda a: (base64.b64encode(np.round(a / (np.abs(a).max() / 127)).astype(np.int8).tobytes()).decode(), float(np.abs(a).max() / 127))
json.dump(dict(c=C, h=40, mu=pack(mu), sd=pack(sd), w1=pack(m.coefs_[0]), b1=pack(m.intercepts_[0]), w2=pack(m.coefs_[1]), b2=pack(m.intercepts_[1])),
          open(os.path.join(os.path.dirname(__file__), '..', 'ml', 'kind.json'), 'w'))
