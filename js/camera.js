/* Takes a full-length photo of you with nobody holding the phone. Prop it up, step back, and it takes the picture
   by itself once it can see you from head to shoes. The video is only looked at on this device and never saved. */
(function (root) {
'use strict';
const { icon } = V, can = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
const wait = ms => new Promise(r => setTimeout(r, ms));
/* where to stand, drawn over the picture */
const OUTLINE = '<svg class="stand" viewBox="0 0 100 200" aria-hidden="true"><path d="M50 8c8 0 12 6 12 14 0 7-3 12-6 15v5c10 2 17 5 20 12l9 44-7 2-11-33 1 32 1 47 1 40H57l-5-62h-4l-5 62H30l1-40 1-47 1-32-11 33-7-2 9-44c3-7 10-10 20-12v-5c-3-3-6-8-6-15 0-8 4-14 12-14Z"/></svg>';
const HELP = { NotAllowedError: 'The camera is turned off for this site. Allow it in your browser settings, or close this and upload a photo.', NotFoundError: 'No camera found on this device. Close this and upload a photo.', NotReadableError: 'Another app is using the camera. Close it and try again.' };

const button = () => can() ? `<button class="btn line" data-do="selfie">${icon('cam')}Take one now</button>` : '';

/* one at a time. Everything here stops when the screen closes. */
let now = null;
function stop(me = now) { if (!me) return; me.over = true; for (const t of me.stream ? me.stream.getTracks() : []) t.stop(); if (me.sound) me.sound.close().catch(() => { }); if (now === me) now = null; }
function screen() {
  let d = document.querySelector('#cam');
  if (!d) { d = document.createElement('dialog'); d.id = 'cam'; d.setAttribute('aria-label', 'Take a photo of yourself'); document.body.append(d); d.addEventListener('close', () => { stop(); d.textContent = ''; }); }
  d.innerHTML = `<video playsinline muted></video>${OUTLINE}<p id="camsay" role="status">Starting the camera</p><b id="camcount" class="num" aria-live="assertive"></b>
<div class="camkeys"><button class="btn line" data-do="camclose">Close</button><button class="btn hot" data-do="camtimer" disabled>Take it in 10 seconds</button><button class="btn line" data-do="camflip" disabled>Flip</button></div>`;
  return d;
}
const say = text => { const p = document.querySelector('#camsay'); if (p && p.textContent !== text) p.textContent = text; };
/* a short tone each second, so you can face away from the screen or use the back camera */
function beep(me, high) {
  try { const a = me.sound, o = a.createOscillator(), g = a.createGain(); o.frequency.value = high ? 1320 : 880; g.gain.setValueAtTime(.18, a.currentTime); g.gain.exponentialRampToValueAtTime(.001, a.currentTime + .18); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + .2); } catch (e) { }
}
function frame(video, max) {
  const k = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight)), c = document.createElement('canvas');
  c.width = Math.round(video.videoWidth * k); c.height = Math.round(video.videoHeight * k);
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  return c;
}
/* what to tell someone who is getting into place, or null when they are */
function advice(body, w, h) {
  if (Body.problem(body, w, h)) return 'Step back until I can see you from head to shoes.';
  const y = L => (L[0].y + L[1].y) / 2, tall = (y(body.points.ankles) - y(body.points.shoulders)) / h;
  return tall < .42 ? 'Come a little closer.' : null;
}
async function aim(me) {
  for (const t of me.stream ? me.stream.getTracks() : []) t.stop();
  const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: me.facing, width: { ideal: 1080 }, height: { ideal: 1920 } } });
  if (me.over) { for (const t of s.getTracks()) t.stop(); return; }
  me.stream = s; me.video.srcObject = s; me.video.classList.toggle('mirror', me.facing === 'user');
  await me.video.play();
}
async function count(me, n) {
  if (me.counting) return;
  me.counting = true;
  const box = document.querySelector('#camcount');
  for (let k = n; k > 0; k--) { if (me.over) return; box.textContent = k; beep(me); await wait(1000); }
  if (me.over) return;
  box.textContent = ''; beep(me, true);
  const c = frame(me.video, 1920), blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .92)), { done } = me;
  document.querySelector('#cam').close();
  if (blob) done(new File([blob], 'me.jpg', { type: 'image/jpeg' }));
}
/* looks at the picture about once a second and says what to change. Twice good in a row, and it counts down. */
async function watch(me) {
  let good = 0, hints = 0;
  while (!me.over && !me.counting) {
    if (!me.video.videoWidth) { await wait(200); continue; }
    let text; const c = frame(me.video, 720);
    try {
      const body = await Body.find(c);
      text = advice(body, c.width, c.height);
      /* arms and turning only matter for the realistic preview, so after a few hints it takes the picture anyway */
      if (!text && hints < 6 && (text = Body.tips(body)[0] || null)) hints++;
    } catch (e) { if (!me.over && !me.counting) say('I cannot check your position here. Line up with the outline and use the timer.'); return; }
    if (me.over || me.counting) return;
    good = text ? 0 : good + 1;
    document.querySelector('#cam').classList.toggle('good', !text);
    say(text || 'Got you. Hold still, arms a little out.');
    if (good >= 2) return count(me, 3);
    await wait(350);
  }
}
async function open(done) {
  stop();
  const d = screen(), me = now = { done, facing: 'user', video: d.querySelector('video'), over: false };
  try { me.sound = new (root.AudioContext || root.webkitAudioContext)(); } catch (e) { }
  d.showModal();
  try { await aim(me); } catch (e) { if (!me.over) say(HELP[e && e.name] || 'The camera did not start. Close this and upload a photo.'); return; }
  if (me.over) return;
  for (const b of d.querySelectorAll('.camkeys :disabled')) b.disabled = false;
  say('Prop the phone up at waist height and step back.');
  watch(me);
}
const actions = app => ({
  selfie() { open(file => app.DO.addMe(file)); },
  camclose() { document.querySelector('#cam').close(); },
  camtimer() { if (now) { say('Step back and face the camera, arms a little out.'); count(now, 10); } },
  async camflip() { if (!now || now.counting) return; now.facing = now.facing === 'user' ? 'environment' : 'user'; try { await aim(now); } catch (e) { say('This device has only one camera.'); now.facing = 'user'; aim(now).catch(() => { }); } },
});
document.addEventListener('visibilitychange', () => { const d = document.querySelector('#cam'); if (document.hidden && d && d.open) d.close(); });
root.Camera = { button, actions, advice, can };
})(self);
