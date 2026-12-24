// Public welcome page data.
//
// GET    /api/welcome                → { content, events, series }   (anyone; no sign-in)
// GET    /api/welcome?photo=<slot>   → the JPEG for that photo slot  (anyone)
// POST   /api/welcome  JSON content  → save the text and links       (admin)
// POST   /api/welcome { action: "importCanva" } → one-time copy of the photos from the old Canva site (admin)
// POST   /api/welcome?photo=<slot>  (form: photo) → replace a photo  (admin; slots include staff-<id> for team photos, news-<id> for announcement graphics)
// DELETE /api/welcome?photo=<slot>   → remove a photo                (admin)
// Access is checked in _middleware.js. Events come from the BAND calendars picked for the website
// (by default, the one with "event" in its name). Only public-facing fields are sent.
import { cleanVideoLink } from "../../lib/video.js";
import { json } from "../../lib/auth.js";
import { loadContent, cleanContent, PHOTO_SLOTS, STAFF_SLOT, NEWS_SLOT } from "../../lib/welcome.js";
import { loadCalendars, feedEvents, cleanBandDesc } from "../../lib/calendar.js";

const MAX_BYTES = 1024 * 1024;
// Photos on the old Canva site (livinghopestudents.com), for the one-time copy
const CANVA_PHOTOS = [
  ["logo", "4ec52be6a16f6d9988830a1ad6eff211.png"],
  ["hero1", "090a9a693203b7139a00e8f25688f3d4.jpg"],
  ["hero2", "0475ad999838fa63c0150784879125ac.jpg"],
  ["hero3", "43bb4af598080895ca04bba5610f4841.jpg"],
  ["hero4", "8607c0d55c025847f902e59f61a2a631.jpg"],
  ["students", "f292cab6ad7a6b9ce76b83474be3c1fa.jpg"],
  ["parents", "67a89fe333d050dd12fd012031f26766.jpg"],
  ["events", "a1c90ffe5b3fb87a0c6219375adbdaa4.jpg"],
];

export async function onRequest(context) {
  const { request, env } = context;
  const kv = env.INTERCEDE_KV;
  const url = new URL(request.url);
  const slot = url.searchParams.get("photo");
  if (slot !== null && !PHOTO_SLOTS.includes(slot) && !STAFF_SLOT.test(slot) && !NEWS_SLOT.test(slot)) return json({ error: "Unknown photo" }, 400);

  if (request.method === "GET") {
    if (slot) {
      const { value, metadata } = await kv.getWithMetadata(`welcome:photo:${slot}`, { type: "arrayBuffer" });
      if (!value) return new Response("Not found", { status: 404 });
      const type = metadata && /^image\/(png|jpeg|webp)$/.test(metadata.type) ? metadata.type : "image/jpeg";
      return new Response(value, { headers: { "Content-Type": type, "Cache-Control": "public, max-age=31536000, immutable" } });
    }
    const content = await loadContent(kv);
    // Events: a two-week calendar of everything regular (IMPACT nights, dGroups…) and a list of special events
    // (retreats, camps, monthly activities). Admin picks which BAND calendars feed each; leaders-only never show.
    let events = [], week = [], weekStart = "", calendars = [];
    try {
      const pub = (await loadCalendars(kv)).filter(c => c.audience !== "leaders");
      const special = pub.filter(c => Array.isArray(content.specialCalendars) ? content.specialCalendars.includes(c.id) : /event|trip|retreat|camp/i.test(c.name));
      const weekly = pub.filter(c => Array.isArray(content.weekCalendars) ? content.weekCalendars.includes(c.id) : !special.includes(c));
      const need = pub.filter(c => special.includes(c) || weekly.includes(c));
      const lists = await Promise.all(need.map(c => feedEvents(kv, c).then(r => (r.events || []).map(e => ({ ...e, _cal: c }))).catch(() => [])));
      const all = lists.flat();
      const pick = e => ({ id: e.id, title: e.title, start: e.start, end: e.end, allDay: e.allDay, location: e.location, desc: cleanBandDesc(e.desc).slice(0, 600), link: e.link || "", cal: e._cal.name || "", color: e._cal.color || "blue" });
      events = all.filter(e => special.includes(e._cal))
        .filter(e => e.ts + (e.allDay ? 864e5 : 3 * 36e5) >= Date.now())
        .sort((a, b) => a.ts - b.ts)
        .slice(0, content.eventCount)
        .map(pick);
      // This week and next, Sunday to Saturday, in Ohio time
      const todayET = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
      const t = new Date(todayET + "T12:00:00Z");
      t.setUTCDate(t.getUTCDate() - t.getUTCDay());
      weekStart = t.toISOString().slice(0, 10);
      const e14 = new Date(t); e14.setUTCDate(e14.getUTCDate() + 126); // this week, next week, and the month view (about 4 months)
      const weekEnd = e14.toISOString().slice(0, 10);
      week = all.filter(e => weekly.includes(e._cal))
        .filter(e => { const s0 = String(e.start || "").slice(0, 10), e0 = String(e.end || e.start || "").slice(0, 10); return s0 < weekEnd && (e0 >= weekStart || s0 >= weekStart); })
        .sort((a, b) => String(a.start).localeCompare(String(b.start)))
        .slice(0, 400)
        .map(pick);
      calendars = weekly.map(c => ({ name: c.name || "", color: c.color || "blue" }));
    } catch (_e) { events = []; week = []; }
    // This week's teaching (from Teach in Let's Pray)
    let series = null;
    try {
      const sr = JSON.parse((await kv.get("series")) || "null");
      if (sr && Array.isArray(sr.weeks) && sr.weeks.length) {
        // The whole teaching (lesson, memory verse, Parent Recap, devos) is public on the website now
        const t = (v, n) => String(v || "").slice(0, n);
        series = {
          name: t(sr.name, 120), book: t(sr.book, 80), about: t(sr.about || sr.description, 1200), art: Number(sr.art) || 0,
          video: Number(sr.video) || 0, videoLink: cleanVideoLink(sr.videoLink),
          weeks: sr.weeks.filter(w => w && /^\d{4}-\d{2}-\d{2}$/.test(w.date || "")).map(w => ({
            date: w.date, title: t(w.title, 160), verseRef: t(w.verseRef, 80), verseText: t(w.verseText, 1500),
            memoryRef: t(w.memoryRef, 80), memoryText: t(w.memoryText, 1000), prayerPrompt: t(w.prayerPrompt, 600),
            parentThink: t(w.parentThink, 3000), parentPrompt: t(w.parentPrompt, 2000), parentPray: t(w.parentPray, 2000),
            devos: (Array.isArray(w.devos) ? w.devos : []).slice(0, 7).map(d => ({ day: Number(d.day) || 0, title: t(d.title, 120), ref: t(d.ref, 80), passage: t(d.passage, 3000), reflect: t(d.reflect, 3000), respond: t(d.respond, 2000), pray: t(d.pray, 2000) })),
          })),
        };
      }
    } catch (_e) { series = null; }
    const res = json({ content, events, week, weekStart, calendars, series });
    res.headers.set("Cache-Control", "public, max-age=120");
    return res;
  }

  if (request.method === "DELETE" && slot) {
    await kv.delete(`welcome:photo:${slot}`);
    const content = await loadContent(kv);
    delete content.photos[slot];
    await kv.put("welcome:content", JSON.stringify(content));
    return json({ ok: true, photos: content.photos });
  }

  if (request.method === "POST" && slot) {
    let form;
    try { form = await request.formData(); } catch (_e) { return json({ error: "Expected form data" }, 400); }
    const file = form.get("photo");
    if (!file || typeof file === "string") return json({ error: "Missing image" }, 400);
    if (file.type && !file.type.startsWith("image/")) return json({ error: "Not an image" }, 400);
    const buf = await file.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) return json({ error: "Image too large" }, 413);
    await kv.put(`welcome:photo:${slot}`, buf, { metadata: { type: "image/jpeg" } });
    const content = await loadContent(kv);
    content.photos[slot] = Date.now();
    await kv.put("welcome:content", JSON.stringify(content));
    return json({ ok: true, photos: content.photos });
  }

  if (request.method === "POST") {
    let body;
    try { body = await request.json(); } catch (_e) { return json({ error: "Invalid JSON" }, 400); }
    if (body && body.action === "importCanva") {
      // Works only while livinghopestudents.com still points to Canva. Fills empty photo slots only.
      const content = await loadContent(kv);
      let copied = 0, skipped = 0;
      for (const [slot, file] of CANVA_PHOTOS) {
        if (content.photos[slot]) { skipped++; continue; }
        try {
          const r = await fetch(`https://livinghopestudents.com/_assets/media/${file}`, { headers: { "User-Agent": "Mozilla/5.0 (Let's Pray photo copy)" } });
          const type = (r.headers.get("Content-Type") || "").split(";")[0];
          if (!r.ok || !/^image\/(png|jpeg|webp)$/.test(type)) continue;
          const buf = await r.arrayBuffer();
          if (buf.byteLength > MAX_BYTES) continue;
          await kv.put(`welcome:photo:${slot}`, buf, { metadata: { type } });
          content.photos[slot] = Date.now(); copied++;
        } catch (_e) { /* try the next one */ }
      }
      await kv.put("welcome:content", JSON.stringify(content));
      if (!copied && skipped < CANVA_PHOTOS.length) return json({ error: "Couldn’t reach the old Canva photos. If livinghopestudents.com already points here, upload photos by hand instead." }, 502);
      return json({ ok: true, copied, skipped, photos: content.photos });
    }
    const prev = await loadContent(kv);
    const content = cleanContent(body || {}, prev);
    // Remove photos of people taken off the team, and graphics of removed announcements
    const keep = new Set([...content.staff.map(x => `staff-${x.id}`), ...content.announcements.map(x => `news-${x.id}`)]);
    for (const k of Object.keys(content.photos)) {
      if ((k.startsWith("staff-") || k.startsWith("news-")) && !keep.has(k)) { await kv.delete(`welcome:photo:${k}`); delete content.photos[k]; }
    }
    await kv.put("welcome:content", JSON.stringify(content));
    return json({ ok: true, content });
  }
  return json({ error: "Method not allowed" }, 405);
}
