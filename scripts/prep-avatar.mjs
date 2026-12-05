// Prepares an Avaturn avatar for the mock interview's 3D interviewers (js/interviewer3d.js), run by hand:
//   npm install --no-save @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 @gltf-transform/functions@4.5.1 meshoptimizer sharp
//   node scripts/prep-avatar.mjs <avaturn-export.glb> icons/interviewers/<name>.glb
// The export must be an Avaturn T2 avatar ("Avatar (T-Pose)"): separate Head / Teeth / Tongue meshes with the ARKit face
// shapes and the 15 viseme_* mouth shapes TalkingHead uses, eyeballs and LeftEye / RightEye bones. A T1 avatar (one
// avaturn_body mesh, static face) cannot talk: the script stops. Nadhem's T2 export had no visemes; they were built
// from its ARKit shapes in the private 3D-AVATAR repository. Amal's export (2026-12-05) has them already.
// What it does: checks the above, removes unused data, textures to WebP at most 768 px (no visible loss at the interviewer's size), then quantized geometry and
// meshopt compression (EXT_meshopt_compression, decoded by three.js's GLTFLoader with its MeshoptDecoder). Face shapes,
// their names (mesh extras.targetNames) and the skeleton are kept as they are.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, quantize, meshopt, textureCompress } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
import sharp from "sharp";

const [input, output] = process.argv.slice(2);
if (!input || !output) { console.error("usage: node scripts/prep-avatar.mjs <in.glb> <out.glb>"); process.exit(1); }
const VISEMES = ["sil", "PP", "FF", "TH", "DD", "kk", "CH", "SS", "nn", "RR", "aa", "E", "I", "O", "U"].map((v) => `viseme_${v}`);

await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(input);
const root = doc.getRoot();

// Checks: a talking head (visemes on the head mesh), eye bones.
const shapes = (mesh) => mesh.getExtras()?.targetNames || [];
const head = root.listMeshes().find((m) => VISEMES.every((v) => shapes(m).includes(v)));
const bones = new Set(root.listNodes().map((n) => n.getName()));
const missing = [!head && "a head mesh with the 15 viseme_* shapes (export a T2 avatar)", ...["Hips", "Head", "LeftEye", "RightEye"].filter((b) => !bones.has(b)).map((b) => `bone ${b}`)].filter(Boolean);
if (missing.length) { console.error(`Not usable as a talking interviewer: missing ${missing.join(", ")}.`); process.exit(2); }
console.log(`head: ${head.getName()} (${shapes(head).length} face shapes); meshes with face shapes: ${root.listMeshes().filter((m) => shapes(m).length).map((m) => m.getName()).join(", ")}`);

await doc.transform(
  dedup(), prune(),
  textureCompress({ encoder: sharp, targetFormat: "webp", resize: [768, 768], quality: 80 }),
  quantize(),
  meshopt({ encoder: MeshoptEncoder, level: "medium" }),
);
await io.write(output, doc);
const { statSync } = await import("node:fs");
console.log(`${output}: ${(statSync(output).size / 1e6).toFixed(2)} MB (from ${(statSync(input).size / 1e6).toFixed(2)} MB)`);
