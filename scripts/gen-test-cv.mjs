// Builds tests/fixtures/cv-two-columns.pdf, a synthetic CV (fictional person) with the traits that broke the PDF reading
// and the CV score (CV maker review 2026-12-03): a header band across the page, a summary with no heading, two columns
// (a wide main column and a narrow side column), bullets drawn as shapes (no bullet character), words split by
// line-end hyphens, a "DETAILED EXPERIENCE" heading, no phone number, one job that ended last year, one current job, and
// an entry with the same start and end year. The text is drawn side column first and the header last, so a reader that
// follows the drawing order scrambles it, as real CV exports do. Run: node scripts/gen-test-cv.mjs
// Uses the site's own pdf-lib (js/vendor/pdf-lib.esm.min.js). Never put a real CV here.
import { writeFileSync, mkdirSync } from "node:fs";

const { PDFDocument, StandardFonts, rgb } = await import(new URL("../js/vendor/pdf-lib.esm.min.js", import.meta.url).href);
const doc = await PDFDocument.create();
const page = doc.addPage([595, 842]); // A4 in points
const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
const ink = rgb(0.1, 0.1, 0.1);
const text = (s, x, y, size = 9.5, f = font) => page.drawText(s, { x, y, size, font: f, color: ink });
const dot = (x, y) => page.drawCircle({ x, y, size: 1.6, color: ink }); // a bullet drawn as a shape

// 1. Side column (right, x 410-560), drawn first.
let y = 640;
const side = [["SKILLS", true], ["Incident management", false], ["SQL, Oracle, Unix", false], ["Control-M, Autosys", false],
  ["Commodities, Credit, Fixed Income", false], ["", false], ["LANGUAGES", true], ["French: native", false], ["English: C1", false], ["", false],
  ["CERTIFICATIONS", true], ["ITIL 4 Foundation (Axelos), 2021", false], ["Microsoft Certified: Azure", false], ["Fundamentals (Microsoft), 2023", false]];
for (const [s, head] of side) { if (s) text(s, 410, y, head ? 10.5 : 9.5, head ? bold : font); y -= 14; }

// 2. Main column (left): bullets drawn as small circles at x 47, their text from x 54, wrapped at the column's width
// (a soft hyphen "\u00AD" marks where a word may be split with a hyphen at the line end; real hyphens may end a line too).
const WIDTH = 318, SOFT = "\u00AD";
function wrap(s, size = 9.5) {
  const out = [];
  let line = "";
  const fits = (x) => font.widthOfTextAtSize(x, size) <= WIDTH;
  for (const word of s.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (fits(next.replaceAll(SOFT, ""))) { line = next; continue; }
    // Try to split the word: after a real hyphen, or at a soft hyphen (shown as "-").
    const cuts = [];
    [...word].forEach((ch, i) => { if (ch === "-" || ch === SOFT) cuts.push(i); });
    let done = false;
    for (const i of cuts.reverse()) {
      const head = word.slice(0, i).replaceAll(SOFT, "") + "-", tail = word.slice(i + 1);
      if (fits((line ? `${line} ` : "") + head)) { out.push((line ? `${line} ` : "") + head); line = tail; done = true; break; }
    }
    if (!done) { out.push(line); line = word; }
  }
  if (line) out.push(line.replaceAll(SOFT, ""));
  return out.map((l) => l.replaceAll(SOFT, ""));
}
y = 640;
const main = [
  ["head", "DETAILED EXPERIENCE"],
  ["entry", "Application Support Engineer, Northwind Bank", "01/2025 – Present"],
  ["bullet", "Handle incident analysis and resolution (20–30 incidents a week for a team of 5) on the equity, credit and treasury desks of the bank, mainly the front-office trading platforms"],
  ["bullet", "Run the daily health checks of the market data feeds and the trading appli\u00ADcation"],
  ["bullet", "Automated the morning checks of the end-of-day batch in Python and Control-M, so failures are fixed before the desks open"],
  ["bullet", "Coordinate major incidents with the vendor and the risk team, and es\u00ADcalations to the head of support"],
  ["bullet", "Consolidated 3 applications into one, retiring 2 servers."],
  ["entry", "Technical Account Manager, Contoso, London", "03/2021 – 08/2025"],
  ["bullet", "Ran weekly service reviews with 4 bank clients on incidents and the post-trade reconciliations"],
  ["bullet", "Answered each client complaint within a day and passed the feedback for\u00ADwards to the product team"],
  ["bullet", "Root cause analysis of recurring batch failures"],
  ["head", "EDUCATION"],
  ["entry", "MSc Computer Science, Paris-Saclay University", "2016 – 2016"],
];
const drawn = [];
for (const [kind, s, when] of main) {
  if (kind === "head") { y -= 6; text(s, 40, y, 11, bold); y -= 16; continue; }
  if (kind === "entry") { text(s, 40, y, 10, bold); if (when) text(when, 372 - font.widthOfTextAtSize(when, 9.5), y, 9.5); y -= 14; continue; } // dates right-aligned
  dot(47, y + 3);
  for (const l of wrap(s)) { text(l, 54, y); drawn.push(l); y -= 12.5; }
}
if (process.env.SHOW) console.log(drawn.join("\n"));

// 3. Header band (full width), drawn last: name, headline, contact (no phone), then a summary with no heading.
text("Alex Martin", 230, 800, 20, bold);
text("Application Support Engineer", 225, 780, 11);
text("alex.martin@example.com  |  Paris, France  |  linkedin.com/in/alex-martin-example", 100, 764, 9.5);
const summary = ["Application support engineer with 5 years in capital markets: incident management, batch monitoring and",
  "client service for trading and post-trade applications. Calm under pressure, clear with traders and vendors, and",
  "keen to automate what can be automated."];
summary.forEach((s, i) => text(s, 40, 740 - i * 12.5));

mkdirSync(new URL("../tests/fixtures/", import.meta.url), { recursive: true });
writeFileSync(new URL("../tests/fixtures/cv-two-columns.pdf", import.meta.url), await doc.save({ useObjectStreams: false }));
console.log("tests/fixtures/cv-two-columns.pdf written");
