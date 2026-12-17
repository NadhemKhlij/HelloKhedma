// Practice data for the Financial Analyst path (ROADMAP "Financial Analyst path" step C, 2026-12-17): writes
// content/sql/finance.sql, the general ledger and budget of Verdal SAS, a fictional French B2B software company, for
// January to March 2026. Used by the "SQL on the ledger" exercises of the FP&A course (content/courses/fpa.json,
// "run": { "db": "finance" }). Fixed seed: re-running it rewrites the file identically. Two planted problems, which the
// exercises find: journal JV-0207 does not balance (travel debit 1,250, bank credit 1,205: a typo) and the March
// marketing agency invoice is posted twice (PU-0305 and PU-0306, same supplier reference AG-313). After any change, rerun
// npm run check-content (every answer is executed) and update the numbers quoted in the exercise explanations.
// Run from the repo root: node scripts/gen-finance-sql.mjs
import { writeFileSync } from "node:fs";

let s = 2026;
const rnd = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const around = (v, pct) => Math.round(v * (1 + (rnd() * 2 - 1) * pct));
const q = (v) => (v == null ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const ins = (table, cols, rows) => `INSERT INTO ${table} (${cols.join(", ")}) VALUES\n${rows.map((r) => `  (${r.map(q).join(", ")})`).join(",\n")};\n`;
const pad = (n) => String(n).padStart(2, "0");

const accounts = [
  ["401000", "Suppliers", "liability"], ["411000", "Customers", "asset"], ["421000", "Staff - salaries payable", "liability"],
  ["431000", "Social security bodies", "liability"], ["512000", "Bank", "asset"],
  ["604000", "Subcontracting", "expense"], ["613200", "Office rent", "expense"], ["623000", "Marketing and events", "expense"],
  ["625100", "Travel", "expense"], ["626000", "Software and telecom", "expense"], ["641000", "Salaries", "expense"],
  ["645000", "Social charges", "expense"], ["706100", "Subscriptions", "revenue"], ["706200", "Services", "revenue"],
];
const centers = [["ADM", "General and administration"], ["MKT", "Marketing"], ["OPS", "Delivery"], ["SAL", "Sales"]];
const customers = ["Briand Logistique", "Cabinet Morel", "Groupe Hestia", "Lacroix Industries", "Novalis Santé", "Pélican Retail", "Soleo Énergie", "Ville de Rezé"];

const lines = []; // [journal, date, account, cc, debit, credit, label]
let jn = { SA: 0, PU: 0, PA: 0, BK: 0, JV: 0 };
const journal = (code, month) => `${code}-${pad(month)}${pad(++jn[code])}`;
const post = (j, date, rows) => rows.forEach(([acc, cc, d, c, label]) => lines.push([j, date, acc, cc, d, c, label]));

for (const m of [1, 2, 3]) {
  jn = { SA: 0, PU: 0, PA: 0, BK: 0, JV: 0 };
  const day = (d) => `2026-${pad(m)}-${pad(d)}`;
  // Sales invoices: subscriptions billed monthly to every customer, services on some.
  customers.forEach((cust, i) => {
    const subs = around(8000 + i * 1200, 0.03) + (m === 3 && i < 2 ? 1500 : 0);
    const j = journal("SA", m), date = day(2 + i);
    post(j, date, [["411000", null, subs, 0, `Invoice ${cust}`], ["706100", "SAL", 0, subs, `Subscription ${cust}`]]);
    if ((i + m) % 3 === 0 || (m === 3 && i === 4)) {
      const svc = around(m === 2 ? 3200 : 5400, 0.15);
      const k = journal("SA", m), d2 = day(12 + i);
      post(k, d2, [["411000", null, svc, 0, `Invoice ${cust}`], ["706200", "OPS", 0, svc, `Implementation days ${cust}`]]);
    }
  });
  // Customer receipts (balance sheet only).
  for (let i = 0; i < 5; i++) {
    const amt = around(4200, 0.3), j = journal("BK", m);
    post(j, day(15 + i), [["512000", null, amt, 0, `Receipt ${customers[(i + m) % 8]}`], ["411000", null, 0, amt, `Receipt ${customers[(i + m) % 8]}`]]);
  }
  // Payroll per cost centre: salaries + social charges (45 %).
  const pay = { ADM: 9800, MKT: 7200, OPS: 21500, SAL: 14600 };
  const pj = journal("PA", m);
  for (const [cc, base] of Object.entries(pay)) {
    const sal = base + (m === 3 && cc === "OPS" ? 2100 : 0) + Math.round(rnd() * 60) * 5;
    const soc = Math.round(sal * 0.45);
    post(pj, day(28), [["641000", cc, sal, 0, `Payroll ${cc}`], ["645000", cc, soc, 0, `Social charges ${cc}`],
      ["421000", null, 0, sal, `Net pay ${cc}`], ["431000", null, 0, soc, `URSSAF ${cc}`]]);
  }
  // Supplier invoices.
  const purchase = (d, acc, cc, amt, label) => post(journal("PU", m), day(d), [[acc, cc, amt, 0, label], ["401000", null, 0, amt, label]]);
  purchase(1, "613200", "ADM", 6500, "Office rent - Bureaux Confluence");
  purchase(5, "626000", "ADM", around(1450, 0.05), "Cloud hosting - Scaleway");
  purchase(6, "626000", "SAL", around(620, 0.05), "CRM licences - Pipedrive");
  purchase(9, "604000", "OPS", around(m === 3 ? 7800 : 4100, 0.06), "Freelance developers - Kodo");
  purchase(11, "623000", "MKT", around(m === 2 ? 5400 : 2600, 0.05), "Agency fees ref. AG-" + (310 + m) + " - Studio Brume");
  if (m === 3) purchase(18, "623000", "MKT", lines.at(-2)[4], "Agency fees ref. AG-313 - Studio Brume"); // planted duplicate
  purchase(20, "623000", "MKT", around(m === 2 ? 3800 : 900, 0.1), m === 2 ? "Stand - Salon VivaTech deposit" : "LinkedIn Ads");
  // Travel paid by bank.
  for (let i = 0; i < 2; i++) {
    const amt = around(m === 2 ? 900 : 640, 0.2), j = journal("BK", m);
    post(j, day(22 + i), [["625100", i ? "SAL" : "OPS", amt, 0, i ? "Client visits - train and hotel" : "On-site go-live travel"], ["512000", null, 0, amt, "Card payments"]]);
  }
  if (m === 2) { // planted unbalanced journal
    post("JV-0207", day(26), [["625100", "SAL", 1250, 0, "Travel - Lyon trade show"], ["512000", null, 0, 1205, "Travel - Lyon trade show"]]);
  }
}

// Budget: one amount per month, P&L account and cost centre (the plan made in December 2025).
const budgetBase = {
  "706100|SAL": 96500, "706200|OPS": 13500, "604000|OPS": 4500, "613200|ADM": 6500, "623000|MKT": 4500,
  "625100|OPS": 700, "625100|SAL": 900, "626000|ADM": 1500, "626000|SAL": 600,
  "641000|ADM": 9900, "641000|MKT": 7300, "641000|OPS": 22000, "641000|SAL": 14800,
};
const budget = [];
for (const m of [1, 2, 3]) for (const [k, v] of Object.entries(budgetBase)) {
  const [acc, cc] = k.split("|");
  let amt = v;
  if (acc === "706100") amt = v + (m - 1) * 600;
  if (acc === "706200") amt = m === 2 ? 9000 : 14000;
  if (acc === "623000") amt = m === 2 ? 9000 : 5000;
  budget.push([`2026-${pad(m)}`, acc, cc, amt]);
  if (acc === "641000") budget.push([`2026-${pad(m)}`, "645000", cc, Math.round(amt * 0.45)]);
}

const header = `-- HelloKhedma practice dataset "finance" (SQLite), used by the "SQL on the ledger" exercises of the FP&A course
-- (content/courses/fpa.json, "run": { "db": "finance" }): the general ledger and budget of Verdal SAS, a fictional French
-- B2B software company, January to March 2026, amounts in euros excluding VAT. Written by scripts/gen-finance-sql.mjs
-- (fixed seed): do not edit by hand. Grains: accounts = one row per account of the chart (French PCG numbers);
-- cost_centers = one row per cost centre; gl_lines = one row per journal line (a journal = one entry, its debits equal
-- its credits; P&L lines carry a cost centre, balance-sheet lines none); budget = one row per month, P&L account and
-- cost centre. Revenue = credit - debit on revenue accounts; expenses = debit - credit on expense accounts.
-- Keep it small (it is parsed on every page that needs it).

CREATE TABLE accounts (account TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL);
CREATE TABLE cost_centers (cost_center TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE gl_lines (line_id INTEGER PRIMARY KEY, journal_id TEXT NOT NULL, posting_date TEXT NOT NULL, account TEXT NOT NULL,
  cost_center TEXT, debit REAL NOT NULL DEFAULT 0, credit REAL NOT NULL DEFAULT 0, label TEXT NOT NULL);
CREATE TABLE budget (month TEXT NOT NULL, account TEXT NOT NULL, cost_center TEXT NOT NULL, amount REAL NOT NULL,
  PRIMARY KEY (month, account, cost_center));

`;
writeFileSync("content/sql/finance.sql", header
  + ins("accounts", ["account", "name", "type"], accounts) + "\n"
  + ins("cost_centers", ["cost_center", "name"], centers) + "\n"
  + ins("gl_lines", ["line_id", "journal_id", "posting_date", "account", "cost_center", "debit", "credit", "label"], lines.map((l, i) => [i + 1, ...l])) + "\n"
  + ins("budget", ["month", "account", "cost_center", "amount"], budget));
console.log(`finance.sql: ${lines.length} ledger lines, ${budget.length} budget rows`);
