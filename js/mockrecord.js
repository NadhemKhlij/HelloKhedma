// Recording of a mock interview on the device ("Record the interview to watch it again", opt-in, js/mock.js): a
// MediaRecorder on the room's microphone and camera, kept in this browser's IndexedDB ("hk-mock-media", the newest KEEP
// interviews; preview builds use their own database), never uploaded. The interviewer's voice is not in it (the browser
// speaks it, outside the stream): the questions are chapters instead.
// - startRecording(stream) -> { mark(label), stop() -> Promise<{ blob, type, video, chapters } | null> } | null
// - saveRecording(id, r), loadRecording(id) -> { blob, type, video, chapters } | null, deleteRecording(id)
//   (all resolve quietly to null / nothing when IndexedDB is unavailable, e.g. some private windows)
import { PREVIEW } from "./lib.js";

const DB = `${PREVIEW ? "preview-" : ""}hk-mock-media`, STORE = "recordings", KEEP = 2;
const TYPES = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4",
  "audio/webm;codecs=opus", "audio/webm", "audio/mp4"];

export function startRecording(stream) {
  if (!window.MediaRecorder || !stream?.getTracks().length) return null;
  const video = stream.getVideoTracks().length > 0;
  const type = TYPES.filter((x) => x.startsWith(video ? "video" : "audio")).find((x) => MediaRecorder.isTypeSupported?.(x)) || "";
  let rec;
  try { rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 600_000, audioBitsPerSecond: 64_000 }); }
  catch { return null; }
  const chunks = [], chapters = [], t0 = performance.now();
  rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
  try { rec.start(1000); } catch { return null; }
  return {
    mark(label) { chapters.push({ label, at: Math.max(0, (performance.now() - t0) / 1000 - 0.5) }); },
    stop() {
      return new Promise((resolve) => {
        const done = () => resolve(chunks.length ? { blob: new Blob(chunks, { type: rec.mimeType || type }), type: rec.mimeType || type, video, chapters } : null);
        if (rec.state === "inactive") { done(); return; }
        rec.onstop = done;
        try { rec.stop(); } catch { done(); }
      });
    },
  };
}

function open() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function run(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode), req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => { db.close(); resolve(req?.result); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
  });
}

export async function saveRecording(id, r) {
  if (!r?.blob) return;
  try {
    await run("readwrite", (s) => s.put({ id, at: Date.now(), ...r }));
    const keys = await run("readonly", (s) => s.getAllKeys());
    const old = (keys || []).map(Number).sort((a, b) => b - a).slice(KEEP); // ids are Date.now(): newest first
    for (const k of old) await run("readwrite", (s) => s.delete(k));
  } catch (err) { console.warn("recording not saved:", err?.message || err); }
}
export async function loadRecording(id) {
  try { return (await run("readonly", (s) => s.get(id))) || null; } catch { return null; }
}
export async function deleteRecording(id) {
  try { await run("readwrite", (s) => s.delete(id)); } catch { /* nothing to delete */ }
}
