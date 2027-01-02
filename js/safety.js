/* Keeping a closet safe: backups, restoring without losing anything, and the Home Screen step on an iPhone.
   views are markup. actions(app) are what the buttons do. */
(function (root) {
'use strict';

const { esc, icon, sheet } = V;
const REMIND_AFTER = 15, LATER_DAYS = 14, SHARE = icon('up');
const many = (n, one, more = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;
const pieces = n => many(n, 'piece');
const size = bytes => bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(bytes < 1e7 ? 1 : 0)} MB`;
const dayOf = when => {
  const d = new Date(typeof when === 'string' && when.length === 10 ? when + 'T12:00' : when);
  if (Engine.iso(d) === Engine.iso(new Date())) return 'today';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
};

/* ---------- where is it running? ---------- */
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
const onHomeScreen = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
/* On an iPhone the Home Screen app and the browser each keep their own closet, and the browser may clear its own. */
const inTab = () => ios && !onHomeScreen() && Store.where() === 'browser' && !root.claude;
const memo = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } } };

/* ---------- markup ---------- */
const ADD_STEP = `<li><b>Tap Share</b> ${SHARE} in your browser. If you do not see it, tap the three dots first.</li><li><b>Choose Add to Home Screen.</b></li>`;
const homeFirst = () => `<div class="lining homefirst"><div class="band"><div class="in">
  <h1>Put it on your Home Screen first</h1>
  <p class="lead">On an iPhone or iPad, the app on your Home Screen and the one in your browser keep separate closets. The browser can also clear its copy if you do not open this page for a while.</p>
  <ol class="how">${ADD_STEP}<li><b>Open Loadout from your Home Screen</b> and add your clothes there.</li></ol>
  <div class="acts"><button class="btn line" data-do="stayhere">Stay in the browser</button><button class="btn line" data-do="sample">Look around first</button></div>
</div></div></div>`;
const needsHome = A => A.kind === 'mine' && !A.S.items.length && inTab() && !memo.get('loadout.stay');

const note = (ic, text, button) => `<div class="laundry first">${icon(ic)}<p>${text}</p>${button}</div>`;
function notices(A) {
  if (A.kind !== 'mine' || Store.where() !== 'browser') return '';
  const later = +memo.get('loadout.homelater') || 0;
  if (inTab() && Date.now() - later > LATER_DAYS * 864e5) {
    return note('up', 'This closet is only in your browser, which can clear it. Your Home Screen keeps it safe.', '<button class="btn" data-do="movehome">Move it</button>');
  }
  const had = A.S.backed ? A.S.backed.pieces : 0, fresh = A.S.items.length - had;
  if (fresh < REMIND_AFTER || !AI.canFile) return '';
  return note('packed', A.S.backed ? `${pieces(fresh)} added since your last backup` : `${pieces(fresh)} and no backup yet`, '<button class="btn" data-do="backup">Back up</button>');
}

const moveHome = () => sheet('Move to your Home Screen', `<ol class="how">
  <li><b>Save a backup.</b> It has every piece and photo in it.<br><button class="btn hot" data-do="backup" style="margin-top:8px">Save a backup</button></li>
  ${ADD_STEP.replace('<b>Choose Add to Home Screen.</b>', '<b>Choose Add to Home Screen,</b> then open Loadout from there.')}
  <li><b>Restore it there.</b> Tap My closet at the top, then Restore from a backup.</li></ol>
  <button class="btn line wide" data-do="homelater">Not now</button>`);

const keptRow = a => `<div class="row keptrow"><p>${pieces(a.S.items.length)}, put away ${dayOf(a.at)}<br><span class="soft small">Kept until ${dayOf(a.at + 7 * 864e5)}</span></p><button class="btn line push" data-do="bringback" data-v="${a.at}">Bring it back</button></div>`;
function closets(A, kept = []) {
  const mine = A.kind === 'mine', cloud = Store.where() === 'claude', S = A.S;
  const about = !mine ? `You are in the sample closet: ${pieces(S.items.length)} for trying things out. Changes stay in this browser.`
    : `You are in your own closet. Every change saves itself ${cloud ? 'privately to your Claude account, so it is there on any device you sign in on.' : 'in this browser. Clearing the browser deletes it, so save a backup now and then.'}`;
  const last = S.backed ? `Last backup: ${dayOf(S.backed.day)}, ${pieces(S.backed.pieces)}.` : 'No backup yet.';
  return sheet('Your closets', `<p>${about}</p>
  <div class="acts fit"><button class="btn${mine ? '' : ' hot'}" data-do="${mine ? 'close' : 'start'}">${mine ? 'Stay here' : 'Open my closet'}</button><button class="btn line" data-do="${mine ? 'sample' : 'resetsample'}">${mine ? 'Open the sample closet' : 'Reset the sample'}</button></div>
  ${!mine ? '' : `<div><h3>Backup</h3><p class="soft">One file with every piece and photo in it. ${S.items.length ? last : ''}</p>
  <div class="acts fit" style="margin-top:10px">${AI.canFile && S.items.length ? '<button class="btn line" data-do="backup">Save a backup</button>' : ''}<label class="btn line filebtn">Restore from a backup<input type="file" id="restore"></label></div>
  <p id="backmsg" class="note" role="status" hidden></p></div>
  ${kept.length ? `<div><h3>Closets you replaced</h3>${kept.map(keptRow).join('')}</div>` : ''}`}`);
}

const working = (title, text) => sheet(title, `<p class="busy" role="status" id="step">${text}</p>`);
function packed(made, count) {
  const whole = !made.missing.length, got = made.asked - made.missing.length, names = [...new Set(made.missing.map(m => m.piece))];
  const contents = `${pieces(count)} and ${got ? many(got, 'photo') : 'no photos'}, ${size(made.blob.size)}.`;
  return sheet(whole ? 'Ready to save' : `${many(made.missing.length, 'photo')} could not be read`, `${whole ? `<p>${contents} Opened and checked.</p>`
    : `<p><b>${esc(names.slice(0, 6).join(', '))}${names.length > 6 ? ` and ${names.length - 6} more` : ''}.</b> Everything else is in the file: ${contents} Add a new photo to ${names.length === 1 ? 'that piece' : 'those pieces'} and back up again to get them all.</p>`}
  <button class="btn hot wide" data-do="backsave">${whole ? 'Save the file' : 'Save it anyway'}</button>`);
}
const savedFile = () => sheet('Backup saved', `<p>Keep a copy somewhere other than this ${ios || matchMedia('(pointer:coarse)').matches ? 'phone' : 'computer'}, such as cloud storage or an email to yourself.</p><button class="btn hot wide" data-do="close">Done</button>`);

function comparing(A, file, sure) {
  const { missing } = Vault.compare(A.S, file.closet), n = file.closet.items.length, here = A.S.items.length;
  const gone = new Set(file.closet.items.flatMap(Vault.photosOf).filter(id => !file.photo(id))).size;
  const names = missing.slice(0, 5).map(i => i.name).join(', ') + (missing.length > 5 ? ` and ${missing.length - 5} more` : '');
  const top = `<div class="figs restoring"><div><b class="num">${n}</b><span>${n === 1 ? 'piece' : 'pieces'} in the file, saved ${dayOf(file.made)}</span></div><div><b class="num">${here}</b><span>${here === 1 ? 'piece' : 'pieces'} here now</span></div></div>${gone ? `<p class="note">${many(gone, 'photo')} ${gone === 1 ? 'is' : 'are'} missing from this file.</p>` : ''}`;
  if (sure) {
    return sheet('Replace everything?', `${top}<p>The ${pieces(here)} here ${here === 1 ? 'is' : 'are'} put away and the file takes over. You can bring the old closet back for 7 days from My closet.</p>
    <div class="acts"><button class="btn hot" data-do="restoreall" data-v="yes">Replace</button><button class="btn line" data-do="restoreback">Go back</button></div>`);
  }
  return sheet('Restore from a backup', `${top}${missing.length ? `<p><b>Missing here: ${esc(names)}.</b> Adding ${missing.length === 1 ? 'it' : 'them'} changes nothing you already have.</p><button class="btn hot wide" data-do="restoreadd">Add ${missing.length === 1 ? 'the missing piece' : `the ${missing.length} missing pieces`}</button>` : '<p>Every piece in the file is already here.</p>'}
  <button class="btn line wide" data-do="restoreall">Replace everything instead</button>`);
}

/* ---------- actions ---------- */
function actions(app) {
  const { A } = app;
  let made = null, file = null;
  const step = text => { const e = document.querySelector('#step'); if (e) e.textContent = text; };
  const showClosets = async () => {
    app.openSheet(closets(A));
    if (A.kind !== 'mine') return;
    const kept = await Store.asides().catch(() => []);
    if (kept.length && document.querySelector('#backmsg')) app.openSheet(closets(A, kept));
  };
  /* swaps in another closet and redraws everything that looked at the old one */
  const become = async S => {
    A.S = app.heal(S);
    A.gap = A.packed = A.pair = null;
    app.save();
    await Store.flush('mine', A.S);
    app.shut();
    app.go();
  };
  const failed = e => app.openSheet(sheet('Nothing was changed', `<p>${/quota|space|room/i.test(`${e && e.name} ${e && e.message}`) ? 'There is not enough room on this device for those photos.' : 'The photos in that file could not be saved here. Try again.'}</p><button class="btn hot wide" data-do="close">OK</button>`));

  async function readFile(f) {
    const m = document.querySelector('#backmsg');
    m.hidden = false;
    m.textContent = 'Reading the backup';
    try { file = await Store.read(f); } catch (e) { m.textContent = 'That file is not a Loadout backup.'; return; }
    if (A.S.items.length) app.openSheet(comparing(A, file));
    else await replaceAll();
  }
  const copyIn = list => {
    app.openSheet(working('Restoring', 'Copying photos'));
    return Store.bringIn(file, list, (n, of) => step(`Photo ${n} of ${of}`));
  };
  async function replaceAll() {
    const when = new Date(file.made), day = Engine.iso(Number.isNaN(+when) ? new Date() : when), had = A.S.items.length;
    try {
      const items = await copyIn(file.closet.items);
      if (had) await Store.setAside(A.S);
      await become({ ...file.closet, items, backed: { day, pieces: items.length } });
      app.toast(had ? `${pieces(items.length)} restored. The old closet is kept for 7 days.` : `${pieces(items.length)} restored`);
    } catch (e) { failed(e); }
  }

  return {
    closets: showClosets,
    stayhere() { memo.set('loadout.stay', '1'); app.draw(); },
    movehome() { app.openSheet(moveHome()); },
    homelater() { memo.set('loadout.homelater', Date.now()); app.shut(); app.draw(); },

    async backup() {
      app.openSheet(working('Making a backup', 'Packing it up'));
      try {
        made = await Store.backup(A.S, (n, of) => step(`Photo ${n} of ${of}`));
        made.pieces = A.S.items.length;
        app.openSheet(packed(made, made.pieces));
      } catch (e) {
        app.openSheet(sheet('No backup was made', '<p>The file could not be put together on this device. Your closet is untouched.</p><button class="btn hot wide" data-do="backup">Try again</button>'));
      }
    },
    async backsave() {
      const name = `loadout-backup-${Engine.iso(new Date())}.loadout`;
      try {
        /* on an iPhone the share sheet is the way to Files, iCloud or a message */
        const f = ios && navigator.canShare && new File([made.blob], name, { type: made.blob.type });
        if (f && navigator.canShare({ files: [f] })) await navigator.share({ files: [f] });
        else await AI.file(name, made.blob);
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        app.toast('The file was not saved. Try again.');
        return;
      }
      if (!made.missing.length) A.S.backed = { day: Engine.iso(new Date()), pieces: made.pieces };
      app.save();
      app.openSheet(savedFile());
      if (A.tab === 'closet') app.body();
    },

    readFile,
    restoreback() { app.openSheet(comparing(A, file)); },
    async restoreadd() {
      const { missing } = Vault.compare(A.S, file.closet), undo = app.undoable(`${pieces(missing.length)} added`);
      try {
        await become(Vault.addTo(A.S, file.closet, await copyIn(missing)));
        undo();
      } catch (e) { failed(e); }
    },
    async restoreall(d) {
      if (d.v !== 'yes') return app.openSheet(comparing(A, file, true));
      await replaceAll();
    },
    async bringback(d) {
      try {
        if (A.S.items.length) await Store.setAside(A.S);
        const S = await Store.takeAside(+d.v);
        if (!S) return app.toast('That closet is no longer kept.');
        await become(S);
        app.toast(`${pieces(S.items.length)} back in your closet`);
      } catch (e) { failed(e); }
    },
  };
}

root.Safety = { ios, inTab, needsHome, homeFirst, notices, actions };
})(self);
