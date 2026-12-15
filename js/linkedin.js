// "Import from LinkedIn" (CV maker, ROADMAP 3.10, 2026-12-15): reads the LinkedIn data export (.zip from LinkedIn →
// Settings → Data privacy → Get a copy of your data) in the browser and turns it into the CV maker's fields. Nothing is
// sent anywhere and nothing is kept but the CV maker draft the user then edits ("hk.cvmaker", like every CV text).
// No DOM, no library:
// - unzipText(buffer, wanted) → Map(basename → text): a small zip reader (central directory, stored or deflated entries
//   through the browser's DecompressionStream("deflate-raw"); no zip64, no encryption: LinkedIn's export uses neither).
// - csvRows(text) → rows (RFC 4180: quotes, commas and line breaks inside quotes, BOM); table(text, col) → objects keyed by
//   the lower-cased header, starting at the first row that has the column `col` (some LinkedIn files begin with notes).
// - fromLinkedIn(files, lang) → { cv, found }: cv has parseCv()'s shape (cvparse.js), found lists the files used.
//   Files read: Profile, Email Addresses, PhoneNumbers, Positions, Education, Skills, Certifications, Languages, Projects,
//   Volunteering. Dates "Jan 2020" become "01/2020" (the format of "Fill the form from my CV"), a year stays a year.
// - importLinkedIn(file, lang): the two together, for a File / Blob. Throws Error with a code in .code: "nozip" (not a zip,
//   or a format we cannot read), "nounzip" (the browser has no DecompressionStream), "empty" (no LinkedIn file inside).
// The LinkedIn profile PDF ("More → Save to PDF") needs none of this: it is read by the CV upload and "Fill the form".

export const LINKEDIN_FILES = ["Profile.csv", "Email Addresses.csv", "PhoneNumbers.csv", "Positions.csv", "Education.csv",
  "Skills.csv", "Certifications.csv", "Languages.csv", "Projects.csv", "Volunteering.csv"];

const fail = (code) => Object.assign(new Error(code), { code });
const base = (name) => name.split("/").pop().toLowerCase();

export async function unzipText(buffer, wanted = LINKEDIN_FILES) {
  const b = new Uint8Array(buffer), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const want = new Set(wanted.map((n) => n.toLowerCase()));
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw fail("nozip");
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out = new Map(), dec = new TextDecoder("utf-8");
  for (let n = 0; n < count; n++) {
    if (p + 46 > b.length || v.getUint32(p, true) !== 0x02014b50) throw fail("nozip");
    const flags = v.getUint16(p + 8, true), method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true), name = dec.decode(b.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    const key = base(name);
    if (!want.has(key) || out.has(key)) continue;
    if (flags & 1 || size === 0xffffffff || local + 30 > b.length || v.getUint32(local, true) !== 0x04034b50) throw fail("nozip");
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const data = b.subarray(start, start + size);
    let bytes;
    if (method === 0) bytes = data;
    else if (method === 8) {
      if (typeof DecompressionStream !== "function") throw fail("nounzip");
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    } else throw fail("nozip");
    out.set(key, dec.decode(bytes));
  }
  return out;
}

export function csvRows(text) {
  const s = String(text || "").replace(/^﻿/, ""), rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

export function table(text, col) {
  const rows = csvRows(text), want = col.toLowerCase();
  const at = rows.findIndex((r) => r.some((x) => x.trim().toLowerCase() === want));
  if (at < 0) return [];
  const head = rows[at].map((x) => x.trim().toLowerCase());
  return rows.slice(at + 1).map((r) => Object.fromEntries(head.map((k, i) => [k, (r[i] || "").trim()])));
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  janv: 1, fevr: 2, avr: 4, mai: 5, juin: 6, juil: 7, aout: 8, sept: 9, dece: 12 };
const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// "Jan 2020" / "janv. 2020" → "01/2020"; "2020" stays; anything else is kept as it is.
export function liDate(s) {
  const d = String(s || "").trim();
  const m = fold(d).match(/^([a-z]+)\.?\s+((?:19|20)\d{2})$/);
  if (m) {
    const k = Object.keys(MONTHS).find((x) => m[1].startsWith(x) || x.startsWith(m[1]));
    if (k) return `${String(MONTHS[k]).padStart(2, "0")}/${m[2]}`;
  }
  return d;
}
const yearOf = (s) => (String(s || "").match(/(?:19|20)\d{2}/) || [""])[0];
// A LinkedIn description → one line per achievement (line breaks, or "•" bullets inside one paragraph).
const bulletsOf = (s) => String(s || "").split(/\r?\n|\s+[•▪●]\s+/)
  .map((x) => x.replace(/^\s*[-•▪●*]\s*/, "").trim()).filter(Boolean).join("\n");
const PROFICIENCY = {
  en: { native: "native", full: "fluent", professional: "professional", limited: "intermediate", elementary: "basic" },
  fr: { native: "langue maternelle", full: "courant", professional: "professionnel", limited: "intermédiaire", elementary: "notions" },
};
const levelOf = (p, lang) => {
  const l = fold(p), L = PROFICIENCY[lang] || PROFICIENCY.en;
  if (/native|bilingu|natale|maternelle/.test(l)) return L.native;
  if (/full|complete/.test(l)) return L.full;
  if (/professional working|professionnelle? (de travail|limitee? au travail)|capacite professionnelle$/.test(l)) return L.professional;
  if (/limited|limitee?/.test(l)) return L.limited;
  if (/elementary|elementaire/.test(l)) return L.elementary;
  return p.trim();
};
const URLS = /https?:\/\/[^\s,\]\[]+|(?:www\.)?(?:linkedin|github)\.com\/[^\s,\]\[]+/gi;

export function fromLinkedIn(files, lang = "en") {
  const get = (name) => files.get(name.toLowerCase()) || "";
  const found = LINKEDIN_FILES.filter((n) => get(n).trim()).map((n) => n.replace(/\.csv$/, ""));
  const cv = { lang: lang === "fr" ? "fr" : "en", name: "", headline: "", email: "", phone: "", location: "", links: "", summary: "",
    skills: "", experience: [], education: [], projects: [], involvement: [], certifications: "", languages: "" };
  const p = table(get("Profile.csv"), "First Name")[0];
  if (p) {
    cv.name = [p["first name"], p["last name"]].filter(Boolean).join(" ");
    cv.headline = p.headline || "";
    cv.summary = p.summary || "";
    cv.location = p["geo location"] || p.address || "";
    cv.links = [...new Set(String(p.websites || "").match(URLS) || [])].join("\n");
  }
  const mails = table(get("Email Addresses.csv"), "Email Address").filter((r) => r["email address"]);
  cv.email = (mails.find((r) => /^(yes|oui)$/i.test(r.primary)) || mails[0])?.["email address"] || "";
  cv.phone = table(get("PhoneNumbers.csv"), "Number").find((r) => r.number)?.number || "";
  cv.experience = table(get("Positions.csv"), "Company Name").filter((r) => r["company name"] || r.title).map((r) => ({
    role: r.title || "", company: r["company name"] || "", location: r.location || "",
    start: liDate(r["started on"]), end: liDate(r["finished on"]), context: "", bullets: bulletsOf(r.description) }));
  cv.education = table(get("Education.csv"), "School Name").filter((r) => r["school name"]).map((r) => ({
    degree: r["degree name"] || "", school: r["school name"], location: "", start: liDate(r["start date"]), end: liDate(r["end date"]),
    details: [r.notes, r.activities].filter(Boolean).join("\n") }));
  cv.skills = [...new Set(table(get("Skills.csv"), "Name").map((r) => r.name).filter(Boolean))].slice(0, 40).join(", ");
  cv.certifications = table(get("Certifications.csv"), "Name").filter((r) => r.name).map((r) => {
    const year = yearOf(r["started on"]) || yearOf(r["finished on"]);
    const by = r.authority && !fold(r.name).includes(fold(r.authority.replace(/\s*\(.*?\)/g, ""))) ? r.authority : "";
    return `${r.name}${by ? `, ${by}` : ""}${year ? ` - ${year}` : ""}`;
  }).join("\n");
  cv.languages = table(get("Languages.csv"), "Name").filter((r) => r.name)
    .map((r) => (r.proficiency ? `${r.name} (${levelOf(r.proficiency, cv.lang)})` : r.name)).join(", ");
  cv.projects = table(get("Projects.csv"), "Title").filter((r) => r.title).map((r) => ({
    name: r.title, link: r.url || "", bullets: bulletsOf(r.description) }));
  cv.involvement = table(get("Volunteering.csv"), "Company Name").filter((r) => r["company name"] || r.role).map((r) => ({
    org: r["company name"] || "", role: r.role || "", start: liDate(r["started on"]), end: liDate(r["finished on"]) }));
  return { cv, found };
}

export async function importLinkedIn(file, lang) {
  const files = await unzipText(await file.arrayBuffer());
  const r = fromLinkedIn(files, lang);
  if (!r.found.length) throw fail("empty");
  return r;
}
