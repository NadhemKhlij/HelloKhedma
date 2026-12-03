// Build step (npm run build): puts the 3D interviewer's engine into js/vendor/ (gitignored), so the site serves it
// itself (no CDN at run time): TalkingHead (MIT, @met4citizen/talkinghead, js/vendor/talkinghead/: the class, its two
// helper modules and the English / French lip-sync rules) and the parts of three.js (MIT) it imports
// (js/vendor/three/: three.module.js, three.core.js and, under addons/, the loaders and helpers TalkingHead imports,
// found by following their import statements). index.html maps "three" and "three/addons/" to these files.
// Used by js/interviewer3d.js (the mock interview's 3D interviewer, loaded only when that interviewer is chosen).
// Versions are the exact devDependencies of package.json.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, normalize } from "node:path";

const THREE = "node_modules/three/", HEAD = "node_modules/@met4citizen/talkinghead/modules/";
const OUT_THREE = "js/vendor/three/", OUT_HEAD = "js/vendor/talkinghead/";
if (!existsSync(THREE) || !existsSync(HEAD)) {
  const msg = "copy-talkinghead: three or @met4citizen/talkinghead missing (npm install)";
  if (process.env.CI) throw new Error(msg);
  console.warn(`${msg}: the mock interview keeps the drawn interviewers.`);
  process.exit(0);
}
const copy = (from, to) => { mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, readFileSync(from)); };
const imports = (code) => [...code.matchAll(/(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1] || m[2]);

// TalkingHead's modules (the lip-sync rules are imported by name at run time: only English and French are kept).
for (const f of ["talkinghead.mjs", "dynamicbones.mjs", "retargeter.mjs", "lipsync-en.mjs", "lipsync-fr.mjs"]) copy(HEAD + f, OUT_HEAD + f);
copy("node_modules/@met4citizen/talkinghead/LICENSE", OUT_HEAD + "LICENSE");

// three.js: the core, then every addon reached from TalkingHead's imports.
for (const f of ["three.module.js", "three.core.js"]) copy(`${THREE}build/${f}`, OUT_THREE + f);
copy(`${THREE}LICENSE`, OUT_THREE + "LICENSE");
const seen = new Set(), todo = [];
for (const f of ["talkinghead.mjs", "dynamicbones.mjs", "retargeter.mjs"]) {
  for (const spec of imports(readFileSync(HEAD + f, "utf8"))) if (spec.startsWith("three/addons/")) todo.push(spec.slice("three/addons/".length));
}
while (todo.length) {
  const rel = normalize(todo.pop());
  if (seen.has(rel)) continue;
  seen.add(rel);
  const src = `${THREE}examples/jsm/${rel}`;
  copy(src, `${OUT_THREE}addons/${rel}`);
  for (const spec of imports(readFileSync(src, "utf8"))) {
    if (spec.startsWith(".")) todo.push(join(dirname(rel), spec));
    else if (spec.startsWith("three/addons/")) todo.push(spec.slice("three/addons/".length));
  }
}
console.log(`copy-talkinghead: TalkingHead + three.js (${seen.size} addons) in js/vendor/`);
