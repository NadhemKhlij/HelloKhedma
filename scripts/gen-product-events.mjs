// Rebuilds content/sql/product.sql, the practice dataset "product" (SQLite) of the Product metrics course (po-metrics,
// second course review, batch B): a fictional invoicing app's users, tracked events and one onboarding A/B test.
// Run by hand: node scripts/gen-product-events.mjs (fixed seed, same file every time; the seed was picked
// so that activation rises month after month and the A/B test looks good without being conclusive). After a change, run
// npm run check-content and re-read the figures quoted in the exercises' "explain" (EN + FR).
// Planted on purpose: test accounts of the team (is_test = 1), and invoice_sent recorded twice on Android from 5 to 18
// October. No invoice is sent within a day of the 7, 30 and 60 day limits, so every fair way of counting days agrees.
import { writeFileSync } from "node:fs";

let s = 196;
const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const DAY = 86400000, END = Date.UTC(2026, 11, 1);
const iso = (ms) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");

// month (0-based), sign-ups, share activated within 7 days, share of the activated still sending in days 30-59
const MONTHS = [[6, 60, 0.36, 0.5], [7, 56, 0.38, 0.52], [8, 72, 0.44, 0.62], [9, 116, 0.42, 0.6]];
const users = [], events = [], tests = [];
for (const [month, n, activation, retention] of MONTHS) {
  const days = new Date(Date.UTC(2026, month + 1, 0)).getUTCDate();
  const times = Array.from({ length: n }, () => Date.UTC(2026, month, 1 + Math.floor(rnd() * days), 7 + Math.floor(rnd() * 14), Math.floor(rnd() * 60), Math.floor(rnd() * 60))).sort((a, b) => a - b);
  for (const at of times) {
    const id = 1001 + users.length;
    const r = rnd(), device = r < 0.55 ? "web" : r < 0.8 ? "android" : "ios";
    const test = rnd() < 0.045 ? 1 : 0;
    users.push([id, iso(at), device, ["FR", "FR", "FR", "BE", "TN"][Math.floor(rnd() * 5)], test]);
    let rate = activation;
    if (month === 9 && !test) {
      const variant = rnd() < 0.5 ? "A" : "B";
      tests.push([id, variant]);
      rate = variant === "A" ? 0.38 : 0.5;
    }
    const add = (name, d) => { const ms = Math.round((at + d * DAY) / 1000) * 1000; if (ms < END) events.push([ms, id, name, device, test]); };
    add("signed_up", 0);
    // The funnel is strictly nested: nobody sends an invoice without a client and a draft.
    const active = test || rnd() < rate, late = !active && rnd() < 0.1;
    const started = active || late || rnd() < 0.5, drafted = active || late || (started && rnd() < 0.5);
    let d = 0.01 + rnd() * 0.8;
    if (started) add("client_added", d);
    if (drafted) add("invoice_created", d += 0.01 + rnd() * 1.5);
    if (active || late) {
      d = late ? 9 + rnd() * 12 : d + 0.01 + rnd() * 3;
      add("invoice_sent", d);
      if (rnd() < 0.66) add("invoice_paid", d + 1 + rnd() * 7);
      if (rnd() < (test ? 1 : retention)) {
        for (let k = 0, n2 = 1 + Math.floor(rnd() * 3); k < n2; k++) add("invoice_sent", 31 + rnd() * 28);
      }
    }
  }
}
const from = Date.UTC(2026, 9, 5), to = Date.UTC(2026, 9, 19);
for (const e of [...events]) if (e[2] === "invoice_sent" && e[3] === "android" && !e[4] && e[0] >= from && e[0] < to) events.push([...e]);
events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

const q = (v) => (typeof v === "number" ? v : `'${v}'`);
const rows = (list) => list.map((r) => `  (${r.map(q).join(", ")})`).join(",\n") + ";\n";
writeFileSync(new URL("../content/sql/product.sql", import.meta.url), `-- HelloKhedma practice dataset "product" (SQLite), used by the Product metrics course (content/courses/po-metrics.json,
-- "run": { "db": "product" }): the users, tracked events and one A/B test of a fictional invoicing app, sign-ups from July
-- to October 2026, events up to 30 November 2026 (UTC). Written by scripts/gen-product-events.mjs (fixed seed): do not edit
-- by hand. Loaded in the browser by js/sqlrun.js and in CI by scripts/check-content.mjs. Grains: users = one row per
-- account (is_test = 1 for the team's own test accounts); events = one row per event RECEIVED (a tracking bug sent some
-- twice); ab_test = one row per user in the October test of the new onboarding (A = old, B = new).

CREATE TABLE users (user_id INTEGER PRIMARY KEY, signed_up_at TEXT NOT NULL, device TEXT NOT NULL, country TEXT NOT NULL,
  is_test INTEGER NOT NULL);
CREATE TABLE events (event_id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(user_id), event_name TEXT NOT NULL,
  occurred_at TEXT NOT NULL);
CREATE TABLE ab_test (user_id INTEGER PRIMARY KEY REFERENCES users(user_id), variant TEXT NOT NULL);

INSERT INTO users (user_id, signed_up_at, device, country, is_test) VALUES
${rows(users)}
INSERT INTO events (event_id, user_id, event_name, occurred_at) VALUES
${rows(events.map((e, i) => [i + 1, e[1], e[2], iso(e[0])]))}
INSERT INTO ab_test (user_id, variant) VALUES
${rows(tests)}`);
console.log(`product.sql: ${users.length} users, ${events.length} events, ${tests.length} in the test`);
