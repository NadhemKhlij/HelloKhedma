// Build step (npm run build): bundles Simli's browser client into js/vendor/simli/ (gitignored), so the site serves it
// itself (no CDN at run time): simli-client (MIT) with livekit-client (Apache-2.0) and their dependencies, as one ES
// module (esbuild, ~650 KB minified), their licences next to it (LICENSE files + the bundle's legal comments).
// Used by js/livecall.js (the mock interview's live video interviewer, Anna; loaded only when that interviewer is in the
// room). Versions are the exact devDependencies of package.json (simli-client, esbuild) and package-lock.json.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";

const OUT = "js/vendor/simli/";
if (!existsSync("node_modules/simli-client") || !existsSync("node_modules/esbuild")) {
  const msg = "copy-simli: simli-client or esbuild missing (npm install)";
  if (process.env.CI) throw new Error(msg);
  console.warn(`${msg}: the live video interviewer will not start on this build.`);
  process.exit(0);
}
const { build } = await import("esbuild");
mkdirSync(OUT, { recursive: true });
await build({
  stdin: { contents: 'export { SimliClient, LogLevel } from "simli-client";', resolveDir: ".", loader: "js" },
  bundle: true, format: "esm", platform: "browser", target: "es2020", minify: true,
  legalComments: "external", outfile: `${OUT}simli-client.mjs`, logLevel: "warning",
});
for (const [pkg, name] of [["simli-client", "simli-client.LICENSE"], ["livekit-client", "livekit-client.LICENSE"]]) {
  const dir = existsSync(`node_modules/${pkg}`) ? `node_modules/${pkg}` : `node_modules/simli-client/node_modules/${pkg}`;
  writeFileSync(OUT + name, readFileSync(`${dir}/LICENSE`));
}
console.log("copy-simli: simli-client bundled in js/vendor/simli/");
