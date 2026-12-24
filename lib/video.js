// Turns any YouTube or Vimeo link into one tidy address, or "" if it isn't one.
// Only these two sites can be embedded on the website, so nothing else pasted ever runs there.
export function cleanVideoLink(text) {
  const t = String(text || "").trim();
  const yt = /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})(?![\w-])/i.exec(t);
  if (yt) return `https://youtu.be/${yt[1]}`;
  // Unlisted Vimeo videos carry a second code: vimeo.com/123/abc, or ?h=abc in the player link
  const vm = /vimeo\.com\/(?:video\/|channels\/[\w-]+\/)?(\d{6,12})(?:\/([0-9a-f]{6,20}))?(?:[?&#]|$|["'\s])/i.exec(t);
  if (vm) { const h = vm[2] || (/[?&](?:amp;)?h=([0-9a-f]{6,20})/i.exec(t) || [])[1]; return `https://vimeo.com/${vm[1]}${h ? "/" + h : ""}`; }
  return "";
}
