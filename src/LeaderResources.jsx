// Resources tab for leaders: each series' teaching material, small group guides, graphics, videos and documents, plus a leader message board.
// Admins manage the files on the same page, so what they see is what leaders see.
import React from "react";
import { Download, ExternalLink, FileText, Film, Users, BookOpen, Image as ImageIcon, Link2, MessageCircle, Play, Plus, Presentation, Trash2, Upload } from "lucide-react";
import { C, S, DevotionalEditor, LeaderNote, lsGet, lsSet, timeAgo } from "./App.jsx";

const GROUPS = [
  ["teaching", "Teaching", BookOpen],
  ["smallgroup", "Small groups", Users],
  ["slides", "Slides & graphics", Presentation],
  ["social", "Social posts", ImageIcon],
  ["video", "Videos & music", Film],
  ["document", "Other documents", FileText],
];
const MAX_FILE = 24 * 1024 * 1024;
const BOARD_SEEN_KEY = "lp-board-seen";

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
const fileUrl = (id, dl) => `/api/resources?file=${id}${dl ? "&dl=1" : ""}`;
const sizeLabel = n => n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

async function call(url, opts = {}) {
  const r = await fetch(url, { cache: "no-store", ...opts });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) window.dispatchEvent(new Event("lp-signed-out"));
  if (!r.ok) throw new Error(d.error || "That didn’t work. Try again.");
  return d;
}
const post = (url, body) => call(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/* ── Sorting uploads: a best guess from the file, which the admin can change ── */
export function guessGroup(name, type, w, h) {
  if (/^(video|audio)\//.test(type) || /\.(mp4|mov|webm|mp3|wav|m4a)$/i.test(name)) return "video";
  if (/\.(pptx?|key|odp)$/i.test(name)) return "slides";
  if (/^image\//.test(type)) {
    if (/story|post|reel|\big\b|insta|social|1080x1(080|350|920)/i.test(name.replace(/_/g, " "))) return "social";
    return w && h && w / h > 1.6 && w / h < 1.9 ? "slides" : "social";
  }
  if (/small ?group|table (talk|question|discussion)|discussion/i.test(name.replace(/[_-]+/g, " "))) return "smallgroup";
  if (/teach|outline|script|manuscript|lesson|message|overview|speaker/i.test(name)) return "teaching";
  if (guessWeek(name) && !/parent|recap|devo/i.test(name)) return "teaching"; // e.g. "Level Up - Week 2 - Unity.docx"
  return "document";
}
export function guessWeek(name) {
  const m = /(?:week|wk|session|lesson)[ _-]*(\d{1,2})(?!\d)/i.exec(name);
  return m ? Math.min(20, Number(m[1])) : 0;
}
export const titleFrom = name => name.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_-]+/g, " ").replace(/([a-z]{2})(\d)/g, "$1 $2").replace(/\s+/g, " ").trim();

function toJpeg(source, w, h, max) {
  const scale = Math.min(1, max / Math.max(w, h));
  const cv = document.createElement("canvas");
  cv.width = Math.round(w * scale); cv.height = Math.round(h * scale);
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#101112"; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(source, 0, 0, cv.width, cv.height);
  return new Promise(ok => cv.toBlob(ok, "image/jpeg", 0.8));
}
// Returns { w, h, blob }, or {} when the browser can't draw it (the file still uploads)
export function preview(file, max = 560) {
  const url = URL.createObjectURL(file);
  const work = new Promise((ok, fail) => {
    if (/^image\//.test(file.type)) {
      const im = new Image();
      im.onload = async () => ok({ w: im.naturalWidth, h: im.naturalHeight, blob: await toJpeg(im, im.naturalWidth, im.naturalHeight, max) });
      im.onerror = fail; im.src = url;
    } else if (/^video\//.test(file.type)) {
      const v = document.createElement("video");
      v.muted = true; v.playsInline = true; v.preload = "auto";
      v.onloadeddata = () => { v.currentTime = Math.min(3, (v.duration || 0) / 3); };
      v.onseeked = async () => ok({ w: v.videoWidth, h: v.videoHeight, blob: await toJpeg(v, v.videoWidth, v.videoHeight, max) });
      v.onerror = fail; v.src = url;
    } else ok({});
  });
  const giveUp = new Promise(ok => setTimeout(() => ok({}), 8000));
  return Promise.race([work, giveUp]).catch(() => ({})).finally(() => URL.revokeObjectURL(url));
}

// Stores one file and its preview; returns the details to keep in the list
async function uploadFile(f) {
  const id = newId(), p = await preview(f);
  await call(`/api/resources?action=file&id=${id}&name=${encodeURIComponent(f.name)}`, { method: "POST", headers: { "Content-Type": f.type || "application/octet-stream" }, body: f });
  const thumb = p.blob ? await call(`/api/resources?action=thumb&id=${id}`, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: p.blob }).then(() => true, () => false) : false;
  return { id, kind: "file", name: f.name, type: f.type, size: f.size, w: p.w, h: p.h, thumb, at: Date.now() };
}

/* ── Small pieces (plain colors here: App.jsx's C and S aren't ready until the page renders) ── */
const btn = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 40, boxSizing: "border-box", borderRadius: 9, padding: "8px 13px", fontSize: 13, fontWeight: 600, fontFamily: "'Inter', system-ui, sans-serif", cursor: "pointer", textDecoration: "none" };
const solid = { ...btn, background: "#4cad3b", color: "#101112", border: "none" };
const ghost = { ...btn, background: "none", color: "#f2f1ee", border: "1px solid #34363a" };
const quiet = { background: "none", border: "none", color: "#a3a7ad", fontSize: 12.5, cursor: "pointer", padding: "8px 4px", fontFamily: "'Inter', system-ui, sans-serif" };
const heading = { fontFamily: "'Montserrat', system-ui, sans-serif", color: "#f2f1ee", margin: 0, lineHeight: 1.25 };
const field = () => ({ ...S.reqInput, width: "100%", boxSizing: "border-box", fontSize: 14, minHeight: 40 });

function ItemCard({ item, admin, busy, onChange, onRemove, onReplace }) {
  const swap = React.useRef(null);
  const [playing, setPlaying] = React.useState(false);
  const Icon = (GROUPS.find(g => g[0] === item.group) || GROUPS[GROUPS.length - 1])[2];
  const isVideo = item.kind === "file" && /^video\//.test(item.type);
  const ext = (item.name || "").split(".").pop().toUpperCase();
  const kindInfo = item.kind === "link" ? new URL(item.url).hostname.replace(/^www\./, "") : [item.w && item.h ? `${item.w} × ${item.h}` : ext, item.size ? sizeLabel(item.size) : ""].filter(Boolean).join(", ");
  const meta = item.week ? `Week ${item.week}, ${kindInfo}` : kindInfo;
  const picture = item.thumb && <img src={`/api/resources?thumb=${item.id}`} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />;
  return (
    <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "hidden", display: "flex", flexDirection: "column", minWidth: 0 }}>
      {item.thumb && (
        <div style={{ height: 168, background: "#101112", position: "relative" }}>
          {playing ? <video src={fileUrl(item.id)} controls autoPlay playsInline style={{ width: "100%", height: "100%", display: "block" }} />
            : isVideo ? (
              <button onClick={() => setPlaying(true)} aria-label={`Play ${item.title}`} style={{ all: "unset", cursor: "pointer", display: "block", width: "100%", height: "100%" }}>
                {picture}
                <span style={{ position: "absolute", inset: 0, margin: "auto", width: 48, height: 48, borderRadius: "50%", background: "rgba(16,17,18,0.8)", display: "flex", alignItems: "center", justifyContent: "center" }}><Play size={20} color="#fff" fill="#fff" /></span>
              </button>
            ) : <a href={fileUrl(item.id)} target="_blank" rel="noreferrer" aria-label={`Open ${item.title}`} style={{ display: "block", height: "100%" }}>{picture}</a>}
        </div>
      )}
      <div style={{ padding: "12px 13px 13px", display: "flex", flexDirection: "column", gap: 10, flex: 1 }}>
        <div style={{ display: "flex", gap: 9, alignItems: "flex-start" }}>
          {!item.thumb && <Icon size={18} color={C.accentLight} style={{ flexShrink: 0, marginTop: 1 }} />}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: C.cream, lineHeight: 1.35, overflowWrap: "anywhere" }}>{item.title}</div>
            <div style={{ fontSize: 12, color: "#a3a7ad", marginTop: 3 }}>{meta}</div>
          </div>
        </div>
        <div style={{ marginTop: "auto", display: "flex", gap: 8, flexWrap: "wrap" }}>
          {item.kind === "link"
            ? <a href={item.url} target="_blank" rel="noreferrer" style={{ ...solid, flex: 1 }}><ExternalLink size={14} />Open</a>
            : <a href={fileUrl(item.id, true)} download={item.name} style={{ ...solid, flex: 1 }}><Download size={14} />Download</a>}
        </div>
        {admin && (
          <div style={{ display: "flex", flexDirection: "column", gap: 7, borderTop: `1px solid ${C.border}`, paddingTop: 10 }}>
            <input aria-label="Name leaders see" defaultValue={item.title} key={item.title} onBlur={e => { const t = e.target.value.trim(); if (t && t !== item.title) onChange({ title: t }); }} style={field()} />
            <div style={{ display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap" }}>
              <select aria-label="Section" value={item.group} onChange={e => onChange({ group: e.target.value })} style={{ ...field(), flex: "1 0 100%", padding: "7px 8px" }}>
                {GROUPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <select aria-label="Week" value={item.week || 0} onChange={e => onChange({ week: Number(e.target.value) })} style={{ ...field(), flex: 1, padding: "7px 8px" }}>
                <option value={0}>All weeks</option>
                {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>Week {i + 1}</option>)}
              </select>
              {item.kind === "file" && <>
                <input ref={swap} type="file" hidden aria-label={`New version of ${item.title}`} onChange={e => { const f = e.target.files[0]; e.target.value = ""; if (f) onReplace(f); }} />
                <button onClick={() => swap.current.click()} disabled={busy} style={{ ...ghost, flex: "1 0 100%", order: 1, opacity: busy ? 0.6 : 1 }}><Upload size={14} />Replace with new version</button>
              </>}
              <button onClick={onRemove} aria-label={`Remove ${item.title}`} style={{ ...ghost, padding: 0, width: 40, flexShrink: 0 }}><Trash2 size={15} /></button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function AddPanel({ onFiles, onLink, progress }) {
  const input = React.useRef(null);
  const [over, setOver] = React.useState(false);
  const [link, setLink] = React.useState(null);
  const saveLink = () => {
    let url = link.url.trim();
    if (url && !/^https?:\/\//i.test(url)) url = "https://" + url;
    url = url.replace(/^http:/i, "https:");
    try { if (!new URL(url).hostname.includes(".")) throw 0; } catch (_e) { return setLink({ ...link, error: "Paste the whole web address." }); }
    onLink({ title: link.title.trim() || new URL(url).hostname, url, group: link.group });
    setLink(null);
  };
  return (
    <div onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); onFiles([...e.dataTransfer.files]); }}
      style={{ border: `1.5px dashed ${over ? C.accentLight : C.border}`, background: over ? C.accentBg : "transparent", borderRadius: 14, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
      <input ref={input} type="file" multiple hidden onChange={e => { onFiles([...e.target.files]); e.target.value = ""; }} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button onClick={() => input.current.click()} disabled={!!progress} style={{ ...solid, opacity: progress ? 0.6 : 1 }}><Upload size={14} />{progress || "Add files"}</button>
        <button onClick={() => setLink(link ? null : { title: "", url: "", group: "document" })} style={ghost}><Link2 size={14} />Add a link</button>
      </div>
      <div style={{ fontSize: 12.5, color: "#a3a7ad", lineHeight: 1.5 }}>Choose several at once, or drag them here. They sort themselves into sections. Up to 24 MB each; add anything bigger as a link. If you edit in Pages, export a PDF or Word copy so every leader can open it.</div>
      {link && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <input aria-label="Link name" placeholder="Name leaders will see" value={link.title} onChange={e => setLink({ ...link, title: e.target.value })} style={field()} />
          <input aria-label="Web address" placeholder="https://" inputMode="url" value={link.url} onChange={e => setLink({ ...link, url: e.target.value, error: "" })} style={field()} />
          <select aria-label="Section" value={link.group} onChange={e => setLink({ ...link, group: e.target.value })} style={field()}>{GROUPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          {link.error && <div role="alert" style={{ fontSize: 12.5, color: "#e07a5f" }}>{link.error}</div>}
          <button onClick={saveLink} style={{ ...solid, alignSelf: "flex-start" }}>Save link</button>
        </div>
      )}
    </div>
  );
}

/* ── Files ── */
function Files({ admin }) {
  const [data, setData] = React.useState(null);
  const [error, setError] = React.useState("");
  const [pickId, setPickId] = React.useState(null);
  const [group, setGroup] = React.useState("all");
  const [week, setWeek] = React.useState(-1); // -1 = everything
  const [progress, setProgress] = React.useState("");
  const [askDelete, setAskDelete] = React.useState(null);
  const latest = React.useRef(null); // the newest list, so quick edits during an upload aren't lost
  const saving = React.useRef(Promise.resolve());

  const load = React.useCallback(() => {
    setError("");
    call("/api/resources").then(d => { latest.current = d; setData(d); }).catch(e => setError(e.message));
  }, []);
  React.useEffect(load, [load]);

  if (error && !data) return <div style={{ color: C.cream, fontSize: 14 }}>{error} <button onClick={load} style={ghost}>Try again</button></div>;
  if (!data) return <p style={{ color: "#a3a7ad", fontSize: 14 }}>Loading resources…</p>;

  // Saves run one after another so an older list can't land on top of a newer one
  function update(fn) {
    const next = { series: fn(latest.current.series) };
    latest.current = next; setData(next);
    saving.current = saving.current.then(() => post("/api/resources?action=save", latest.current)).then(() => { setError(""); return true; }, e => { setError(`Not saved: ${e.message}`); return false; });
    return saving.current;
  }
  const series = data.series.find(s => s.id === pickId) || data.series[0];
  const updateSeries = (id, fn) => update(list => list.map(s => s.id === id ? fn(s) : s));

  function addSeries() {
    const s = { id: newId(), title: "New series", dates: "", note: "", items: [] };
    update(list => [s, ...list]); setPickId(s.id); setGroup("all"); setWeek(-1);
  }
  async function addFiles(files) {
    const sid = series.id, problems = [], added = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      setProgress(`Uploading ${i + 1} of ${files.length}…`);
      if (f.size > MAX_FILE) { problems.push(`${f.name} is over 24 MB. Add it as a link instead.`); continue; }
      try {
        const file = await uploadFile(f);
        added.push({ ...file, group: guessGroup(f.name, f.type, file.w, file.h), week: guessWeek(f.name), title: titleFrom(f.name) });
      } catch (e) { problems.push(`${f.name}: ${e.message}`); }
    }
    if (added.length) await updateSeries(sid, s => ({ ...s, items: [...s.items, ...added] }));
    setProgress(""); setGroup("all"); setWeek(-1); // show everything, so new files are never hidden by a filter
    if (problems.length) setError(problems.join(" "));
  }
  // An edited copy takes the old one's place, keeping its name, section and week
  async function replaceFile(item, f) {
    if (f.size > MAX_FILE) return setError(`${f.name} is over 24 MB. Add it as a link instead.`);
    const sid = series.id;
    setProgress("Replacing…"); setError("");
    try {
      const file = await uploadFile(f);
      let saved = true;
      await updateSeries(sid, s => ({ ...s, items: s.items.map(x => x.id === item.id ? { ...x, w: 0, h: 0, ...file } : x) })).then(ok => { saved = ok; });
      if (saved) removeFiles([item]); // the old copy goes only once the new one is in the list
    } catch (e) { setError(`${f.name}: ${e.message}`); }
    setProgress("");
  }
  function removeFiles(items) {
    const ids = items.filter(x => x.kind === "file").map(x => x.id);
    if (ids.length) saving.current.then(() => post("/api/resources?action=remove", { ids })).catch(() => {});
  }
  function doDelete() {
    const { item } = askDelete;
    if (item) { updateSeries(series.id, s => ({ ...s, items: s.items.filter(x => x.id !== item.id) })); removeFiles([item]); }
    else { update(list => list.filter(s => s.id !== series.id)); removeFiles(series.items); setPickId(null); }
    setAskDelete(null);
  }

  const weeks = series ? [...new Set(series.items.map(x => x.week || 0))].filter(Boolean).sort((a, b) => a - b) : [];
  const inWeek = x => week === -1 || !weeks.includes(week) || (x.week || 0) === week;
  const shown = series ? GROUPS.filter(([g]) => group === "all" || group === g).map(([g, label]) => [g, label, series.items.filter(x => x.group === g && inWeek(x))]).filter(x => x[2].length) : [];
  const chip = on => ({ ...btn, padding: "7px 13px", borderRadius: 20, border: `1px solid ${on ? C.accent : C.border}`, background: on ? C.accentBg : "none", color: on ? C.accentLight : "#a3a7ad", whiteSpace: "nowrap" });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {(data.series.length > 1 || admin) && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {data.series.length > 0 && (
            <select aria-label="Series" value={series ? series.id : ""} onChange={e => { setPickId(e.target.value); setGroup("all"); setWeek(-1); }} style={{ ...field(), flex: "1 1 180px", width: "auto" }}>
              {data.series.map(s => <option key={s.id} value={s.id}>{s.title}{s.dates ? ` (${s.dates})` : ""}</option>)}
            </select>
          )}
          {admin && <button onClick={addSeries} style={ghost}><Plus size={14} />New series</button>}
        </div>
      )}
      {error && <div role="alert" style={{ fontSize: 13, color: "#f0a08a", lineHeight: 1.5 }}>{error}</div>}
      {!series ? (
        <p style={{ color: "#a3a7ad", fontSize: 14, lineHeight: 1.55 }}>{admin ? "Add your first series to start putting files here for your leaders." : "Nothing here yet. Files for the next series will show up on this page."}</p>
      ) : (
        <>
          {admin ? (
            <div key={series.id} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 8 }}>
              <input aria-label="Series name" defaultValue={series.title} onBlur={e => { const v = e.target.value.trim(); if (v && v !== series.title) updateSeries(series.id, s => ({ ...s, title: v })); }} style={field()} />
              <input aria-label="Dates" placeholder="Dates, e.g. Jan 10 to 31" defaultValue={series.dates} onBlur={e => { const v = e.target.value.trim(); if (v !== series.dates) updateSeries(series.id, s => ({ ...s, dates: v })); }} style={field()} />
              <textarea aria-label="Note to leaders" rows={2} placeholder="Short note to leaders (optional)" defaultValue={series.note} onBlur={e => { const v = e.target.value.trim(); if (v !== series.note) updateSeries(series.id, s => ({ ...s, note: v })); }} style={{ ...field(), gridColumn: "1 / -1", resize: "vertical", lineHeight: 1.5 }} />
            </div>
          ) : (
            <div>
              <h2 style={{ ...heading, fontSize: 24, fontWeight: 800 }}>{series.title}</h2>
              {series.dates && <div style={{ fontSize: 13, color: "#a3a7ad", marginTop: 4 }}>{series.dates}</div>}
              {series.note && <p style={{ margin: "10px 0 0", fontSize: 14, color: "#e6e3dc", lineHeight: 1.55, whiteSpace: "pre-wrap", maxWidth: "65ch" }}>{series.note}</p>}
            </div>
          )}
          {admin && <AddPanel onFiles={addFiles} progress={progress} onLink={l => { setGroup("all"); setWeek(-1); updateSeries(series.id, s => ({ ...s, items: [...s.items, { id: newId(), kind: "link", at: Date.now(), ...l }] })); }} />}
          {weeks.length > 0 && (
            <div role="group" aria-label="Week" style={{ display: "flex", gap: 7, overflowX: "auto", scrollbarWidth: "none", margin: "0 -20px -6px", padding: "0 20px" }}>
              {[-1, ...weeks].map(w => <button key={w} aria-pressed={week === w} onClick={() => setWeek(w)} style={chip(week === w)}>{w === -1 ? "Whole series" : `Week ${w}`}</button>)}
            </div>
          )}
          {series.items.length > 0 && (
            <div role="group" aria-label="Show" style={{ display: "flex", gap: 7, overflowX: "auto", scrollbarWidth: "none", margin: "0 -20px", padding: "0 20px" }}>
              {[["all", "Everything"], ...GROUPS].filter(([g]) => g === "all" || series.items.some(x => x.group === g)).map(([g, label]) => <button key={g} aria-pressed={group === g} onClick={() => setGroup(g)} style={chip(group === g)}>{label}</button>)}
            </div>
          )}
          {!series.items.length && !admin && <p style={{ color: "#a3a7ad", fontSize: 14 }}>Files for this series will show up here soon.</p>}
          {shown.map(([g, label, items]) => (
            <section key={g}>
              <h3 style={{ ...heading, fontSize: 16, fontWeight: 700, margin: "4px 0 10px" }}>{label}</h3>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 190px), 1fr))", gap: 12 }}>
                {items.map(item => <ItemCard key={item.id} item={item} admin={admin} busy={!!progress} onReplace={f => replaceFile(item, f)} onRemove={() => setAskDelete({ item })} onChange={ch => updateSeries(series.id, s => ({ ...s, items: s.items.map(x => x.id === item.id ? { ...x, ...ch } : x) }))} />)}
              </div>
            </section>
          ))}
          {series.items.length > 0 && !shown.length && <p style={{ color: "#a3a7ad", fontSize: 14 }}>Nothing in this section for Week {week} yet.</p>}
          {admin && <button onClick={() => setAskDelete({})} style={{ ...quiet, alignSelf: "flex-start" }}>Delete this series and its files</button>}
        </>
      )}
      {askDelete && (
        <div style={S.modalOverlay} onClick={() => setAskDelete(null)}>
          <div role="dialog" aria-modal="true" aria-label="Confirm delete" style={S.modalBox} onClick={e => e.stopPropagation()}>
            <p style={S.modalTitle}>Delete “{askDelete.item ? askDelete.item.title : series.title}”?</p>
            <p style={{ margin: 0, fontSize: 13.5, color: C.cream, lineHeight: 1.5 }}>{askDelete.item ? "Leaders won’t be able to open it anymore." : `All ${series.items.length} items in this series will be deleted, and its message tab will go away.`} This can’t be undone.</p>
            <div style={S.modalBtns}><button autoFocus onClick={() => setAskDelete(null)} style={ghost}>Keep it</button><button onClick={doDelete} style={{ ...solid, background: C.orange, color: "#fff" }}>Delete</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Leader message board ── */
function Composer({ placeholder, label, onSend, small }) {
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  async function send() {
    if (!text.trim() || busy) return;
    setBusy(true); setError("");
    try { await onSend(text.trim()); setText(""); } catch (e) { setError(e.message); }
    setBusy(false);
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <textarea aria-label={placeholder} placeholder={placeholder} value={text} maxLength={2000} rows={small ? 2 : 3} onChange={e => setText(e.target.value)} style={{ ...field(), resize: "vertical", lineHeight: 1.5 }} />
      {error && <div role="alert" style={{ fontSize: 12.5, color: "#f0a08a" }}>{error}</div>}
      <button onClick={send} disabled={busy || !text.trim()} style={{ ...solid, alignSelf: "flex-start", opacity: busy || !text.trim() ? 0.5 : 1 }}>{busy ? "Sending…" : label}</button>
    </div>
  );
}

function Message({ m, onRemove }) {
  const [sure, setSure] = React.useState(false);
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
        <b style={{ color: m.staff ? "#e6b34a" : C.cream, fontWeight: 600 }}>{m.author}</b>
        <span style={{ color: "#a3a7ad", fontSize: 12 }}>{timeAgo(m.at)}</span>
        {m.mine && <button onClick={() => sure ? onRemove(m) : setSure(true)} onBlur={() => setSure(false)} style={{ ...quiet, marginLeft: "auto", color: sure ? "#f0a08a" : "#a3a7ad" }}>{sure ? "Tap again to delete" : "Delete"}</button>}
      </div>
      <p style={{ margin: "4px 0 0", fontSize: 14, color: "#e6e3dc", lineHeight: 1.55, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{m.text}</p>
    </div>
  );
}

// Which rooms this device has read: { room: time }
function readSeen() { try { return JSON.parse(lsGet(BOARD_SEEN_KEY) || "{}") || {}; } catch (_e) { return {}; } }
function markSeen(room, at) {
  const seen = readSeen();
  if (at > (Number(seen[room]) || 0)) lsSet(BOARD_SEEN_KEY, JSON.stringify({ ...seen, [room]: at }));
  window.dispatchEvent(new Event("lp-board-seen"));
}

// The same Leader Note as the Pray tab. Admins can write it here too.
function NoteBox({ admin }) {
  const [note, setNote] = React.useState(null);
  const [editing, setEditing] = React.useState(false);
  React.useEffect(() => {
    const load = () => fetch("/api/data?key=devotional", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(setNote).catch(() => {});
    load();
    window.addEventListener("lp-devo-updated", load);
    return () => window.removeEventListener("lp-devo-updated", load);
  }, []);
  return (
    <div>
      {!editing && <LeaderNote note={note} />}
      {admin && <button onClick={() => setEditing(!editing)} style={ghost}>{editing ? "Close leader note" : note ? "Change leader note" : "Write a leader note"}</button>}
      {editing && <div style={{ margin: "0 -20px" }}><DevotionalEditor /></div>}
    </div>
  );
}

function Board({ admin, newRooms }) {
  const [rooms, setRooms] = React.useState(null);
  const [room, setRoom] = React.useState(null);
  const [error, setError] = React.useState("");
  const loadRooms = React.useCallback(() => {
    call("/api/resources").then(d => {
      const list = [...d.series.map(s => [s.id, s.title]), ["general", "General"]];
      setRooms(list); setError(""); setRoom(r => list.some(x => x[0] === r) ? r : list[0][0]); // the newest series opens first
    }).catch(e => setError(e.message));
  }, []);
  React.useEffect(loadRooms, [loadRooms]);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 640 }}>
      <NoteBox admin={admin} />
      {error && !rooms && <div role="alert" style={{ fontSize: 13, color: "#f0a08a" }}>{error} <button onClick={loadRooms} style={quiet}>Try again</button></div>}
      {rooms && (
        <div role="tablist" aria-label="Messages by series" style={{ display: "flex", gap: 4, overflowX: "auto", scrollbarWidth: "none", borderBottom: `1px solid ${C.border}` }}>
          {rooms.map(([id, title]) => (
            <button key={id} role="tab" aria-selected={room === id} onClick={() => setRoom(id)} style={{ ...btn, borderRadius: 0, flexShrink: 0, background: "none", border: "none", borderBottom: `2px solid ${room === id ? C.accent : "transparent"}`, color: room === id ? C.cream : "#a3a7ad", whiteSpace: "nowrap" }}>
              {title}{newRooms.includes(id) && room !== id && <span aria-label="new" style={{ width: 8, height: 8, borderRadius: "50%", background: C.orange }} />}
            </button>
          ))}
        </div>
      )}
      {rooms && room && <Room key={room} room={room} title={rooms.find(x => x[0] === room)[1]} admin={admin} />}
    </div>
  );
}

function Room({ room, title, admin }) {
  const [posts, setPosts] = React.useState(null);
  const [error, setError] = React.useState("");
  const [replyTo, setReplyTo] = React.useState(null);
  const [author, setAuthor] = React.useState(() => lsGet("lp-devo-author") || "");
  const [notify, setNotify] = React.useState(false);
  const url = `/api/board?room=${room}`;
  const load = React.useCallback(() => {
    call(url).then(d => {
      setPosts(d); setError("");
      markSeen(room, Math.max(0, ...d.flatMap(p => [p.at, ...p.replies.map(r => r.at)])));
    }).catch(e => setError(e.message));
  }, [url, room]);
  React.useEffect(() => {
    load();
    const again = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", again);
    return () => document.removeEventListener("visibilitychange", again);
  }, [load]);

  async function send(text, re) {
    const { message } = await post(`${url}&action=post`, { text, re, author: author.trim() });
    if (admin) lsSet("lp-devo-author", author.trim() || null);
    markSeen(room, message.at);
    setPosts(list => re ? list.map(p => p.id === re ? { ...p, replies: [...p.replies, message] } : p) : [{ ...message, replies: [] }, ...(list || [])]);
    setReplyTo(null);
    if (admin && notify && !re) { post("/api/push?action=broadcast", { title: `${message.author}: ${room === "general" ? "message for leaders" : title}`, body: text.slice(0, 170), url: "/leaders#board" }).catch(() => {}); setNotify(false); }
  }
  async function remove(m) {
    try {
      await post(`${url}&action=remove`, { id: m.id });
      setPosts(list => m.re ? list.map(p => p.id === m.re ? { ...p, replies: p.replies.filter(r => r.id !== m.id) } : p) : list.filter(p => p.id !== m.id));
    } catch (e) { setError(e.message); }
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {admin && <input aria-label="Your name" placeholder="Your name, e.g. Pastor Scott" value={author} onChange={e => setAuthor(e.target.value)} style={field()} />}
        <Composer placeholder={room === "general" ? "Message all leaders" : `Message leaders about ${title}`} label="Post message" onSend={t => send(t)} />
        {admin && <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: C.cream, cursor: "pointer", minHeight: 32 }}><input type="checkbox" checked={notify} onChange={e => setNotify(e.target.checked)} style={{ accentColor: C.accent, width: 16, height: 16 }} />Notify leaders who have reminders on</label>}
        <div style={{ fontSize: 12.5, color: "#a3a7ad", lineHeight: 1.5 }}>Every signed-in leader can read this. Keep private things about students off the board.</div>
      </div>
      {error && <div role="alert" style={{ fontSize: 13, color: "#f0a08a" }}>{error} <button onClick={load} style={quiet}>Try again</button></div>}
      {!posts && !error && <p style={{ color: "#a3a7ad", fontSize: 14 }}>Loading messages…</p>}
      {posts && !posts.length && <p style={{ color: "#a3a7ad", fontSize: 14 }}>{room === "general" ? "No messages here yet. Use this tab for anything that isn’t about one series." : `No messages about ${title} yet.`}</p>}
      {(posts || []).map(p => (
        <article key={p.id} style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, padding: "10px 14px 12px", display: "flex", flexDirection: "column", gap: 10 }}>
          <Message m={p} onRemove={remove} />
          {p.replies.map(r => <div key={r.id} style={{ marginLeft: 14, paddingTop: 8, borderTop: `1px solid ${C.border}` }}><Message m={r} onRemove={remove} /></div>)}
          {replyTo === p.id ? <Composer small placeholder={`Reply to ${p.author}`} label="Reply" onSend={t => send(t, p.id)} /> : <button onClick={() => setReplyTo(p.id)} style={{ ...quiet, alignSelf: "flex-start", color: C.accentLight, fontWeight: 600, padding: "6px 0" }}>Reply</button>}
        </article>
      ))}
    </div>
  );
}

/* ── New-message dots: the rooms with something this device hasn't read ── */
export function useBoardNew() {
  const [latest, setLatest] = React.useState({});
  const [seen, setSeen] = React.useState(readSeen);
  React.useEffect(() => {
    let on = true;
    fetch("/api/board?latest=1", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(d => { if (on && d) setLatest(d); }).catch(() => {});
    const reread = () => setSeen(readSeen());
    window.addEventListener("lp-board-seen", reread);
    return () => { on = false; window.removeEventListener("lp-board-seen", reread); };
  }, []);
  return Object.keys(latest).filter(r => latest[r] > (Number(seen[r]) || 0));
}

export function LeaderResources({ admin, boardNew }) {
  const [tab, setTab] = React.useState(() => window.location.hash === "#board" ? "board" : "files");
  const pick = t => { setTab(t); window.history.replaceState(null, "", t === "board" ? "#board" : "#resources"); };
  const seg = on => ({ ...btn, flex: 1, border: "none", background: on ? C.surface : "none", color: on ? C.cream : "#a3a7ad" });
  return (
    <div style={{ padding: "16px 20px 40px", display: "flex", flexDirection: "column", gap: 18 }}>
      <div role="tablist" aria-label="Leader resources" style={{ display: "flex", background: C.faint, borderRadius: 11, padding: 3, maxWidth: 420 }}>
        <button role="tab" aria-selected={tab === "files"} onClick={() => pick("files")} style={seg(tab === "files")}><FileText size={14} />Files</button>
        <button role="tab" aria-selected={tab === "board"} onClick={() => pick("board")} style={seg(tab === "board")}><MessageCircle size={14} />Messages{boardNew.length > 0 && tab !== "board" && <span aria-label="new" style={{ width: 8, height: 8, borderRadius: "50%", background: C.orange }} />}</button>
      </div>
      {tab === "files" ? <Files admin={admin} /> : <Board admin={admin} newRooms={boardNew} />}
    </div>
  );
}
