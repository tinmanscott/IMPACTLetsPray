// Leader message board, stored in KV.
//   board:p:<room>:<newest-first sort key>:<id>  → the text, metadata { id, t, a, by, re?, x? }
//   board:latest:<room>                          → metadata { t }, time of the room's newest message (for the "new" dots)
// A room is a series id, or "general". Each series keeps its own conversation.
// Each message is its own key, so two leaders posting at the same moment never overwrite each other.
// Messages delete themselves after a year.
const KEEP = 365 * 24 * 60 * 60;
const MAX_TS = 9999999999999;
const MAX_TEXT = 2000;
const INLINE_BYTES = 600; // KV metadata holds 1 KB, so short messages are read without a second lookup

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");

export const validRoom = r => r === "general" || (typeof r === "string" && /^[a-z0-9]{8,40}$/.test(r));

async function rows(kv, room) {
  const res = await kv.list({ prefix: `board:p:${room}:`, limit: 300 });
  return res.keys.filter(k => k.metadata && k.metadata.id);
}

// Returns [{ id, at, author, by, text, replies: [...] }], newest first (replies oldest first)
export async function readBoard(kv, room) {
  const all = await Promise.all((await rows(kv, room)).map(async k => {
    const m = k.metadata;
    return { id: m.id, at: m.t, author: m.a, by: m.by, re: m.re || null, text: typeof m.x === "string" ? m.x : (await kv.get(k.name)) || "" };
  }));
  const posts = all.filter(p => !p.re).map(p => ({ ...p, replies: [] }));
  const byId = new Map(posts.map(p => [p.id, p]));
  for (const r of all.filter(p => p.re).reverse()) if (byId.has(r.re)) byId.get(r.re).replies.push(r);
  return posts;
}

export async function addMessage(kv, room, { author, by, text, re }) {
  const clean = String(text || "").trim().slice(0, MAX_TEXT);
  if (!clean) return null;
  const t = Date.now(), id = newId();
  const meta = { id, t, a: String(author || "Leader").slice(0, 60), by };
  if (re) meta.re = re;
  if (new TextEncoder().encode(clean).length <= INLINE_BYTES) meta.x = clean;
  await kv.put(`board:p:${room}:${String(MAX_TS - t).padStart(13, "0")}:${id}`, clean, { expirationTtl: KEEP, metadata: meta });
  await kv.put(`board:latest:${room}`, "", { expirationTtl: KEEP, metadata: { t } });
  return { id, at: t, author: meta.a, by, re: re || null, text: clean };
}

// { room: time of its newest message }
export async function latestByRoom(kv) {
  const res = await kv.list({ prefix: "board:latest:" });
  return Object.fromEntries(res.keys.filter(k => k.metadata).map(k => [k.name.slice("board:latest:".length), k.metadata.t]));
}

// Leaders remove their own messages; admins remove any. Removing a post removes its replies too.
export async function removeMessage(kv, room, id, { by, admin }) {
  const all = await rows(kv, room);
  const hit = all.find(k => k.metadata.id === id);
  if (!hit) return "missing";
  if (!admin && hit.metadata.by !== by) return "denied";
  for (const k of all) if (k.metadata.id === id || k.metadata.re === id) await kv.delete(k.name);
  return "ok";
}
