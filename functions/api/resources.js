// Leader resources page.
// GET  /api/resources                         → the list of series and their files/links     (leaders)
// GET  /api/resources?file=<id>[&dl=1]        → a file (dl=1 downloads it)                    (leaders)
// GET  /api/resources?thumb=<id>              → its small preview                             (leaders)
// POST /api/resources?action=save             { series } → replace the list                   (admin)
// POST /api/resources?action=file&id=&name=   raw file body → store a file                    (admin)
// POST /api/resources?action=thumb&id=        raw JPEG body → store its preview               (admin)
// POST /api/resources?action=remove           { ids } → delete stored files                   (admin)
// Access is checked in _middleware.js.
import { json } from "../../lib/auth.js";
import { readResources, cleanResources, validId, fileHeaders, parseRange, MAX_FILE, MAX_THUMB } from "../../lib/resources.js";

async function sendFile(request, kv, id, download) {
  const { value, metadata } = await kv.getWithMetadata(`res:file:${id}`, { type: "arrayBuffer" });
  if (!value) return new Response("Not found", { status: 404 });
  const headers = fileHeaders(metadata || {}, download);
  // iPhones only play video when the server can send part of a file
  const range = parseRange(request.headers.get("Range"), value.byteLength);
  if (range === false) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${value.byteLength}` } });
  if (range) {
    const [start, end] = range;
    return new Response(value.slice(start, end + 1), { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${value.byteLength}` } });
  }
  return new Response(value, { headers });
}

export async function onRequest(context) {
  const { request, env } = context;
  const kv = env.INTERCEDE_KV;
  const q = new URL(request.url).searchParams;

  if (request.method === "GET") {
    const file = q.get("file"), thumb = q.get("thumb");
    if (file) return validId(file) ? sendFile(request, kv, file, q.get("dl") === "1") : json({ error: "Bad id" }, 400);
    if (thumb) {
      const data = validId(thumb) ? await kv.get(`res:thumb:${thumb}`, { type: "arrayBuffer" }) : null;
      return data ? new Response(data, { headers: { "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff" } }) : new Response("Not found", { status: 404 });
    }
    return json(await readResources(kv));
  }
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const action = q.get("action");

  if (action === "file" || action === "thumb") {
    const id = q.get("id");
    if (!validId(id)) return json({ error: "Bad id" }, 400);
    const max = action === "file" ? MAX_FILE : MAX_THUMB;
    const tooBig = () => json({ error: "That file is over 24 MB. Put it in Google Drive or Dropbox and add it as a link." }, 413);
    if (Number(request.headers.get("Content-Length")) > max) return tooBig();
    const buf = await request.arrayBuffer();
    if (!buf.byteLength) return json({ error: "That file is empty." }, 400);
    if (buf.byteLength > max) return tooBig();
    if (action === "thumb") await kv.put(`res:thumb:${id}`, buf);
    else await kv.put(`res:file:${id}`, buf, { metadata: { name: String(q.get("name") || "file").slice(0, 160), type: (request.headers.get("Content-Type") || "").split(";")[0].slice(0, 100), size: buf.byteLength } });
    return json({ ok: true, size: buf.byteLength });
  }

  let body;
  try { body = await request.json(); } catch (_e) { return json({ error: "Invalid JSON" }, 400); }
  if (action === "save") {
    if (!body || !Array.isArray(body.series)) return json({ error: "Missing series" }, 400);
    const clean = cleanResources(body);
    await kv.put("resources", JSON.stringify(clean));
    return json({ ok: true, ...clean });
  }
  if (action === "remove") {
    for (const id of (Array.isArray(body.ids) ? body.ids : []).filter(validId).slice(0, 200)) {
      await kv.delete(`res:file:${id}`);
      await kv.delete(`res:thumb:${id}`);
    }
    return json({ ok: true });
  }
  return json({ error: "Unknown action" }, 400);
}
