// Series artwork. Two images:
//   main   (/api/art)              → the series graphic, shown uncropped on the website (any shape)
//   banner (/api/art?kind=banner)  → optional wide banner for the top of the app's lesson card
//   video  (/api/art?kind=video)   → optional series video (bumper) for the website's home page: an MP4 or WebM, sent as the raw body
//   poster (/api/art?kind=poster)  → the still picture shown before the video plays
// GET → the JPEG (public) · POST (form: art) → replace it (admin) · DELETE → remove it (admin)
// Access is checked in _middleware.js. The page shrinks the image before upload.
import { parseRange, MAX_FILE } from "../../lib/resources.js";

const MAX_BYTES = 1024 * 1024;
const KEYS = { banner: "series-banner", video: "series-video", poster: "series-poster" };

async function video(request, kv) {
  if (request.method === "GET") {
    const { value, metadata } = await kv.getWithMetadata("series-video", { type: "arrayBuffer" });
    if (!value) return new Response("Not found", { status: 404 });
    const size = value.byteLength;
    const headers = { "Content-Type": (metadata && metadata.type) || "video/mp4", "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=31536000, immutable" };
    const range = parseRange(request.headers.get("Range"), size); // iPhones only play video sent in parts
    if (range === false) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    if (range) return new Response(value.slice(range[0], range[1] + 1), { status: 206, headers: { ...headers, "Content-Range": `bytes ${range[0]}-${range[1]}/${size}` } });
    return new Response(value, { headers });
  }
  if (request.method === "POST") {
    const type = (request.headers.get("Content-Type") || "").split(";")[0];
    if (type !== "video/mp4" && type !== "video/webm") return json({ error: "Use an MP4 video." }, 400);
    const tooBig = () => json({ error: "That video is over 24 MB. Export a smaller copy, or put it on YouTube and paste the link." }, 413);
    if (Number(request.headers.get("Content-Length")) > MAX_FILE) return tooBig();
    const buf = await request.arrayBuffer();
    if (!buf.byteLength) return json({ error: "That video is empty." }, 400);
    if (buf.byteLength > MAX_FILE) return tooBig();
    await kv.put("series-video", buf, { metadata: { type } });
    return json({ ok: true, v: Date.now() });
  }
  return json({ error: "Method not allowed" }, 405);
}

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export async function onRequest(context) {
  const { request, env } = context;
  const kv = env.INTERCEDE_KV;
  const kind = new URL(request.url).searchParams.get("kind");
  if (kind === "video") return video(request, kv);
  const key = KEYS[kind] || "series-art";

  if (request.method === "GET") {
    const data = await kv.get(key, { type: "arrayBuffer" });
    if (!data) return new Response("Not found", { status: 404 });
    return new Response(data, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable" } });
  }
  if (request.method === "POST") {
    let form;
    try { form = await request.formData(); } catch (_e) { return json({ error: "Expected form data" }, 400); }
    const file = form.get("art");
    if (!file || typeof file === "string") return json({ error: "Missing image" }, 400);
    if (file.type && !file.type.startsWith("image/")) return json({ error: "Not an image" }, 400);
    const buf = await file.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) return json({ error: "Image too large" }, 413);
    await kv.put(key, buf);
    return json({ ok: true, v: Date.now() });
  }
  if (request.method === "DELETE") {
    await kv.delete(key);
    return json({ ok: true });
  }
  return json({ error: "Method not allowed" }, 405);
}
