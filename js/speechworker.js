// Speech-to-text worker of the mock interview (js/speech.js): Whisper base (quantized) run by transformers.js on ONNX
// Runtime Web (WebAssembly), all served by this site from js/vendor/whisper/ (scripts/copy-whisper.mjs, built at deploy).
// Nothing is fetched from a model hub or CDN, and the audio never leaves the browser. transformers.js keeps the model
// in the browser cache ("transformers-cache") after the first download (about 100 MB with the engine).
// Messages in:  { id, type: "load" }  ·  { id, type: "transcribe", audio: Float32Array (16 kHz mono), lang: "french" | "english" }
// Messages out: { id, ok: true } · { id, text } · { id, error } · { progress: 0..1 } while the model files download (each
// whole per cent once; transformers.js "progress_total", or the sum of its per-file "progress" events)
// transformers.js skips its "is this file on the site?" check when the model path is a full URL, so the path is given
// without the origin (works under /preview/<branch>/ too).
const BASE = new URL("./vendor/whisper/", import.meta.url);
const MODEL = "onnx-community/whisper-base";
let asr = null;

async function load() {
  if (asr) return asr;
  const { pipeline, env } = await import("./vendor/whisper/transformers.min.js");
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = new URL("models/", BASE).pathname;
  env.backends.onnx.wasm.wasmPaths = new URL("ort/", BASE).href;
  const files = new Map();
  let sent = -1;
  const report = (v) => { const pct = Math.floor(Math.min(1, v) * 100); if (pct > sent) { sent = pct; self.postMessage({ progress: pct / 100 }); } };
  const progress_callback = (e) => {
    if (e?.status === "progress_total" && e.total) report(e.loaded / e.total);
    else if (e?.status === "progress" && e.file && e.total) {
      files.set(e.file, [e.loaded, e.total]);
      let loaded = 0, total = 0;
      for (const [l, tt] of files.values()) { loaded += l; total += tt; }
      report(loaded / Math.max(total, 79e6)); // the model files weigh about 79 MB together
    }
  };
  asr = await pipeline("automatic-speech-recognition", MODEL, { dtype: "q8", device: "wasm", progress_callback });
  return asr;
}

self.onmessage = async ({ data }) => {
  const { id, type } = data || {};
  try {
    if (type === "load") { await load(); self.postMessage({ id, ok: true }); return; }
    if (type === "transcribe") {
      const run = await load();
      const out = await run(data.audio, { language: data.lang, task: "transcribe" });
      self.postMessage({ id, text: String(out?.text || "").trim() });
    }
  } catch (err) {
    self.postMessage({ id, error: String(err?.message || err) });
  }
};
