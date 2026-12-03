// Build step (npm run build): puts the face tracker of the mock interview's body language (#/mock, js/bodylang.js) into
// js/vendor/mediapipe/ (gitignored), so the site serves it itself: no CDN is called at run time and the camera picture
// never leaves the browser. js/bodylang.js loads it only when the learner turns the camera on.
// 1. MediaPipe Tasks Vision (Apache-2.0, @mediapipe/tasks-vision): vision_bundle.mjs and the WebAssembly engine
//    (wasm/vision_wasm_internal.js + .wasm, about 15 MB), from the npm package tarball.
// 2. Face Landmarker model (Google, Apache-2.0), float16, about 3.8 MB, from Google's MediaPipe model storage.
// Every download is checked (npm: sha512 integrity of the tarball; model: SHA-256) before it is kept; files already
// present with the right hash are not downloaded again (CI caches the folder). In CI (env CI set) a failure stops the
// build; locally it only warns (the interview then works without the body language measures).
// Changing a version: update the version, the integrity string (npm view @mediapipe/tasks-vision@<v> dist.integrity)
// and the model's SHA-256 (sha256sum of the downloaded file) together.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { dirname } from "node:path";

const TO = "js/vendor/mediapipe/";
const PKG = { pkg: "@mediapipe/tasks-vision", version: "1.2.3",
  integrity: "sha512-sxJyfhbN+EamexhaaCmUlw7v8vWWMum7VDsORe6d4c8Dk/xlI4qiIgoSw9cE9hpvYhVRRVLIA8y605FbqWkNeQ==",
  files: { "package/vision_bundle.mjs": "vision_bundle.mjs", "package/wasm/vision_wasm_internal.js": "wasm/vision_wasm_internal.js",
    "package/wasm/vision_wasm_internal.wasm": "wasm/vision_wasm_internal.wasm" } };
const MODEL = { url: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
  file: "face_landmarker.task", sha256: "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff" };

const sha = (algo, buf, enc = "hex") => createHash(algo).update(buf).digest(enc);
const save = (rel, buf) => { mkdirSync(dirname(TO + rel), { recursive: true }); writeFileSync(TO + rel, buf); };
const have = (rel, sha256) => existsSync(TO + rel) && sha("sha256", readFileSync(TO + rel)) === sha256;

async function get(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (err) {
      if (attempt === 3) throw err;
      await new Promise((ok) => setTimeout(ok, 2000 * attempt));
    }
  }
}

// The files of a .tgz (ustar): 512-byte headers, data padded to 512 bytes. Only regular files are kept.
function untar(tgz) {
  const tar = gunzipSync(tgz), out = new Map();
  for (let at = 0; at + 512 <= tar.length;) {
    const head = tar.subarray(at, at + 512);
    if (head.every((b) => b === 0)) break;
    const field = (from, len) => head.subarray(from, from + len).toString("utf8").replace(/\0.*$/s, "");
    const name = [field(345, 155), field(0, 100)].filter(Boolean).join("/");
    const size = parseInt(field(124, 12).trim() || "0", 8), type = field(156, 1);
    if (type === "0" || type === "") out.set(name, tar.subarray(at + 512, at + 512 + size));
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

const STAMP = TO + "npm-files.json";
const stamps = existsSync(STAMP) ? JSON.parse(readFileSync(STAMP, "utf8")) : {};
let failed = 0;
const key = `${PKG.pkg}@${PKG.version}`;
if (!Object.values(PKG.files).every((rel) => stamps[key]?.[rel] && have(rel, stamps[key][rel]))) {
  const url = `https://registry.npmjs.org/${PKG.pkg}/-/${PKG.pkg.split("/").pop()}-${PKG.version}.tgz`;
  try {
    const tgz = await get(url);
    const [algo, want] = PKG.integrity.split("-");
    if (sha(algo, tgz, "base64") !== want) throw new Error("integrity does not match");
    const inside = untar(tgz);
    stamps[key] = {};
    for (const [from, rel] of Object.entries(PKG.files)) {
      const buf = inside.get(from);
      if (!buf) throw new Error(`${from} is not in the package`);
      save(rel, buf);
      stamps[key][rel] = sha("sha256", buf);
      console.log(`copy-mediapipe: ${rel} (${(buf.length / 1e6).toFixed(1)} MB)`);
    }
  } catch (err) {
    failed++;
    delete stamps[key];
    console.warn(`copy-mediapipe: could not get ${key} from ${url}: ${err.message}`);
  }
}
mkdirSync(TO, { recursive: true });
writeFileSync(STAMP, JSON.stringify(stamps, null, 1));

if (!have(MODEL.file, MODEL.sha256)) {
  try {
    const buf = await get(MODEL.url);
    if (sha("sha256", buf) !== MODEL.sha256) throw new Error("SHA-256 does not match");
    save(MODEL.file, buf);
    console.log(`copy-mediapipe: ${MODEL.file} (${(buf.length / 1e6).toFixed(1)} MB)`);
  } catch (err) {
    failed++;
    console.warn(`copy-mediapipe: could not get the face model from ${MODEL.url}: ${err.message}`);
  }
}

if (failed && process.env.CI) { console.error(`copy-mediapipe: ${failed} file(s) missing, stopping the build.`); process.exit(1); }
if (failed) console.warn("copy-mediapipe: body language will not be measured in this local build (the interview still works).");
else console.log("copy-mediapipe: face tracker ready in " + TO);
