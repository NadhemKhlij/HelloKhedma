// Trial (branch try-react-astryx): writes src/paths.json — the career paths (id, name, color, job titles) and their CV
// keywords — from supabase/seed.sql, so the React CV page scores a CV for a path with no Supabase call. Run by `npm run build`.
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const sql = readFileSync(join(HERE, "..", "..", "supabase", "seed.sql"), "utf8");
const start = sql.indexOf("insert into public.career_paths");
const ins = sql.slice(start, sql.indexOf("on conflict (id)", start));
const paths = [];
for (const m of ins.matchAll(/\('([a-z]+)','([^']*)','([^']*)','(#[0-9a-f]{6})',\s*array\[([^\]]*)\],\s*(\d+)\)/g)) {
  paths.push({ id: m[1], name: m[2], color: m[4], jobTitles: [...m[5].matchAll(/'([^']*)'/g)].map((x) => x[1]), sort: +m[6], keywords: [] });
}
const byId = Object.fromEntries(paths.map((p) => [p.id, p]));
for (const m of sql.matchAll(/pg_temp\.seed\('([a-z]+)','keyword','(\[.*?\])'::jsonb\)/g)) {
  if (byId[m[1]]) byId[m[1]].keywords.push(...JSON.parse(m[2]));
}
if (paths.length < 5) throw new Error(`paths-from-seed: only ${paths.length} career paths read`);
paths.sort((a, b) => a.sort - b.sort);
writeFileSync(join(HERE, "..", "src", "paths.json"), JSON.stringify(paths, null, 1));
console.log(`paths-from-seed: ${paths.length} paths, ${paths.filter((p) => p.keywords.length).length} with keywords`);
