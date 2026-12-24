// Public welcome page (livinghopestudents.com and impactletspray.app/welcome).
//
// KV:  welcome:content        → the page's text, links and settings (admin edits it in Let's Pray → Website)
//      welcome:photo:<slot>   → JPEG for each photo slot (versions are kept in content.photos)
// The teaching series and upcoming events are NOT stored here: the page reads them from Let's Pray
// (Teach) and the BAND calendar, so there's only one place to keep them current.

export const PHOTO_SLOTS = ["logo", "hero1", "hero2", "hero3", "hero4", "students", "parents", "events"];

export const DEFAULT_CONTENT = {
  name: "Living Hope Students",
  intro: "Living Hope Students is the student ministry of Living Hope Church in Findlay, OH. Whether you’re a teenager (or connected to one), in middle school or high school, you are welcome and wanted at Living Hope Students!",
  tagline: "Faith meets fun and friendship here!",
  belongTitle: "You Belong Here",
  belongText: "You are ALWAYS welcome here! Regardless of where you’ve been or where you’re going, what you’ve experienced or haven’t experienced yet, what you know or haven’t figured out yet: YOU BELONG HERE!\n\nThis is a place where you are WELCOMED warmly, WANTED by caring adults and teens just like you, KNOWN by people trying to figure out life, faith, friendship and all the things, and NEEDED by the world around you!",
  gatherings: [
    { title: "Sunday Nights", name: "IMPACT", when: "6:00 – 8:00 PM", text: "Middle school and high school students. Worship, teaching and games." },
    { title: "dGroups", name: "Small groups", when: "Tuesday & Wednesday nights", text: "High school groups meet Tuesday nights. Middle school groups meet Wednesday nights." },
  ],
  newHereLink: "", // One Church form where new students check in / sign up (shown as the New here button)
  newHereLabel: "New here? Check in",
  alertsKeyword: "student ministry",
  alertsNumber: "833-515-0669",
  parentTitle: "Parent Hub",
  parentAlertsKeyword: "parents", // texted to the same alerts number for parent updates
  parentEmailLink: "https://livinghopefindlay.com/kids-and-students.html?e=public/groups/59#student", // parent email group sign-up
  parentText: "We believe parents are the primary influence in a student’s life, and we’re passionate about partnering with you as you raise teenagers who grow in faith, character and purpose. Parenting teenagers isn’t easy, and you don’t have to do it alone. If you ever have questions, concerns or prayer requests, we’re here to help.",
  church: "Living Hope Church",
  address: "2515 Heatherwood Drive, Findlay, OH 45840",
  website: "https://www.livinghopefindlay.com",
  phone: "419.423.5636",
  band: "https://band.us/n/a9a8b8C6l552r",
  instagram: "https://www.instagram.com/impactfindlay/",
  facebook: "https://www.facebook.com/Findlay.Students",
  youtube: "https://www.youtube.com/channel/UCXfguAlGAnK_0sqe1ObRznA",
  announcements: [], // [{ id, kind, title, text, linkLabel, link, until, date, endDate, time, where, cost, deadline }] — kind "weekly" = this week's highlights, "event" = upcoming events (retreats, trips) with dates and registration; graphics are "news-<id>" in photos
  staff: [], // [{ id, name, role, group: "staff" | "leader", email, bio, primary }] — photos are "staff-<id>" in photos
  resources: [], // [{ id, title, desc, url, kind, audience: "parents" | "students" | "everyone" }] — the Resources page
  weekCalendars: null, // weekly calendar: null = every BAND calendar that isn't a special-events one (IMPACT, dGroups)
  specialCalendars: null, // special events: null = calendars with "event", "trip", "retreat" or "camp" in the name
  eventCount: 6,
  photos: {},
};

import { cleanVideoLink } from "./video.js";

const str = (v, n, d = "") => (typeof v === "string" ? v.trim().slice(0, n) : d);
const link = v => { const s = str(v, 400); return !s || /^https?:\/\//i.test(s) ? s : `https://${s.replace(/^\/+/, "")}`; };

export async function loadContent(kv) {
  let saved = {};
  try { saved = JSON.parse((await kv.get("welcome:content")) || "{}") || {}; } catch (_e) { saved = {}; }
  return { ...DEFAULT_CONTENT, ...saved, photos: { ...(saved.photos || {}) } };
}

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
const email = v => { const e = str(v, 120).toLowerCase(); return /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/.test(e) ? e : ""; };
export const STAFF_SLOT = /^staff-[a-z0-9]{6,16}$/;
export const NEWS_SLOT = /^news-[a-z0-9]{6,16}$/;

// One Church "Web Embed" code for a form, pasted in admin. Only the One Church script address and its
// data-ocs-* settings are kept; the website rebuilds the embed from them (nothing else pasted ever runs).
const OCS_SRC = /^https:\/\/cdn\.onechurchsoftware\.com\/embed\/[a-z0-9._-]{1,40}\.js$/i;
export function cleanFormEmbed(v) {
  if (v && typeof v === "object" && !Array.isArray(v)) v = Object.entries(v.attrs || {}).map(([k, x]) => `${k}="${x}"`).join(" ") + ` src="${v.src || ""}"`;
  const code = str(v, 4000);
  if (!code) return null;
  const srcM = code.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
  const src = srcM && OCS_SRC.test(srcM[1].trim()) ? srcM[1].trim() : "https://cdn.onechurchsoftware.com/embed/v2.js";
  const attrs = {};
  const re = /\b(data-ocs-[a-z0-9-]{1,30})\s*=\s*["']([^"'<>]{0,200})["']/gi;
  let m, n = 0;
  while ((m = re.exec(code)) && n < 20) { attrs[m[1].toLowerCase()] = m[2].trim(); n++; }
  return n ? { src, attrs } : null;
}

function cleanAnnouncements(list) {
  return (Array.isArray(list) ? list : []).slice(0, 30).map(x => {
    x = x || {};
    const day = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? v : "";
    const a = { id: /^[a-z0-9]{6,16}$/.test(String(x.id || "")) ? x.id : newId(), kind: x.kind === "event" ? "event" : "weekly",
      title: str(x.title, 120), text: str(x.text, 2000), linkLabel: str(x.linkLabel, 40), link: link(x.link), until: day(x.until) };
    if (a.kind === "event") {
      // Upcoming events: dates, place, cost and a register-by date, shown as an event card
      a.date = day(x.date); a.endDate = day(x.endDate);
      if (a.endDate && a.date && a.endDate < a.date) a.endDate = "";
      a.time = str(x.time, 60); a.where = str(x.where, 120); a.cost = str(x.cost, 60); a.deadline = day(x.deadline);
      a.video = cleanVideoLink(x.video); // promo video
      a.formEmbed = cleanFormEmbed(x.formEmbed);
    }
    return a;
  }).filter(x => x.title || x.text);
}

function cleanStaff(list) {
  let primarySeen = false;
  return (Array.isArray(list) ? list : []).slice(0, 40).map(x => {
    x = x || {};
    const primary = x.primary === true && !primarySeen && !!email(x.email);
    if (primary) primarySeen = true;
    return { id: /^[a-z0-9]{6,16}$/.test(String(x.id || "")) ? x.id : newId(), name: str(x.name, 60), role: str(x.role, 80), group: x.group === "leader" ? "leader" : "staff", email: email(x.email), bio: str(x.bio, 300), primary };
  }).filter(x => x.name);
}

export const RESOURCE_KINDS = ["Devotional", "Article", "Video", "Podcast", "Book", "Bible reading plan", "Guide", "Website"];
function cleanResources(list) {
  return (Array.isArray(list) ? list : []).slice(0, 80).map(x => {
    x = x || {};
    return {
      id: /^[a-z0-9]{6,16}$/.test(String(x.id || "")) ? x.id : newId(),
      title: str(x.title, 120), desc: str(x.desc, 400), url: link(x.url),
      kind: RESOURCE_KINDS.includes(x.kind) ? x.kind : "Website",
      audience: ["parents", "students", "everyone"].includes(x.audience) ? x.audience : "everyone",
    };
  }).filter(x => x.title && x.url);
}

export function cleanContent(d, prev) {
  const D = DEFAULT_CONTENT;
  const g = Array.isArray(d.gatherings) ? d.gatherings : D.gatherings;
  return {
    name: str(d.name, 80) || D.name,
    intro: str(d.intro, 800),
    tagline: str(d.tagline, 160),
    belongTitle: str(d.belongTitle, 80),
    belongText: str(d.belongText, 2000),
    gatherings: g.slice(0, 6).map(x => ({ title: str(x && x.title, 60), name: str(x && x.name, 60), when: str(x && x.when, 80), text: str(x && x.text, 400) })).filter(x => x.title || x.name || x.when || x.text),
    alertsKeyword: str(d.alertsKeyword, 60),
    alertsNumber: str(d.alertsNumber, 30),
    newHereLink: link(d.newHereLink),
    newHereLabel: str(d.newHereLabel, 40) || DEFAULT_CONTENT.newHereLabel,
    parentTitle: str(d.parentTitle, 80),
    parentAlertsKeyword: "parentAlertsKeyword" in d ? str(d.parentAlertsKeyword, 60) : DEFAULT_CONTENT.parentAlertsKeyword,
    parentEmailLink: "parentEmailLink" in d ? link(d.parentEmailLink) : DEFAULT_CONTENT.parentEmailLink,
    parentText: str(d.parentText, 2000),
    church: str(d.church, 80),
    address: str(d.address, 160),
    website: link(d.website),
    phone: str(d.phone, 30),
    band: link(d.band), instagram: link(d.instagram), facebook: link(d.facebook), youtube: link(d.youtube),
    staff: cleanStaff(d.staff),
    announcements: cleanAnnouncements(d.announcements),
    resources: cleanResources(d.resources),
    weekCalendars: Array.isArray(d.weekCalendars) ? d.weekCalendars.map(x => str(x, 40)).filter(Boolean).slice(0, 10) : null,
    specialCalendars: Array.isArray(d.specialCalendars) ? d.specialCalendars.map(x => str(x, 40)).filter(Boolean).slice(0, 10) : null,
    eventCount: "eventCount" in d ? Math.max(0, Math.min(12, Number(d.eventCount) || 0)) : DEFAULT_CONTENT.eventCount,
    photos: (prev && prev.photos) || {},
  };
}
