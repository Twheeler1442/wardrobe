/* Finds your joints in a full-length photo, on this device. Nothing is uploaded.
   The model is the light version of MediaPipe Pose. It looks three times: once at the whole photo, then twice
   more with the person filling the frame. For the realistic preview a second model, MediaPipe's multiclass selfie
   segmenter, tells hair, face, skin and clothes apart. */
(function (root) {
'use strict';

const N = 256, NOSE = 0, EARS = [7, 8], SHOULDERS = [12, 11], HIPS = [24, 23], ANKLES = [28, 27];
const ELBOWS = [14, 13], WRISTS = [16, 15], KNEES = [26, 25], FINGERS = [[20, 18], [19, 17]];
const middle = ([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const sigmoid = v => 1 / (1 + Math.exp(-v));
/* from the middle of the shoulders, down the back and the legs, a body 180 cm tall measures this much */
const SPAN = 135.5;
const scaleOf = P => {
  const S = middle(P.shoulders), H = middle(P.hips), A = middle(P.ankles);
  return (apart(S, H) + apart(H, A)) / SPAN;
};

/* the square to look at next: centred on the person, a bit bigger than they are */
function frame(points, hipX) {
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { x: (hipX + (l + r) / 2) / 2, y: (t + b) / 2, size: Math.max(r - l, b - t) * 1.28 };
}

/* what is wrong with the photo, in words, or null when it will do */
const WHOLE = 'I could not see one whole person from head to shoes. Try a full-length photo in good light.';
function problem(body, w, h) {
  /* present: is anyone there at all? seen: how clearly the least visible of the six points shows */
  if (body.present < .6 || body.seen < .35) return WHOLE;
  const S = middle(body.points.shoulders), H = middle(body.points.hips), A = middle(body.points.ankles);
  if (Math.abs(A.x - S.x) > Math.abs(A.y - S.y) || A.y < S.y) return 'That photo is on its side. Use one taken upright.';
  if (A.y > h * 1.01 || S.y < 0) return WHOLE;
  if (apart(H, A) < apart(S, H) * .95) return 'It looks like you are sitting or crouching. Use a photo of you standing straight.';
  return null;
}

/* What to change before the realistic preview can be made, one plain sentence each, most useful first. None of this
   stops the instant view. A photo saved by an older version has no arms in it at all, which is not the photo's fault. */
function tips(body, light) {
  const { shoulders, hips, arms } = body.points, cm = scaleOf(body.points), S = middle(shoulders), H = middle(hips), say = [];
  if (!arms) return ['LOOK'];
  const half = apart(...shoulders) / 2, hidden = arms.filter(a => a.seen < .5).length;
  if (half / cm < 12) say.push('You are turned to the side. Face the camera straight on.');
  if (hidden) say.push(hidden > 1 ? 'I can\'t see your hands. Let both arms hang a little away from your sides, hands out of your pockets.' : 'I can\'t see one of your hands. Let both arms hang a little away from your sides, hands out of your pockets.');
  else if (arms.some(a => a.wrist.y < a.elbow.y - 2 * cm)) say.push('Your arms are raised. Let them hang at your sides.');
  else if (arms.some(a => Math.abs(a.wrist.x - (S.x + H.x) / 2) < half * .62 && a.wrist.y > S.y + 12 * cm && a.wrist.y < H.y + 12 * cm)) say.push('An arm is in front of your body. Let both arms hang at your sides.');
  if (Math.abs(shoulders[1].y - shoulders[0].y) > apart(...shoulders) * .32) say.push('You are leaning. Stand up straight.');
  if (cm < 2) say.push('You are small in this photo. Move closer, or crop it to just you.');
  if (light !== undefined && light < 42) say.push('The photo is very dark. Take it facing a window or a lamp.');
  return say;
}

/* ---------- the model ---------- */
function make(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
async function look(photo, { x, y, size }) {
  const c = make(N, N), g = c.getContext('2d', { willReadFrequently: true }), k = N / size, left = x - size / 2, top = y - size / 2;
  g.fillStyle = '#777';
  g.fillRect(0, 0, N, N);
  g.imageSmoothingQuality = 'high';
  g.drawImage(photo, -left * k, -top * k, photo.width * k, photo.height * k);
  const rgba = g.getImageData(0, 0, N, N).data, out = await Studio.ask({ pose: rgba }, 90000, [rgba.buffer]);
  const points = Array.from({ length: 33 }, (_, i) => ({ x: left + out.p[i * 5] / k, y: top + out.p[i * 5 + 1] / k, seen: sigmoid(out.p[i * 5 + 3]) }));
  return { points, outline: out.outline, present: out.present, left, top, size };
}
/* hair, face, skin and clothes, looked at twice: all of you, then your top half up close.
   Each look is a square of the photo and, for each of its pixels, six likelihoods in the order of KINDS. */
const KINDS = ['background', 'hair', 'skin', 'face', 'clothes', 'other'];
async function parts(photo, body) {
  const P = body.points, cm = scaleOf(P), S = middle(P.shoulders), H = middle(P.hips), A = middle(P.ankles), looks = [];
  const all = [...P.shoulders, ...P.hips, ...P.ankles, ...(P.arms || []).flatMap(a => [a.elbow, a.wrist])], xs = all.map(p => p.x), cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const top = S.y - 42 * cm, foot = A.y + 14 * cm, tall = Math.max(foot - top, (Math.max(...xs) - Math.min(...xs)) + 30 * cm), near = Math.max(H.y + 22 * cm - top, (Math.max(...xs) - Math.min(...xs)) + 26 * cm);
  for (const { x, y, size } of [{ x: cx, y: (top + foot) / 2, size: tall }, { x: cx, y: top + near / 2, size: near }]) {
    const c = make(N, N), g = c.getContext('2d', { willReadFrequently: true }), k = N / size, left = x - size / 2, up = y - size / 2;
    g.fillStyle = '#777';
    g.fillRect(0, 0, N, N);
    g.imageSmoothingQuality = 'high';
    g.drawImage(photo, -left * k, -up * k, photo.width * k, photo.height * k);
    const rgba = g.getImageData(0, 0, N, N).data;
    looks.push({ kinds: (await Studio.ask({ parts: rgba }, 90000, [rgba.buffer])).kinds, left, top: up, size });
  }
  return looks;
}
async function find(photo) {
  const { width: w, height: h } = photo;
  let r = await look(photo, { x: w / 2, y: h / 2, size: Math.max(w, h) * 1.05 });
  for (let n = 0; n < 2; n++) r = await look(photo, frame(r.points, middle(HIPS.map(i => r.points[i])).x));
  const at = i => ({ x: r.points[i].x, y: r.points[i].y });
  /* how likely each pixel is part of the person, as a soft-edged mask */
  const mask = Uint8Array.from(r.outline, v => { const a = Math.min(1, Math.max(0, (sigmoid(v) - .35) / .4)); return 255 * a * a * (3 - 2 * a); });
  return {
    points: {
      shoulders: SHOULDERS.map(at), hips: HIPS.map(at), ankles: ANKLES.map(at), knees: KNEES.map(at),
      /* each arm keeps how clearly it was seen, so a guess is never taken for a fact */
      arms: [0, 1].map(i => ({ elbow: at(ELBOWS[i]), wrist: at(WRISTS[i]), hand: middle(FINGERS[i].map(at)), seen: Math.min(r.points[ELBOWS[i]].seen, r.points[WRISTS[i]].seen) })),
    },
    face: [NOSE, ...EARS].map(at),
    seen: Math.min(...[...SHOULDERS, ...HIPS, ...ANKLES].map(i => r.points[i].seen)),
    present: r.present,
    mask: { alpha: mask, left: r.left, top: r.top, size: r.size },
  };
}

/* how broad you are, from the outline the finder drew, so clothes sit on you and not on an average person.
   Works for photos saved by older versions too: they kept the outline. */
function size({ points, mask }) {
  const k = N / mask.size;
  try { return Drape.sizeUp(points, (x, y) => { const a = Math.round((x - mask.left) * k), b = Math.round((y - mask.top) * k); return a >= 0 && b >= 0 && a < N && b < N && mask.alpha[b * N + a] > 128; }); } catch (e) { return null; }
}

/* ---------- your head, lifted out of the photo ---------- */
function maskOf({ alpha }) {
  const c = make(N, N), g = c.getContext('2d'), I = g.createImageData(N, N);
  for (let i = 0; i < alpha.length; i++) I.data[i * 4 + 3] = alpha[i];
  g.putImageData(I, 0, 0);
  return c;
}
/* c: the picture. cm: its pixels per centimetre. neck: where the middle of the neck is in it */
function head(photo, body) {
  const { points, face: [nose, ear1, ear2], mask } = body, cm = scaleOf(points), S = middle(points.shoulders);
  const faceX = (ear1.x + ear2.x + nose.x) / 3, top = Math.max(0, S.y - 42 * cm), left = faceX - 17 * cm, w = 34 * cm, h = S.y - top + cm;
  const k = Math.min(3, 420 / w), u = cm * k, c = make(w * k, h * k), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(photo, left, top, w, h, 0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(maskOf(mask), (mask.left - left) * k, (mask.top - top) * k, mask.size * k, mask.size * k);

  /* keep the head and neck, not the shoulders and collar: the shape narrows toward the bottom. It is drawn small
     and stretched, which gives it a soft edge. */
  const chin = (nose.y + (S.y - nose.y) * .42 - top) * k, neck = (S.x * .5 + faceX * .5 - left) * k, mid = (faceX - left) * k, z = 1 / (.7 * u);
  const shape = make(c.width * z, c.height * z), q = shape.getContext('2d');
  q.scale(shape.width / c.width, shape.height / c.height);
  q.beginPath();
  q.moveTo(mid - 16 * u, 0);
  q.lineTo(mid + 16 * u, 0);
  q.lineTo(mid + 13 * u, chin * .8);
  q.quadraticCurveTo(mid + 10 * u, chin, neck + 6.2 * u, chin + 2 * u);
  q.lineTo(neck + 6.2 * u, c.height);
  q.lineTo(neck - 6.2 * u, c.height);
  q.lineTo(neck - 6.2 * u, chin + 2 * u);
  q.quadraticCurveTo(mid - 10 * u, chin, mid - 13 * u, chin * .8);
  q.closePath();
  q.fill();
  g.drawImage(shape, 0, 0, c.width, c.height);

  const fade = g.createLinearGradient(0, c.height - 4.5 * u, 0, c.height);
  fade.addColorStop(0, '#000');
  fade.addColorStop(1, 'transparent');
  g.fillStyle = fade;
  g.fillRect(0, 0, c.width, c.height);
  return { c, cm: u, neck };
}

const Body = { find, head, problem, frame, tips, parts, size, KINDS };
if (typeof module !== 'undefined' && module.exports) module.exports = Body;
root.Body = Body;
})(typeof self !== 'undefined' ? self : globalThis);
