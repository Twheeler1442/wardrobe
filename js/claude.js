/* Everything that talks to Claude or the outside world. Each call has a plain fallback,
   so the app still works on GitHub Pages or offline. */
(function (root) {
'use strict';
let ask = null, mcp = null, lim = null, ready; const E = Engine;
const init = () => ready = ready || (async () => { const c = root.claude; if (!c || !c.use) return; try { ask = await c.use('sample'); if (ask) lim = await ask.limits().catch(() => null); } catch (e) { } try { mcp = await c.use('mcp'); } catch (e) { } })();
const can = { get text() { return !!ask; }, get photos() { return !!(ask && lim && lim.images); }, get search() { return !!(ask && lim && lim.webSearch); }, get calendar() { return !!mcp; } };
const SAY = { not_granted: 'Claude access was declined for this page.', rate_limited: 'Claude is busy or at your usage limit. Try again in a bit.', sampling_disabled: 'Claude is not available on this account.', image_rejected: 'That photo could not be read. Try a JPEG or PNG.', invalid_json: 'Claude gave an unreadable answer. Try again.' };
const why = e => SAY[e && e.code] || 'Could not reach Claude. Try again.', off = e => { if (e && ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled'].includes(e.code)) ask = null; };
const TYPE_LIST = Object.entries(E.TYPES).map(([k, t]) => `${k} (${t.label})`).join(', '), hex = v => /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null, num = (v, a, b) => Number.isFinite(+v) && v !== null && v !== '' ? Math.min(b, Math.max(a, +v)) : null;

/* photo -> list of garments with tags, a box, and how sure Claude is of each field */
async function tag(blob) {
  const r = await ask.json(`The photo shows one or more pieces of clothing someone owns. List each separate garment you can clearly see, at most 12. Ignore people, hangers and furniture. Count a pair of shoes as one.
Reply with only a JSON array. Each entry: {"name": short plain name such as "Tan corduroy jacket", no brand unless readable, "type": one of ${Object.keys(E.TYPES).join('|')}, "color": main fabric color as #rrggbb in neutral light, correcting for shadow and tint, "color2": second color as #rrggbb or null, "pattern": "solid"|"stripe"|"plaid"|"heather"|"camo", "box": [x, y, width, height] as fractions of the photo from the top left, "sure": {"type": 0 to 1, "color": 0 to 1}}.
Type meanings: ${TYPE_LIST}. Pick the closest type. If there is no clothing, reply [].`, { images: [blob], modelTier: 'default' });
  return (Array.isArray(r) ? r : []).filter(g => g && E.TYPES[g.type]).slice(0, 12).map(g => { const b = Array.isArray(g.box) && g.box.length === 4 ? g.box.map(Number) : null, okb = b && b.every(Number.isFinite) && b[2] > .03 && b[3] > .03; return { name: String(g.name || E.TYPES[g.type].label).slice(0, 60), type: g.type, color: hex(g.color), color2: hex(g.color2), pattern: ['stripe', 'plaid', 'heather', 'camo'].includes(g.pattern) ? g.pattern : 'solid', box: okb ? { x: b[0], y: b[1], w: b[2], h: b[3] } : null, sure: { type: num(g.sure && g.sure.type, 0, 1) ?? .5, color: num(g.sure && g.sure.color, 0, 1) ?? .5 } }; });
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
root.AI = { init, can, tag, request, calendar, forecast, why, off, get canForecast() { return !root.claude || can.search; } };
})(self);
