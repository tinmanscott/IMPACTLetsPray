// Pending student submissions, kept in KV under "submissions".
const KEY = "submissions";
const MAX_PENDING = 300;

export async function readSubmissions(kv) {
  try {
    const list = JSON.parse((await kv.get(KEY)) || "[]");
    return Array.isArray(list) ? list : [];
  } catch (_e) { return []; }
}

// Cloudflare allows about one save per second to the same key; a quick second save gets "429 Too Many Requests".
// Wait and try again instead of failing halfway through.
export async function kvPut(kv, key, value, opts) {
  for (let i = 0; ; i++) {
    try { return await kv.put(key, value, opts); }
    catch (e) {
      if (i >= 3 || !/429|too many/i.test(String(e && e.message))) throw e;
      await new Promise(r => setTimeout(r, 1100 * (i + 1)));
    }
  }
}

// Add several Inbox items with ONE save (used by the One Church import)
export async function addSubmissions(kv, items) {
  const list = await readSubmissions(kv);
  const room = Math.max(0, MAX_PENDING - list.length);
  const take = items.slice(0, room).map(item => ({ id: Math.random().toString(36).slice(2) + Date.now().toString(36), createdAt: Date.now(), ...item }));
  if (take.length) await kvPut(kv, KEY, JSON.stringify([...list, ...take]));
  return { added: take.length, full: take.length < items.length };
}

// Remove repeat check-in cards for the same One Church person (keeps the first one)
export async function dedupeCheckins(kv) {
  const list = await readSubmissions(kv);
  const seen = new Set();
  const next = list.filter(s => {
    if (s.kind !== "checkin" || !s.ocId) return true;
    const k = String(s.ocId);
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });
  const dropped = list.filter(s => !next.includes(s));
  if (dropped.length) {
    await kvPut(kv, KEY, JSON.stringify(next));
    await Promise.all(dropped.map(s => kv.delete(`pending-photo:${s.id}`)));
  }
  return dropped.length;
}

export async function addSubmission(kv, item) {
  const list = await readSubmissions(kv);
  if (list.length >= MAX_PENDING) return { ok: false, error: "The inbox is full right now. Please tell a leader in person." };
  const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
  list.push({ id, createdAt: Date.now(), ...item });
  await kvPut(kv, KEY, JSON.stringify(list));
  return { ok: true, id };
}

export async function removeSubmissions(kv, ids) {
  const drop = new Set(ids);
  const list = await readSubmissions(kv);
  const next = list.filter(s => !drop.has(s.id));
  await kvPut(kv, KEY, JSON.stringify(next));
  await Promise.all(ids.map(id => kv.delete(`pending-photo:${id}`)));
  return next;
}

/* Student photos wait here until approved */
const MAX_PHOTO = 400 * 1024;

export function decodePhoto(dataUrl) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
  if (!m) return null;
  let bin;
  try { bin = atob(m[1]); } catch (_e) { return null; }
  if (bin.length < 100 || bin.length > MAX_PHOTO) return null;
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null; // must really be a JPEG
  return bytes.buffer;
}

export async function savePendingPhoto(kv, id, buf) {
  await kv.put(`pending-photo:${id}`, buf, { expirationTtl: 60 * 24 * 60 * 60 });
}

export async function readPendingPhoto(kv, id) {
  return kv.get(`pending-photo:${id}`, { type: "arrayBuffer" });
}
