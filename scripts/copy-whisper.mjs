// Build step (npm run build): puts the speech-to-text engine of the mock interview (#/mock, js/speech.js) into
// js/vendor/whisper/ (gitignored), so the site serves it itself: no CDN or model hub is called at run time, and the
// learner's voice never leaves the browser. js/speechworker.js loads it only when someone answers by voice.
// 1. transformers.js (Apache-2.0, @huggingface/transformers): dist/transformers.min.js, the browser bundle that already
//    contains ONNX Runtime Web, taken from the npm package tarball.
// 2. ONNX Runtime Web (MIT): the WebAssembly build that bundle loads (ort-wasm-simd-threaded.asyncify.mjs + .wasm, about
//    27 MB), from the npm tarball of the exact version bundled in transformers.js.
// 3. Whisper base (OpenAI, Apache-2.0 ONNX export by onnx-community), quantized: config + tokenizer files and the
//    encoder / decoder (about 77 MB), from Hugging Face at a fixed revision.
// Every download is checked (npm: sha512 integrity of the tarball; model files: SHA-256) before it is kept; files already
// present with the right hash are not downloaded again (CI caches the folder). In CI (env CI set) a failure stops the
// build; locally it only warns (voice answers then do not work, typed answers still do).
// Changing a version: update the versions, integrity strings and hashes below together (npm view <pkg>@<v> dist.integrity;
// the model hashes are the "lfs.oid" of huggingface.co/api/models/<repo>/tree/<revision>/onnx, sha256sum for the JSON).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { dirname } from "node:path";

const TO = "js/vendor/whisper/";
const NPM = [
  { pkg: "@huggingface/transformers", version: "4.3.2",
    integrity: "sha512-V3+dqf3iWlRYJ9I9GreM3zGQd0lAXnnoPeddmkOQYWAEE4l/+Fi6p7tx/qVUJlKQgLXGim2W76rTOzz+eC0i7g==",
    files: { "package/dist/transformers.min.js": "transformers.min.js" } },
  { pkg: "onnxruntime-web", version: "1.31.0-dev.20260914-8d85527a0",
    integrity: "sha512-Iy7rtadoBgxS/LLvDr3QW38DB1PNXRnr0GJMcL0TAt7c9qjgVQl83UlGCVyeAnK2InpmW8Uc3PL8XIuqtDeF6g==",
    files: { "package/dist/ort-wasm-simd-threaded.asyncify.mjs": "ort/ort-wasm-simd-threaded.asyncify.mjs",
      "package/dist/ort-wasm-simd-threaded.asyncify.wasm": "ort/ort-wasm-simd-threaded.asyncify.wasm" } },
];
const MODEL = "onnx-community/whisper-base", REVISION = "27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c";
const MODEL_FILES = {
  "config.json": "f4d0608f7d918166da7edb3e188de5ef1bfe70d9802e785d271fd88111e9cf4b",
  "generation_config.json": "61070cf8de25b1e9256e8e102ded49d8d24a8369ed36ef84fdf21549e68125a0",
  "preprocessor_config.json": "a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d",
  "tokenizer.json": "27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566",
  "tokenizer_config.json": "2e036e4dbacfdeb7242c7d4ec4149f4a16e86026048f94d1637e3a8ee9c6a573",
  "onnx/encoder_model_quantized.onnx": "5862993336bf33acd23736071aae2b32261d3b1b2f37780194460d4ef974dd46",
  "onnx/decoder_model_merged_quantized.onnx": "fa3ef9902734ce5ae6f9ef2bdb2ba9a6c4b5785b09f4f420ce036573dc9d090b",
};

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

// Hashes of the files taken from npm tarballs, written after a checked extraction (so a rebuild skips the download).
const STAMP = TO + "npm-files.json";
const stamps = existsSync(STAMP) ? JSON.parse(readFileSync(STAMP, "utf8")) : {};
let failed = 0;

for (const { pkg, version, integrity, files } of NPM) {
  const key = `${pkg}@${version}`;
  if (Object.values(files).every((rel) => stamps[key]?.[rel] && have(rel, stamps[key][rel]))) continue;
  const url = `https://registry.npmjs.org/${pkg}/-/${pkg.split("/").pop()}-${version}.tgz`;
  try {
    const tgz = await get(url);
    const [algo, want] = integrity.split("-");
    if (sha(algo, tgz, "base64") !== want) throw new Error("integrity does not match");
    const inside = untar(tgz);
    stamps[key] = {};
    for (const [from, rel] of Object.entries(files)) {
      const buf = inside.get(from);
      if (!buf) throw new Error(`${from} is not in the package`);
      save(rel, buf);
      stamps[key][rel] = sha("sha256", buf);
      console.log(`copy-whisper: ${rel} (${(buf.length / 1e6).toFixed(1)} MB)`);
    }
  } catch (err) {
    failed++;
    delete stamps[key];
    console.warn(`copy-whisper: could not get ${key} from ${url}: ${err.message}`);
  }
}
mkdirSync(TO, { recursive: true });
writeFileSync(STAMP, JSON.stringify(stamps, null, 1));

for (const [file, sha256] of Object.entries(MODEL_FILES)) {
  const rel = `models/${MODEL}/${file}`;
  if (have(rel, sha256)) continue;
  const url = `https://huggingface.co/${MODEL}/resolve/${REVISION}/${file}`;
  try {
    const buf = await get(url);
    if (sha("sha256", buf) !== sha256) throw new Error("SHA-256 does not match");
    save(rel, buf);
    console.log(`copy-whisper: ${rel} (${(buf.length / 1e6).toFixed(1)} MB)`);
  } catch (err) {
    failed++;
    console.warn(`copy-whisper: could not get ${file} from ${url}: ${err.message}`);
  }
}

if (failed && process.env.CI) { console.error(`copy-whisper: ${failed} file(s) missing, stopping the build.`); process.exit(1); }
if (failed) console.warn("copy-whisper: voice answers will not work in this local build (typed answers still do).");
else console.log("copy-whisper: speech engine ready in " + TO);
