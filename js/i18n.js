// Interface language (French / English). English is the source language: the code and index.html are written
// in English and js/i18n-fr.js maps each English text to its French translation (loaded only in French).
// - lang: saved choice ("hk.lang"), otherwise the browser language (fr → French, anything else → English).
//   A "?lang=fr" / "?lang=en" link (the static course and career pages, scripts/gen-pages.mjs) sets and saves it;
//   app.js removes the query from the address bar once it has read "path" too.
// - t(text, vars): translated text, "{name}" placeholders filled from vars. A key may carry a context prefix
//   ("stage|Interview") when one English word needs two French translations; English shows the part after "|".
//   A text missing from the dictionary shows in English, so a forgotten key never breaks the page.
// - tn(n, one, many, vars): plural (French: 0 and 1 are singular). {n} is filled automatically.
// - Static HTML is translated once at load (text nodes + placeholder / aria-label / title), before the page modules render.
//   Elements with data-lang="en" / "fr" are shown only in that language (legal notice, privacy policy) and skipped.
// - Switching language reloads the page (setLang), so every module renders again in the new language.
// - Content: localize() for database rows (<field>_fr columns), fetchContent() for content/ JSON (fr/ copies).
//   Skill keywords and job titles stay English: CV matching and the offer search rely on them.
// - skillLabel(name): how a skill of js/ats.js is shown (French label from js/fr/skills.js, audit 2026-11-23 P2); the
//   English name stays the id. Use it wherever a skill name is displayed or written into a French text.
// - Another language for one feature (the mock interview's own language, 2026-12-05): useLang(l) loads that language's
//   texts (French on an English interface: js/i18n-fr.js on demand), then tIn(l, key, vars) translates into it and
//   fetchContent(base, file, l) reads its content. localize() keeps the English of each field as <field>_en.
import { ls } from "./lib.js";
import SKILLS_FR from "./fr/skills.js";

const LANG_KEY = "hk.lang";
const detect = () => {
  const asked = new URLSearchParams(location.search).get("lang");
  if (asked === "fr" || asked === "en") { ls.set(LANG_KEY, asked); return asked; }
  const saved = ls.get(LANG_KEY);
  if (saved === "fr" || saved === "en") return saved;
  return /^fr\b/i.test(navigator.language || "") ? "fr" : "en";
};

export const lang = detect();
// The French texts (≈ 140 KB, js/fr/*.js) are loaded only for a French interface (functional audit of 2026-11-23, P3:
// every English visit downloaded them). Top-level await: every module that imports i18n.js waits for them, so t() stays
// synchronous and the page never draws in the wrong language.
const FR = lang === "fr" ? (await import("./i18n-fr.js")).default : {};
let frAll = lang === "fr" ? FR : null; // the French texts for tIn(), loaded by useLang("fr") on an English interface
export const LOCALE = lang === "fr" ? "fr-FR" : "en-GB";

export function t(key, vars) {
  let s = lang === "fr" && FR[key] != null ? FR[key] : key.slice(key.indexOf("|") + 1);
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}
// The texts of another language than the interface (useLang first; a text not loaded or missing shows in English).
export async function useLang(l) {
  if (l === "fr" && !frAll) frAll = (await import("./i18n-fr.js")).default;
}
export function tIn(l, key, vars) {
  let s = l === "fr" && frAll?.[key] != null ? frAll[key] : key.slice(key.indexOf("|") + 1);
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}
export const skillLabel = (name) => (lang === "fr" && SKILLS_FR[name]) || name;
export const tn = (n, one, many, vars) => t((lang === "fr" ? n <= 1 : n === 1) ? one : many, { n, ...vars });

// Database rows with French columns (<field>_fr, see migration 20261029000200 and the end of seed.sql): in French,
// copies the French text over the English one when it exists. The English stays the key for ids and matching,
// so only display fields are listed by the callers (never job_titles or keywords).
export function localize(rows, fields) {
  if (lang !== "fr") return rows;
  for (const r of rows || []) for (const f of fields) if (r[`${f}_fr`]) { r[`${f}_en`] ??= r[f]; r[f] = r[`${f}_fr`]; }
  return rows;
}

// Content files (content/courses, content/interview): the French copy under fr/ when the interface is French,
// otherwise (or when that copy is missing) the English one. l: another language (the mock interview's own language).
export async function fetchContent(base, file, l = lang) {
  if (l === "fr") {
    const res = await fetch(`${base}fr/${file}`).catch(() => null);
    if (res?.ok) return res.json();
  }
  const res = await fetch(`${base}${file}`);
  if (!res.ok) throw new Error(`${base}${file}: ${res.status}`);
  return res.json();
}

export function setLang(next) {
  ls.set(LANG_KEY, next);
  location.reload();
}

const norm = (s) => s.replace(/\s+/g, " ").trim();
const ATTRS = ["placeholder", "aria-label", "title"];
const SKIP = new Set(["SCRIPT", "STYLE", "CODE", "PRE", "TEXTAREA"]);

// Translates the static page once. Remote data is never in the page at this point (the page modules render it later).
function translateStatic(root) {
  root.querySelectorAll("[data-lang]").forEach((el) => { el.hidden = el.dataset.lang !== lang; });
  if (lang === "en") return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: (n) => (n.nodeType === 1
      ? (SKIP.has(n.tagName) || n.hasAttribute("data-lang") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP)
      : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const key = norm(n.nodeValue);
    if (key && FR[key] != null) n.nodeValue = n.nodeValue.replace(/^(\s*)[\s\S]*?(\s*)$/, `$1${FR[key]}$2`);
  }
  root.querySelectorAll(ATTRS.map((a) => `[${a}]`).join(",")).forEach((el) => {
    for (const a of ATTRS) {
      const key = el.hasAttribute(a) && norm(el.getAttribute(a));
      if (key && FR[key] != null) el.setAttribute(a, FR[key]);
    }
  });
}

document.documentElement.lang = lang;
translateStatic(document.body);
document.documentElement.style.visibility = ""; // hidden by the inline script in index.html while French loads
