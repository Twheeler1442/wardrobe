/* Everything that talks to Claude or the outside world. Each call has a plain fallback,
   so the app still works on GitHub Pages or offline. */
(function (root) {
'use strict';
let ask = null, mcp = null, dl = null, lim = null, ready; const E = Engine;
const init = () => ready = ready || (async () => { const c = root.claude; if (!c || !c.use) return; try { ask = await c.use('sample'); if (ask) lim = await ask.limits().catch(() => null); } catch (e) { } try { mcp = await c.use('mcp'); } catch (e) { } try { dl = await c.use('downloads'); } catch (e) { } })();
const can = { get text() { return !!ask; }, get photos() { return !!(ask && lim && lim.images); }, get search() { return !!(ask && lim && lim.webSearch); }, get calendar() { return !!mcp; }, get batch() { return Math.max(1, Math.min(8, lim && lim.images && lim.images.maxCount || 4)); } };
const SAY = { not_granted: 'Claude access was declined for this page.', rate_limited: 'Claude is busy or at your usage limit. Try again in a bit.', sampling_disabled: 'Claude is not available on this account.', image_rejected: 'That photo could not be read. Try a JPEG or PNG.', invalid_json: 'Claude gave an unreadable answer. Try again.' };
const why = e => SAY[e && e.code] || 'Could not reach Claude. Try again.', off = e => { if (e && ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled'].includes(e.code)) ask = null; };
const TYPE_LIST = Object.entries(E.TYPES).map(([k, t]) => `${k} (${t.label})`).join(', '), hex = v => /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null, num = (v, a, b) => Number.isFinite(+v) && v !== null && v !== '' ? Math.min(b, Math.max(a, +v)) : null;

const str = (v, n = 60) => typeof v === 'string' && v.trim() && !/^(null|unknown|n\/?a|none)$/i.test(v.trim()) ? v.trim().slice(0, n) : undefined;
const FIELDS = `"image": which picture, counting from 1,
"name": short plain name such as "Tan corduroy jacket", brand only if you can read it,
"type": one of ${Object.keys(E.TYPES).join('|')},
"color": main fabric color as #rrggbb as it would look in neutral daylight, correcting for shadow and warm bulbs,
"color2": second color as #rrggbb or null, "pattern": "solid"|"stripe"|"plaid"|"heather"|"camo",
"box": [x, y, width, height] of the whole garment as fractions of that picture from the top left,
"turn": how many degrees clockwise to turn the picture so the garment is upright with its collar or waistband at the top: 0, 90, 180 or 270,
"view": "full" if nearly all of it is visible, "partial" if a good part is hidden, "edge" if you only see it side-on,
"brand": text you can actually read or null, "size": only if readable or null, "fabric": best guess such as "Cotton twill", "fit": such as "Slim" or null,
"note": one plain sentence with the details that set it apart, such as pockets, collar, buttons, fading,
"sure": {"type": 0 to 1, "color": 0 to 1, "fabric": 0 to 1}`;
/* photos or video frames -> garments with tags, a box, and how sure Claude is.
   known: names already found, so later frames of the same video do not repeat them */
async function tag(blobs, video = false, known = []) {
  const n = blobs.length, r = await ask.json(`${video ? `These ${n} pictures are frames, in order, from one slow video of someone's closet. The same garment usually shows up in several frames. List each garment ONCE, using the frame where it is most complete and sharp.${known.length ? ` These were already found in earlier frames, so leave them out: ${JSON.stringify(known.slice(-60))}.` : ''} Include pieces on a packed rail that you can identify even if partly hidden. Leave out anything you cannot name with some confidence.` : `${n > 1 ? `These ${n} photos show` : 'This photo shows'} clothing someone owns. List each separate garment you can clearly see, at most 12 per photo.`} Ignore people, hangers, furniture and anything that is not clothing. A pair of shoes counts as one.
Reply with only a JSON array. Each entry: {${FIELDS}}.
If a picture is a close-up of a care or brand label instead of a garment, add {"image": number, "label": true, "brand": text or null, "size": text or null, "fabric": text such as "98% cotton, 2% elastane" or null, "care": short plain washing instruction or null, "made": country or null} for it.
Type meanings: ${TYPE_LIST}. Pick the closest type. If there is no clothing at all, reply [].`, { images: blobs, modelTier: 'default' });
  return (Array.isArray(r) ? r : []).filter(g => g && (g.label || E.TYPES[g.type])).slice(0, 60).map(g => { const image = Math.min(n, Math.max(1, Math.round(+g.image) || 1)) - 1, base = { image, brand: str(g.brand, 40), size: str(g.size, 24), fabric: str(g.fabric), care: str(g.care, 90), made: str(g.made, 40) }; if (g.label) return { ...base, label: true };
    const b = Array.isArray(g.box) && g.box.length === 4 ? g.box.map(Number) : null, okb = b && b.every(Number.isFinite) && b[2] > .03 && b[3] > .03, s = k => num(g.sure && g.sure[k], 0, 1) ?? .5; return { ...base, name: str(g.name) || E.TYPES[g.type].label, type: g.type, color: hex(g.color), color2: hex(g.color2) || undefined, pattern: ['stripe', 'plaid', 'heather', 'camo'].includes(g.pattern) ? g.pattern : 'solid', box: okb ? { x: b[0], y: b[1], w: b[2], h: b[3] } : null, view: ['partial', 'edge'].includes(g.view) ? g.view : 'full', turn: [90, 180, 270].includes(+g.turn) ? +g.turn : 0, fit: str(g.fit, 30), note: str(g.note, 160), sure: { type: s('type'), color: s('color'), fabric: s('fabric') } }; });
}
/* a photo of the tag sewn into a garment -> brand, size, fabric, care */
async function label(blob) { const r = await ask.json('This is a close-up of a clothing label. Read it. Reply with only JSON: {"brand": text or null, "size": text or null, "fabric": text such as "98% cotton, 2% elastane" or null, "care": short plain washing instruction or null, "made": country or null}. Use null for anything you cannot read. Translate care symbols into words.', { images: [blob], modelTier: 'default' }); const o = {}; for (const [k, n] of [['brand', 40], ['size', 24], ['fabric', 60], ['care', 90], ['made', 40]]) { const v = str(r && r[k], n); if (v) o[k] = v; } return o; }
/* a photo of a pile, basket or folded stack -> which of the owned pieces are in it.
   sheets: numbered contact sheets of the closet, so the match is made by eye and not by name */
async function laundry(photo, items, sheets) {
  const list = items.map((i, n) => `${n + 1}: ${i.name}, ${E.TYPES[i.type].label}, ${i.color}${i.color2 ? ' and ' + i.color2 : ''}, ${i.pattern || 'solid'}${i.brand ? ', ' + i.brand : ''}`).join('\n').slice(0, 14000);
  const r = await ask.json(`Picture 1 is someone's laundry: a pile, basket, hamper, bed or folded stack. ${sheets.length ? `The other ${sheets.length === 1 ? 'picture is a numbered contact sheet' : 'pictures are numbered contact sheets'} of clothes they own. ` : ''}Say which owned pieces you can actually see in picture 1. Match on fabric color, pattern, texture and trim. Clothes in a pile are crumpled and partly hidden, so a sleeve or a waistband is enough if it clearly matches, but do not guess. Ignore socks, underwear, towels and bedding.
Owned pieces, as number: name, type, color, pattern
${list}
Reply with only JSON: {"found": [{"n": number from the list, "sure": 0 to 1, "where": two to five words on where it is in the photo}], "unknown": [{"name": short plain name, "type": one of ${Object.keys(E.TYPES).join('|')}, "color": "#rrggbb"}] for clothes you can see that are not on the list, at most 6, "clean": true only if the clothes are neatly folded or freshly hung, otherwise false}.`, { images: [photo, ...sheets], modelTier: 'default' });
  const seen = new Set(), found = (Array.isArray(r && r.found) ? r.found : []).map(f => ({ i: items[Math.round(+f.n) - 1], sure: num(f.sure, 0, 1) ?? .5, where: str(f.where, 40) })).filter(f => f.i && !seen.has(f.i.id) && seen.add(f.i.id)).sort((a, b) => b.sure - a.sure);
  return { found, clean: r && r.clean === true, unknown: (Array.isArray(r && r.unknown) ? r.unknown : []).filter(u => u && E.TYPES[u.type]).slice(0, 6).map(u => ({ name: str(u.name) || E.TYPES[u.type].label, type: u.type, color: hex(u.color) || '#888888' })) };
}
/* free text -> constraints for the engine. Claude never picks the outfit. */
async function request(text, items, wx) {
  const list = items.filter(i => (i.status || 'clean') === 'clean').map(i => `${i.id}: ${i.name}`).join('\n').slice(0, 9000);
  const r = await ask.json(`Turn this clothing request into search settings. Request: ${JSON.stringify(String(text).slice(0, 400))}
Current weather setting: high ${wx.hi}F, low ${wx.lo}F, rain ${wx.rain}%.
Pieces available, as id: name
${list}
Reply with only JSON: {"occ": "weekend"|"work"|"dinner"|"outdoors"|"formal"|"gym", "shift": -0.8 to 0.8 (dressier is positive, 0 if not mentioned), "hi": number or null, "lo": number or null, "rain": 0-100 or null (only if the request states weather), "keep": [ids they asked to wear, at most one per kind], "avoid": [ids to leave out because of what they asked], "note": one short sentence on how you read it, plain words, no dashes}.`, { modelTier: 'default' });
  const ids = new Set(items.map(i => i.id)), out = { ban: (r.avoid || []).filter(i => ids.has(i)), hold: {}, note: String(r.note || '').slice(0, 160) }; if (E.OCC[r.occ]) out.occ = r.occ; const s = num(r.shift, -.8, .8); if (s) out.shift = s; for (const k of ['hi', 'lo']) { const v = num(r[k], -40, 125); if (v !== null) out[k] = v; } const w = num(r.rain, 0, 100); if (w !== null) out.rain = w;
  for (const id of r.keep || []) { const i = items.find(x => x.id === id); if (i && !out.hold[E.TYPES[i.type].slot]) out.hold[E.TYPES[i.type].slot] = id; } if (out.ban.length > items.length * .7) out.ban = []; return out;
}
/* today's plans from Google Calendar, sorted into dress codes on this page */
async function calendar(day = new Date()) {
  const d = E.iso(day), r = await mcp.callTool('Google Calendar', 'list_events', { startTime: d + 'T00:00:00', endTime: d + 'T23:59:00', orderBy: 'startTime', pageSize: 25 }); let p = r && r.payload; if (typeof p === 'string') try { p = JSON.parse(p); } catch (e) { p = {}; }
  const ev = (p && (p.events || p.items)) || []; return ev.map(e => { const t = String(e.summary || e.title || 'Untitled'), s = e.start && (e.start.dateTime || e.start.date) || e.start || ''; return { title: t.slice(0, 80), at: /T\d\d:/.test(s) ? new Date(s).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'All day', occ: E.readAsk(t + ' ' + (e.location || '')).occ || null }; });
}
/* daily high, low and rain chance */
async function forecast(place, from, to) {
  if (!root.claude) { const j = async u => { const r = await fetch(u); if (!r.ok) throw new Error('weather'); return r.json(); }, g = (await j('https://geocoding-api.open-meteo.com/v1/search?count=1&name=' + encodeURIComponent(place.split(',')[0]))).results; if (!g) throw new Error('place'); const f = (await j(`https://api.open-meteo.com/v1/forecast?latitude=${g[0].latitude}&longitude=${g[0].longitude}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=fahrenheit&timezone=auto&start_date=${from}&end_date=${to}`)).daily; return { source: 'Open-Meteo', url: 'https://open-meteo.com/', days: f.time.map((t, i) => ({ date: t, hi: Math.round(f.temperature_2m_max[i]), lo: Math.round(f.temperature_2m_min[i]), rain: f.precipitation_probability_max[i] || 0 })) }; }
  const r = await ask.json(`Search the web for the weather forecast for ${JSON.stringify(place)} from ${from} to ${to}. Reply with only JSON: {"days": [{"date": "YYYY-MM-DD", "hi": high in Fahrenheit, "lo": low in Fahrenheit, "rain": chance of rain or snow 0-100}], "source": site name, "url": page url, "typical": true if a date is beyond the forecast and you used typical weather}. One entry for every date.`, { webSearch: true, modelTier: 'default' });
  const days = (r.days || []).map(d => ({ date: String(d.date), hi: num(d.hi, -60, 130), lo: num(d.lo, -60, 130), rain: num(d.rain, 0, 100) ?? 0 })).filter(d => d.hi !== null && d.lo !== null); if (!days.length) throw new Error('weather'); return { days, source: String(r.source || 'web').slice(0, 40), url: /^https:\/\//.test(r.url) ? r.url : null, typical: !!r.typical };
}
root.AI = { init, can, tag, label, laundry, request, calendar, forecast, why, off, get canFile() { return !root.claude || !!dl; },
  /* hands the person a file: through Claude there, as a normal download anywhere else */
  async file(name, blob) { if (dl) return dl.save({ filename: name, data: blob }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }, get canForecast() { return !root.claude || can.search; } };
})(self);
