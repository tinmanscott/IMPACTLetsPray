// Leader message board: signed-in leaders and admins only (checked in _middleware.js).
// Every call but latest takes &room=<series id> or room=general: each series has its own conversation.
// GET  /api/board?room=                    → messages and replies, newest first
// GET  /api/board?latest=1                 → { <room>: time of its newest message }
// POST /api/board?action=post   { text, re?, author? } → add a message or a reply (author is used for admins only)
// POST /api/board?action=remove { id }     → take one down (your own, or any if admin)
import { json, shortName } from "../../lib/auth.js";
import { readBoard, addMessage, removeMessage, latestByRoom, validRoom } from "../../lib/board.js";

export async function onRequest(context) {
  const { request, env, data } = context;
  const kv = env.INTERCEDE_KV;
  const q = new URL(request.url).searchParams;
  const room = q.get("room") || "general";
  const { role, leader } = data.session;
  const admin = role === "admin";
  const me = admin ? "admin" : leader.id;
  // Who wrote it stays on the server; the page only learns which messages can be deleted
  const pub = ({ by, replies, ...m }) => ({ ...m, staff: by === "admin", mine: admin || by === me, ...(replies ? { replies: replies.map(pub) } : {}) });

  if (request.method === "GET") {
    if (q.get("latest")) return json(await latestByRoom(kv));
    if (!validRoom(room)) return json({ error: "Pick a series first." }, 400);
    return json((await readBoard(kv, room)).map(pub));
  }
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!validRoom(room)) return json({ error: "Pick a series first." }, 400);
  let body;
  try { body = await request.json(); } catch (_e) { return json({ error: "Invalid JSON" }, 400); }

  if (q.get("action") === "post") {
    const re = typeof body.re === "string" && /^[a-z0-9]{12}$/.test(body.re) ? body.re : null;
    const author = admin ? String(body.author || "").trim() || "Admin" : shortName(leader.name);
    const m = await addMessage(kv, room, { author, by: me, text: body.text, re });
    return m ? json({ ok: true, message: pub(m) }) : json({ error: "Write a message first." }, 400);
  }
  if (q.get("action") === "remove") {
    const r = await removeMessage(kv, room, String(body.id || ""), { by: me, admin });
    if (r === "denied") return json({ error: "You can only delete your own messages." }, 403);
    return r === "ok" ? json({ ok: true }) : json({ error: "That message is already gone." }, 404);
  }
  return json({ error: "Unknown action" }, 400);
}
