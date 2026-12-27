// Writes <site>/.well-known/assetlinks.json: tells Android that the app io.hellokhedma.app belongs to hellokhedma.io, so
// it opens full screen without the browser's address bar. Run by deploy.yml after "Assemble site":
//   node scripts/gen-assetlinks.mjs _site
// ANDROID_CERT_SHA256 (repository variable, public by nature): the SHA-256 fingerprints of the certificates that sign
// the app, separated by commas or spaces. Google Play's own one (Play Console → App integrity → App signing), plus the
// upload key's for an .apk installed by hand or the Samsung store. Not set: nothing is written. Malformed: stops the build.
import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const PACKAGE = "io.hellokhedma.app";
export function assetLinks(value) {
  const prints = String(value || "").toUpperCase().split(/[\s,;]+/).filter(Boolean);
  const bad = prints.find((p) => !/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(p));
  if (bad) throw new Error(`ANDROID_CERT_SHA256: "${bad}" is not a SHA-256 fingerprint (32 pairs separated by ":")`);
  return prints.length ? [{ relation: ["delegate_permission/common.handle_all_urls"],
    target: { namespace: "android_app", package_name: PACKAGE, sha256_cert_fingerprints: [...new Set(prints)] } }] : null;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const links = assetLinks(process.env.ANDROID_CERT_SHA256);
  if (!links) console.log("ANDROID_CERT_SHA256 not set: no assetlinks.json");
  else {
    const dir = `${process.argv[2] || "_site"}/.well-known`;
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/assetlinks.json`, JSON.stringify(links, null, 2) + "\n");
    console.log(`wrote ${dir}/assetlinks.json (${links[0].target.sha256_cert_fingerprints.length} certificate(s))`);
  }
}
