// ATS score (CV page: "Your CV score" for the path and "Match with a job offer", and the live score of the CV maker): an estimate out of 100 of how
// well a CV text passes an applicant tracking system and a recruiter's 10-second scan. There is no single ATS; this
// checks what most of them parse and what recruiters look for, and lists the fixes. Runs in the browser only.
// atsView(report, { compact }): the score ring, one bar per part and the checks (fixes first); compact = top 3 fixes.
// atsReport(text, { required, jobTitles, source, columns }) → { score, parts: [{ key, label, got, max }],
//   checks: [{ ok, text, fix, gain, action? }], match } · required: canonical skill names (offer or path keywords, from ats.js)
//   · jobTitles: titles to look for · source: "offer" (default) or "path" (wording of the skills and title checks)
//   · columns: the CV was read from a PDF laid out in columns (ats.js readCvFile): the layout check fails and its action
//     ({ href, label }) opens the CV maker (CV maker review 2026-12-03)
//   · gain: points out of 100 the score would gain once that check is fixed (fixes are listed biggest gain first).
//   · weak: [{ line, number, verb }] the achievement lines with no number or no action verb at the start, shown by atsView
//     under "Lines to strengthen" (2026-11-18).
// Weights: skills 40, job title 5, sections 15, contact 10, impact 15, length 10, layout 5; skills and title only count
// when there is something to compare with. Section names, action verbs and dates are recognised in English and French.
// CV maker review 2026-12-03: headings with qualifiers ("Detailed experience", "Profil professionnel"), a summary paragraph
// with no heading (half the points, and a tip), verbs in the present or base form ("Handle", "Gère"), and a bullet
// wrapped over several lines of pasted text scored as one line.
import { h } from "./lib.js";
import { t, tn } from "./i18n.js";
import { extractSkills, matchSkills, dehyphen } from "./ats.js";
import { findPhone } from "./cvparse.js";
import { progressRing } from "./icons.js";
import { fitColor } from "./state.js";

const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// Section headings, matched on short lines (a heading, not a sentence): every word is a section word or a qualifier
// ("DETAILED EXPERIENCE", "Expériences professionnelles détaillées", "Education and certifications"), and one at least is a
// section word. CV maker review 2026-12-03: a start-of-line pattern missed qualifiers placed first, and took "Experienced
// support analyst" for a heading.
const SECTIONS = [
  ["experience", "Experience", ["experience", "experiences", "employment", "history", "parcours", "emplois"]],
  ["education", "Education", ["education", "formation", "formations", "diplome", "diplomes", "etudes", "academic", "cursus", "degrees"]],
  ["skills", "Skills", ["skills", "competences", "competence", "savoir", "outils", "tools", "technologies", "expertise", "aptitudes"]],
  ["summary", "Summary", ["summary", "profile", "profil", "about", "resume", "propos", "objective", "objectif", "presentation"]],
];
const QUALIFIERS = new Set(["detailed", "professional", "relevant", "selected", "key", "core", "technical", "work", "career", "executive",
  "recent", "additional", "other", "main", "personal", "background", "qualifications", "certifications", "languages", "and", "of", "my",
  "me", "in", "detaillee", "detaillees", "detaille", "detailles", "professionnelle", "professionnelles", "professionnel", "professionnels",
  "principales", "principaux", "technique", "techniques", "cles", "recentes", "significatives", "academique", "academiques",
  "complementaires", "langues", "informatiques", "fonctionnelles", "faire", "etre", "et", "de", "des", "du", "d", "la", "le", "les", "mes",
  "en", "a", "l", "soft", "hard", "it"]);
export const sectionOf = (line) => {
  const words = norm(line).split(/[^a-z]+/).filter(Boolean);
  if (!words.length || words.length > 5) return null;
  const hit = SECTIONS.find(([, , nouns]) => words.some((w) => nouns.includes(w)));
  return hit && words.every((w) => QUALIFIERS.has(w) || SECTIONS.some(([, , nouns]) => nouns.includes(w))) ? hit[0] : null;
};
const VERBS = ["led", "built", "designed", "developed", "created", "improved", "reduced", "increased", "automated", "managed",
  "launched", "delivered", "analysed", "analyzed", "implemented", "migrated", "optimised", "optimized", "deployed", "maintained",
  "wrote", "trained", "resolved", "supported", "coordinated", "organised", "organized", "achieved", "cut", "saved", "grew",
  "drove", "owned", "set", "monitored", "documented", "tested", "defined", "mentored", "configured", "integrated", "modelled", "modeled",
  "concu", "developpe", "cree", "ameliore", "reduit", "augmente", "automatise", "gere", "lance", "livre", "analyse", "mis",
  "migre", "optimise", "deploye", "maintenu", "redige", "forme", "resolu", "accompagne", "coordonne", "organise", "pilote",
  "encadre", "supervise", "realise", "documente", "teste", "defini", "construit", "configure", "integre", "modelise", "assure"];
// Audit 2026-11-23 (P2): "Provided L2/L3 production application support…" was flagged as not starting with a verb. A list
// always misses some, so: any regular English past tense of 5+ letters ("provided", "handled", "investigated") counts,
// except adjectives that open profile lines; common irregular verbs and more French participles are listed; French CVs
// often open a line with an action noun ("Mise en place…", "Gestion des incidents…"), which recruiters accept.
const MORE_VERBS = ["ran", "oversaw", "won", "sold", "taught", "made", "took", "gave", "wrote", "drew", "rebuilt", "brought", "sought", "fought",
  "fourni", "traite", "diagnostique", "escalade", "administre", "exploite", "contribue", "participe", "conseille", "anime", "negocie",
  "vendu", "prospecte", "recrute", "surveille", "installe", "securise", "audite", "evalue", "identifie", "prepare", "produit",
  "presente", "suivi", "conduit", "planifie", "mene", "obtenu", "remporte", "accru", "diminue", "simplifie", "standardise", "fiabilise"];
const ACTION_NOUNS_FR = ["mise", "gestion", "pilotage", "conception", "creation", "developpement", "automatisation", "analyse",
  "migration", "support", "accompagnement", "redaction", "suivi", "coordination", "animation", "formation", "administration",
  "maintenance", "supervision", "resolution", "traitement", "participation", "amelioration", "optimisation", "deploiement",
  "realisation", "elaboration", "encadrement", "organisation", "integration", "modelisation", "construction", "refonte",
  "parametrage", "recette", "diagnostic", "surveillance", "negociation", "prospection", "audit", "evaluation", "definition",
  "conduite", "lancement", "reduction", "augmentation", "securisation", "fiabilisation", "industrialisation"];
// CV maker review 2026-12-03: a current job is written in the present ("Handle incidents", "Gère les incidents"), and some
// CVs use the base form ("Run the daily checks", "Piloter la recette"): those count too. English base forms below get their
// -s and -ing forms; French verbs their present, infinitive and participle. A few English words are nouns as often as
// verbs ("Lead Data Engineer", "Support analyst"): they count only before a lowercase word or an acronym.
const BASE_EN = ["handle", "run", "manage", "lead", "build", "design", "develop", "create", "improve", "reduce", "increase", "automate",
  "launch", "deliver", "analyse", "analyze", "implement", "migrate", "optimise", "optimize", "deploy", "maintain", "write", "train",
  "resolve", "support", "coordinate", "organise", "organize", "achieve", "cut", "save", "grow", "drive", "own", "set", "monitor",
  "document", "test", "define", "mentor", "configure", "integrate", "model", "provide", "investigate", "oversee", "sell", "teach",
  "make", "take", "rebuild", "bring", "perform", "execute", "conduct", "ensure", "administer", "troubleshoot", "diagnose", "escalate",
  "liaise", "collaborate", "partner", "negotiate", "prospect", "recruit", "present", "prepare", "produce", "review", "track", "report",
  "plan", "schedule", "prioritise", "prioritize", "streamline", "standardise", "standardize", "simplify", "consolidate", "establish",
  "introduce", "answer", "respond", "assist", "help", "guide", "advise", "operate", "process", "reconcile", "validate", "verify",
  "audit", "assess", "evaluate", "identify", "secure", "install", "upgrade", "patch", "script", "code", "program", "engineer", "architect",
  "facilitate", "host", "contribute", "participate", "follow", "check", "fix", "close", "open", "serve", "communicate", "onboard",
  "coach", "supervise", "forecast", "budget", "price", "win", "generate", "convert"];
const AMBIGUOUS_EN = new Set(["lead", "design", "model", "support", "test", "plan", "report", "document", "present", "review", "partner",
  "train", "process", "engineer", "architect", "code", "program", "script", "host", "price", "budget", "forecast", "check", "open", "close"]);
const DOUBLE = { run: "running", set: "setting", cut: "cutting", plan: "planning", win: "winning", program: "programming" };
const EN_FORMS = new Map();
for (const b of BASE_EN) {
  const third = /(s|x|z|ch|sh)$/.test(b) ? `${b}es` : /[^aeiou]y$/.test(b) ? `${b.slice(0, -1)}ies` : `${b}s`;
  const ing = DOUBLE[b] || (/ie$/.test(b) ? `${b.slice(0, -2)}ying` : /[^e]e$/.test(b) ? `${b.slice(0, -1)}ing` : `${b}ing`);
  for (const f of [b, third, ing]) EN_FORMS.set(f, b);
}
// French verbs (accents removed): -er verbs by their stem, others with their forms.
const FR_ER = ["ger", "pilot", "assur", "developp", "analys", "coordonn", "accompagn", "anim", "automatis", "optimis", "deploy",
  "administr", "supervis", "surveill", "conseill", "negoci", "prospect", "recrut", "install", "securis", "audit", "evalu", "identifi",
  "prepar", "present", "planifi", "men", "remport", "diminu", "simplifi", "standardis", "fiabilis", "encadr", "realis",
  "document", "test", "modelis", "configur", "integr", "redig", "form", "lanc", "livr", "cre", "amelior", "augment",
  "migr", "trait", "diagnostiqu", "escalad", "exploit", "contribu", "particip", "organis", "elabor", "accueill", "assist",
  "factur", "valid", "verifi", "corrig", "industrialis"];
const FR_FORMS = new Set(FR_ER.flatMap((st) => [`${st}e`, `${st}es`, `${st}ent`, `${st}ons`, `${st}ez`, `${st}er`]));
for (const w of ["concois", "concoit", "concevoir", "conduis", "conduire", "produis", "produire", "construis", "construire",
  "definis", "definit", "definir", "etablis", "etablit", "etablir", "fournis", "fournit", "fournir", "maintiens", "maintient",
  "maintenir", "obtiens", "obtient", "obtenir", "reduis", "reduire", "suis", "suivre", "mets", "met", "mettre", "resous",
  "resout", "resoudre", "accrois", "accroit", "accroitre", "ecris", "ecrit", "ecrire", "assiste", "garantis", "garantit",
  "garantir", "repondre", "reponds", "repond", "intervenir", "interviens", "intervient", "gerer", "gere", "geres"]) FR_FORMS.add(w);
FR_FORMS.delete("suis"); // "je suis" opens a sentence about oneself, not an action
const NOT_VERBS = new Set(["experienced", "skilled", "motivated", "dedicated", "detailed", "talented", "accomplished", "seasoned",
  "certified", "qualified", "based", "interested", "focused", "advanced", "varied", "limited", "related", "united", "need"]);
const ACTION = new Set([...VERBS, ...MORE_VERBS, ...ACTION_NOUNS_FR]);
export const startsWithAction = (line) => {
  const words = line.replace(BULLET, "").split(/[\s,:;.()/]+/).filter(Boolean);
  const w = norm(words[0] || ""), next = words[1] || "", base = EN_FORMS.get(w);
  if (base && AMBIGUOUS_EN.has(base) && !/^[\p{Ll}\d]/u.test(next) && !/^[\p{Lu}\d]{2,}$/u.test(next)) return false; // a title
  return ACTION.has(w) || (/^[a-z]{3,}ed$/.test(w) && !NOT_VERBS.has(w)) || FR_FORMS.has(w) || Boolean(base);
};

// CV maker review 2026-12-03: the bullet symbols of Word and design templates (■ ➢ ► ✓ ○ · »…) count as bullets too.
const BULLET = /^\s*([-•*▪●–—◦‣·■□▸►➢➤✓✔○»]|\d+[.)])\s+/;

export function atsReport(text, { required = [], jobTitles = [], source = "offer", columns = false } = {}) {
  const fromPath = source === "path";
  const raw = text || "", lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const words = raw.split(/\s+/).filter(Boolean).length;
  const parts = [], checks = [];
  const part = (key, label, got, max) => parts.push({ key, label, got: Math.round(got * 10) / 10, max });
  const check = (ok, text, fix, lost = 0, action) => checks.push({ ok, text, fix, lost, ...(action ? { action } : {}) }); // lost: points missing (before scaling)

  // 1. Skills (40): the offer's skills, or the path keywords, found in the CV.
  const match = matchSkills(required, new Set(extractSkills(raw).map((s) => s.name)));
  const skillPts = match.total ? (40 * match.matched.length) / match.total : 0;
  if (match.total) part("skills", fromPath ? t("Keywords of your path") : t("Skills from the offer"), skillPts, 40);
  if (match.total) check(match.score >= 60, fromPath ? t("{matched} of {total} path keywords found", { matched: match.matched.length, total: match.total })
    : t("{matched} of {total} skills found", { matched: match.matched.length, total: match.total }),
  fromPath ? t("Add the keywords you genuinely have, with the usual spelling (in Skills and in your bullets). Missing ones are listed below.")
    : t("Add the missing skills you genuinely have, with the exact words of the offer (in Skills and in your bullets)."), 40 - skillPts);

  // 2. Job title (5): ATS and recruiters search by title.
  const n = norm(raw), title = jobTitles.find((x) => x && n.includes(norm(x)));
  if (jobTitles.length) part("title", t("Job title"), title ? 5 : 0, 5);
  if (jobTitles.length) check(Boolean(title), title ? t("The job title \"{title}\" appears", { title })
    : fromPath ? t("No target job title in your CV") : t("The job title of the offer does not appear"),
  t("Put the target title in your headline, under your name (for example \"{title}\").", { title: jobTitles[0] }), title ? 0 : 5);

  // 3. Sections (15): standard headings are how an ATS splits a CV.
  const heads = lines.map(sectionOf);
  const found = SECTIONS.filter(([key]) => heads.includes(key));
  // CV maker review 2026-12-03 (D3): a few lines of prose under the name and contact, before the first heading, are a
  // summary with no heading: half its points, and a tip to add the heading.
  const first = heads.findIndex(Boolean);
  const top = lines.slice(0, first > 0 ? first : Math.min(lines.length, 8));
  const contactish = (l) => /@|linkedin|https?:|www\.|github/i.test(l) || Boolean(findPhone(l));
  const prose = top.filter((l) => !BULLET.test(l) && !contactish(l) && l.split(/\s+/).length >= 8 && /\p{Ll}/u.test(l));
  const proseWords = prose.reduce((a, l) => a + l.split(/\s+/).length, 0);
  const bareSummary = !heads.includes("summary") && first !== 0 && proseWords >= 25 && proseWords <= 220;
  const each = 15 / SECTIONS.length;
  part("sections", t("Standard sections"), each * found.length + (bareSummary ? each / 2 : 0), 15);
  const missing = SECTIONS.filter((s) => !found.includes(s) && !(bareSummary && s[0] === "summary")).map(([, label]) => t(label));
  check(!missing.length, missing.length ? t("Missing sections: {list}", { list: missing.join(", ") })
    : bareSummary ? t("Experience, Education and Skills sections found") : t("Experience, Education, Skills and Summary sections found"),
  t("Use plain headings an ATS knows: Summary, Experience, Education, Skills (or Profil, Expérience, Formation, Compétences)."), each * missing.length);
  if (bareSummary) check(false, t("Your summary has no heading"), t("Add a \"Summary\" (or \"Profil\") heading above the paragraph under your name, so an ATS files it as your summary."), each / 2);

  // 4. Contact (10): email 4, phone 3, LinkedIn 3.
  // CV maker review 2026-12-03: a date range ("2016 - 2019") no longer counts as a phone (findPhone, cvparse.js).
  const email = /[\w.+-]+@[\w-]+\.[\w.-]+/.test(raw), phone = Boolean(findPhone(raw)), linkedin = /linkedin\.com\/in\//i.test(raw);
  part("contact", t("Contact details"), (email ? 4 : 0) + (phone ? 3 : 0) + (linkedin ? 3 : 0), 10);
  check(email && phone, email && phone ? t("Email and phone found") : t("Email or phone missing"), t("Write your email and phone as plain text at the top, not in an image or a header box."), (email ? 0 : 4) + (phone ? 0 : 3));
  check(linkedin, linkedin ? t("LinkedIn profile found") : t("No LinkedIn profile link"), t("Add your LinkedIn URL (linkedin.com/in/…); recruiters open it."), linkedin ? 0 : 3);

  // 5. Impact (15): achievement lines with numbers (10) and starting with an action verb (5).
  // CV maker review 2026-12-03 (D5): a bullet wrapped over several lines (pasted text) is scored as a whole: a line with
  // no bullet symbol that starts in lowercase (or follows a word cut by a hyphen) continues the bullet above it.
  let bullets = [], inBullet = false;
  for (const l of lines) {
    if (BULLET.test(l)) { bullets.push(l.replace(BULLET, "")); inBullet = true; continue; }
    const last = bullets[bullets.length - 1];
    if (!inBullet || !(/^[\p{Ll}(&,;]/u.test(l) || /\p{L}-$/u.test(last))) { inBullet = false; continue; }
    const head = last.match(/(\p{L}+)-$/u)?.[1], tail = l.match(/^\p{L}+/u)?.[0];
    bullets[bullets.length - 1] = head && tail ? `${last.slice(0, -head.length - 1)}${dehyphen(head, tail)}${l.slice(tail.length)}` : `${last} ${l}`;
  }
  if (bullets.length < 3) bullets = lines.filter((l) => { const w = l.split(/\s+/).length; return w >= 6 && w <= 45; });
  const hasNum = (b) => /\d/.test(b), hasVerb = startsWithAction;
  const withNum = bullets.filter(hasNum).length;
  const withVerb = bullets.filter(hasVerb).length;
  // The lines to strengthen, in CV order: { line, number: false when it has no number, verb: false when it does not
  // start with an action verb }. Shown under the fixes (atsView), so the user knows exactly which lines to rewrite.
  const weak = bullets.map((b) => ({ line: b, number: hasNum(b), verb: hasVerb(b) })).filter((x) => !x.number || !x.verb);
  const share = (x) => (bullets.length ? Math.min(1, x / bullets.length / 0.6) : 0); // 60% of the lines is full marks
  part("impact", t("Impact"), 10 * share(withNum) + 5 * share(withVerb), 15);
  check(bullets.length && withNum / bullets.length >= 0.4, tn(withNum, "{n} of {all} achievement lines has a number", "{n} of {all} achievement lines have a number", { all: bullets.length }),
    t("Quantify: how much, how many, how fast (\"cut report time from 2 days to 2 hours\", \"20 dashboards\")."), 10 - 10 * share(withNum));
  check(bullets.length && withVerb / bullets.length >= 0.5, t("{n} of {all} lines start with an action verb", { n: withVerb, all: bullets.length }),
    t("Start each bullet with what you did: Built, Automated, Reduced, Led… (Conçu, Automatisé, Réduit, Piloté…)."), 5 - 5 * share(withVerb));

  // 6. Length (10): one or two pages of text.
  const len = words < 150 ? 0 : words < 300 ? (words - 150) / 15 : words <= 900 ? 10 : words <= 1300 ? 10 - (words - 900) / 40 : 0;
  part("length", t("Length"), len, 10);
  check(words >= 300 && words <= 900, t("{n} words", { n: words }),
    words < 300 ? t("Too short to show your experience: aim for 300 to 900 words (one or two pages).")
      : t("Long: keep the last 10 years and what matters for this job, 900 words at most."), 10 - len);

  // 7. Layout (5): tables, columns and icons are often lost by ATS parsers; dates help them build your history.
  const tableLike = lines.filter((l) => (l.match(/\||\t/g) || []).length >= 2).length;
  const icons = (raw.match(/[\u{1F300}-\u{1FAFF}☀-➿]/gu) || []).length;
  const years = (raw.match(/\b(19|20)\d{2}\b/g) || []).length;
  // CV maker review 2026-12-03 (D4): a PDF in columns (seen by ats.js when it was read) loses the table-and-columns points,
  // whatever its text looks like once put back in order, and the fix offers the CV maker (one column).
  const flat = tableLike < 3 && !columns;
  part("layout", t("ATS-friendly layout"), (flat ? 2 : 0) + (icons < 3 ? 1.5 : 0) + (years >= 2 ? 1.5 : 0), 5);
  if (columns) check(false, t("Your CV uses columns: ATS often read them out of order"),
    t("Rebuild it in one column: the CV maker fills its form from your CV (\"📄 Fill the form from my CV\") and makes a one-column PDF."),
    2 + (icons < 3 ? 0 : 1.5), { href: "#/cv/maker", label: t("Open the CV maker") });
  else check(tableLike < 3 && icons < 3, tableLike >= 3 || icons >= 3 ? t("Tables, columns or icons found") : t("No tables, columns or icons"),
    t("Use one column and plain text: ATS often scramble tables, text boxes and icons."), (tableLike < 3 ? 0 : 2) + (icons < 3 ? 0 : 1.5));
  check(years >= 2, years >= 2 ? t("Dates found") : t("Few or no dates"), t("Add start and end dates (month and year) to each job and degree."), years >= 2 ? 0 : 1.5);

  // Parts without something to compare with (no offer skills, no job title) are left out and the rest scaled to 100.
  const max = parts.reduce((a, p) => a + p.max, 0);
  const score = Math.round((100 * parts.reduce((a, p) => a + p.got, 0)) / max);
  for (const c of checks) { c.gain = c.ok ? 0 : Math.max(0, Math.round((100 * c.lost) / max)); delete c.lost; }
  return { score, parts, checks, match, weak };
}

// "Lines to strengthen": the achievement lines with no number or no action verb at the start, 5 shown, the rest folded.
function weakLines(weak = []) {
  if (!weak.length) return null;
  const row = (w) => h("li", { class: "rounded-lg p-2 text-sm grid gap-1", style: "background:var(--bg);border:1px solid var(--line)" },
    h("span", { class: "[overflow-wrap:anywhere]" }, w.line.length > 160 ? `${w.line.slice(0, 160)}…` : w.line),
    h("span", { class: "flex flex-wrap gap-1" },
      w.verb ? null : h("span", { class: "chip !text-xs" }, t("↳ start with a verb")),
      w.number ? null : h("span", { class: "chip !text-xs" }, t("↳ add a number"))));
  return h("div", { class: "grid gap-2", "data-weak-lines": "" },
    h("p", { class: "font-semibold text-sm" }, t("Lines to strengthen ({n})", { n: weak.length })),
    h("p", { class: "mute text-xs" }, t("Rewrite each one as an achievement: a verb first, then what you did and the result (\"Automated the monthly report, from 2 days to 2 hours\").")),
    h("ul", { class: "grid gap-2" }, weak.slice(0, 5).map(row)),
    weak.length > 5 ? h("details", {}, h("summary", { class: "cursor-pointer mute text-sm" }, t("Show {n} more", { n: weak.length - 5 })),
      h("ul", { class: "grid gap-2 mt-2" }, weak.slice(5).map(row))) : null);
}

// Score ring + parts + checks. compact (CV maker sidebar): no bars, only the 3 first fixes.
export function atsView(r, { compact = false } = {}) {
  const color = fitColor(r.score), done = r.checks.filter((c) => c.ok);
  const todo = r.checks.filter((c) => !c.ok).sort((a, b) => (b.gain || 0) - (a.gain || 0)); // biggest gain first
  const ring = h("div", { class: "relative grid place-items-center shrink-0" }, progressRing(r.score / 100, compact ? 64 : 84),
    h("b", { class: "absolute text-lg", style: `color:${color}` }, String(r.score)));
  const verdict = r.score >= 80 ? t("Strong: ready to send") : r.score >= 60 ? t("Good, a few fixes will help") : r.score >= 40 ? t("Needs work before you send it") : t("Weak: fix the points below first");
  const item = (c) => h("li", { class: "flex gap-2 text-sm" }, h("span", { style: `color:${c.ok ? "var(--ok)" : "var(--bad)"}`, "aria-hidden": "true" }, c.ok ? "✓" : "✗"),
    h("span", { class: "flex-1" }, h("span", { class: c.ok ? "mute" : "font-medium" }, c.text), c.ok ? null : h("span", { class: "mute block" }, c.fix),
      !c.ok && c.action ? h("a", { href: c.action.href, class: "text-sm underline", style: "color:var(--accent-ink)" }, c.action.label) : null),
    !c.ok && c.gain > 0 ? h("span", { class: "badge shrink-0 self-start", title: t("Points this fix can add to the score") }, t("+{n} pts", { n: c.gain })) : null);
  return h("div", { class: "grid gap-3" },
    h("div", { class: "flex items-center gap-4" }, ring,
      h("div", {}, h("p", { class: "eyebrow" }, t("ATS score")), h("p", { class: "font-semibold", style: `color:${color}` }, verdict),
        compact ? null : h("p", { class: "mute text-xs" }, t("An estimate: every ATS is different. It checks what most of them read and what recruiters look for.")))),
    compact ? null : h("div", { class: "grid gap-2 sm:grid-cols-2" }, r.parts.map((p) => h("div", { class: "grid gap-1" },
      h("div", { class: "flex justify-between text-xs" }, h("span", {}, p.label), h("span", { class: "mute" }, `${Math.round(p.got)}/${p.max}`)),
      h("div", { class: "h-1.5 rounded-full", style: "background:var(--line)" },
        h("div", { class: "h-1.5 rounded-full", style: `width:${Math.round((100 * p.got) / p.max)}%;background:${fitColor((100 * p.got) / p.max)}` }))))),
    todo.length ? h("ul", { class: "grid gap-2" }, (compact ? todo.slice(0, 3) : todo).map(item))
      : h("p", { class: "text-sm", style: "color:var(--ok)" }, t("✓ Nothing to fix.")),
    compact ? null : weakLines(r.weak),
    compact || !done.length ? null : h("details", {}, h("summary", { class: "cursor-pointer mute text-sm" }, t("Passed checks ({n})", { n: done.length })),
      h("ul", { class: "grid gap-1 mt-2" }, done.map(item))));
}
