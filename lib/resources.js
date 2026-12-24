// Leader resources: the files and links leaders use each series (slides, social posts, videos, documents).
//
// KV:  resources            → { series: [{ id, title, dates, note, items: [item] }] }   (first series shows first)
//      res:file:<id>        → the file itself, metadata { name, type, size }
//      res:thumb:<id>       → a small JPEG preview (images and videos)
// item: { id, group, title, week (0 = whole series), kind: "file" | "link", url?, name?, type?, size?, w?, h?, thumb?, at }
//
// Files live here, never in GitHub: the repo is public, and these are for signed-in leaders only.
export const MAX_FILE = 24 * 1024 * 1024; // KV holds up to 25 MB per value; bigger files go in as links
export const MAX_THUMB = 300 * 1024;
export const GROUPS = ["teaching", "smallgroup", "slides", "social", "video", "document"];

export const validId = id => typeof id === "string" && /^[a-z0-9]{8,40}$/.test(id);
const clip = (v, n) => String(v || "").trim().slice(0, n);
const num = v => Math.max(0, Math.round(Number(v) || 0));

function httpsUrl(v) {
  try { const u = new URL(String(v || "").trim()); return u.protocol === "https:" ? u.href.slice(0, 1000) : ""; } catch (_e) { return ""; }
}

function cleanItem(x) {
  if (!x || !validId(x.id) || !GROUPS.includes(x.group)) return null;
  const base = { id: x.id, group: x.group, title: clip(x.title, 120) || "Untitled", week: Math.min(20, num(x.week)), at: num(x.at) };
  if (x.kind === "link") {
    const url = httpsUrl(x.url);
    return url ? { ...base, kind: "link", url } : null;
  }
  return { ...base, kind: "file", name: clip(x.name, 160), type: clip(x.type, 100), size: num(x.size), w: num(x.w), h: num(x.h), thumb: x.thumb === true };
}

export function cleanResources(d) {
  const list = d && Array.isArray(d.series) ? d.series : [];
  return {
    series: list.filter(s => s && validId(s.id)).slice(0, 40).map(s => ({
      id: s.id,
      title: clip(s.title, 80) || "Untitled series",
      dates: clip(s.dates, 80),
      note: clip(s.note, 600),
      items: (Array.isArray(s.items) ? s.items : []).map(cleanItem).filter(Boolean).slice(0, 200),
    })),
  };
}

export async function readResources(kv) {
  try { return cleanResources(JSON.parse((await kv.get("resources")) || "{}")); } catch (_e) { return { series: [] }; }
}

// Only these open in the browser. Everything else downloads, so an uploaded file can never run as a page on this site.
const INLINE = /^(image\/(jpeg|png|gif|webp)|video\/(mp4|quicktime|webm)|audio\/(mpeg|mp4|wav|x-wav)|application\/pdf)$/;

export function fileHeaders(meta, download) {
  const inline = !download && INLINE.test(meta.type || "");
  const name = String(meta.name || "file");
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return {
    "Content-Type": INLINE.test(meta.type || "") ? meta.type : "application/octet-stream",
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16))}`,
    "X-Content-Type-Options": "nosniff",
    "Accept-Ranges": "bytes",
  };
}

// "bytes=0-1" → [0, 1]. Returns null when there's no usable range, false when it's out of bounds.
export function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || "").trim());
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start > end || start >= size ? false : [start, end];
}
