// Output checks of the cv-tailor function (modes "cv" and "improve"; CV maker review 2026-12-03, A5): plain rules run on
// the AI's CV against the CV that was sent, with no extra AI call and nothing stored or logged.
// Plain JavaScript with no imports: index.ts (Deno) imports it, and tests/smoke.spec.mjs (Node) tests it directly.
//
// checkCv(input, out, { today, lang }) → { problems: [{ kind, severe, where, value }], inWords, outWords }
//   input: the CV text sent; out: the AI's CV (CV maker fields); today: "YYYY-MM-DD"; lang: the CV's language.
//   kind "number"  a number of the new CV that the CV does not have (years of experience that fit the CV's dates pass)
//        "year"    a start or end year that the CV does not have
//        "entity"  an employer, school, degree or certification that the CV does not name
//        "contact" an email, phone or link that the CV does not have
//        "language" the new CV is not in the CV's language
//        "tense"   a bullet of a job that has ended starts with a verb in the present (English and French)
//        "short"   the new CV has far fewer words than the CV (a hint to look at what was removed)
//   severe = worth a second AI call (index.ts retries once, with retryPrompt()): invented numbers, years, entities,
//   the wrong language, and present tense on 3 lines or more (contact details are simply removed by finish()).
// retryPrompt(problems) → the message that lists them for the second call (English, for the model).
// finish(input, out, problems, uiLang) → the CV to send back: invented contact details and certifications removed,
//   invented numbers that remain replaced by [number?], and a note per remaining problem (in the interface language); a note asking for the
//   phone or LinkedIn when the CV has none (A6).
// cvLanguage(text) → "fr" | "en" (the CV's own language, A7); findPhone(text) → the first phone number or "" (the same
//   rules as js/cvparse.js findPhone: a copy, as the function cannot import the site's files).

const fold = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const wordsOf = (s) => fold(s).match(/[a-z0-9]+/g) || [];

export function cvLanguage(text) {
  const FR = new Set(["le", "la", "les", "des", "du", "et", "pour", "avec", "dans", "sur", "une", "aux", "est", "par", "au", "ete", "mes", "nos"]);
  const EN = new Set(["the", "and", "of", "to", "for", "with", "on", "an", "is", "by", "at", "my", "our", "from", "as", "in"]);
  let fr = 0, en = 0;
  for (const w of wordsOf(text)) { if (FR.has(w)) fr++; if (EN.has(w)) en++; }
  return fr > en ? "fr" : "en";
}

const PHONE_RUN = /(?:\+|\b00)?\(?\d[\d\s.()\/-]{6,}\d/g;
export function findPhone(text) {
  const all = String(text || "");
  for (const m of all.matchAll(PHONE_RUN)) {
    const s = m[0].trim(), digits = s.replace(/\D/g, ""), groups = s.split(/[\s.()\/-]+/).filter(Boolean);
    if (digits.length < 8 || digits.length > 15) continue;
    if (groups.length > 1 && groups.some((g) => g.length > 4)) continue;
    if (groups.every((g) => /^(19|20)\d{2}$/.test(g) || /^(0?[1-9]|1[0-2]|[12]\d|3[01])$/.test(g))) continue; // dates
    const after = all.slice(m.index + m[0].length, m.index + m[0].length + 6);
    if (/^\s*(€|\$|£|eur|usd|tnd|dt\b|k\b|m\b|million)/i.test(after) || /[€$£]\s*$/.test(all.slice(Math.max(0, m.index - 3), m.index))) continue;
    if (!/^(\+|00|0|\()/.test(s) && !/^\d{2}[\s.]\d{3}[\s.]\d{3}$|^\d{3}[\s.-]\d{3}[\s.-]\d{4}$/.test(s)) continue;
    return s;
  }
  return "";
}

// Numbers, normalised: "1,121" and "1 121" → 1121, "2,5" → 2.5, "03" → 3; "50k" / "1.2M" also give 50000 / 1200000.
const NUM_WORDS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, twenty: 20, thirty: 30, fifty: 50, hundred: 100, deux: 2, trois: 3, quatre: 4, cinq: 5, sept: 7, huit: 8, neuf: 9,
  dix: 10, onze: 11, douze: 12, quinze: 15, vingt: 20, trente: 30, cinquante: 50, cent: 100, dozen: 12, douzaine: 12 };
function numbers(text) {
  const s = String(text ?? "").replace(/(\d)[\s  ,](?=\d{3}\b)/g, "$1"); // thousands separators
  const out = [];
  for (const m of s.matchAll(/(\d+(?:[.,]\d+)?)\s*(k\b|m\b|million|mn\b|bn\b|billion|milliards?)?/gi)) {
    const raw = m[1].replace(",", "."), n = Number(raw);
    if (!Number.isFinite(n)) continue;
    const unit = (m[2] || "").toLowerCase(), scale = unit === "k" ? 1e3 : /^(m|million|mn)$/.test(unit) ? 1e6 : unit ? 1e9 : 1;
    out.push({ raw: m[0].trim(), at: m.index, value: n, scaled: n * scale });
  }
  return out;
}
const key = (n) => String(Math.round(n * 1000) / 1000);
function numberSet(text) {
  const set = new Set();
  for (const x of numbers(text)) { set.add(key(x.value)); set.add(key(x.scaled)); }
  for (const w of wordsOf(text)) if (NUM_WORDS[w]) set.add(String(NUM_WORDS[w]));
  return set;
}

// The text fields of the AI's CV, with where they are (for the notes and the retry message).
function fields(out) {
  const f = [];
  const add = (where, text) => { if (String(text ?? "").trim()) f.push({ where, text: String(text) }); };
  add("headline", out.headline); add("summary", out.summary); add("skills", out.skills);
  for (const e of out.experience || []) {
    const job = [e.role, e.company].filter(Boolean).join(", ");
    add(job, e.role); add(job, e.location); add(job, e.context);
    for (const b of String(e.bullets || "").split("\n")) add(job, b);
  }
  for (const e of out.education || []) add([e.degree, e.school].filter(Boolean).join(", "), e.details);
  for (const p of out.projects || []) { add(p.name, p.name); for (const b of String(p.bullets || "").split("\n")) add(p.name, b); }
  for (const v of out.involvement || []) add(v.org, [v.org, v.role].join(" "));
  for (const c of String(out.certifications || "").split("\n")) add("certifications", c);
  add("languages", out.languages);
  return f;
}
const DATE_PART = /\b(0?[1-9]|1[0-2])[/.-](?=(19|20)\d{2}\b)/g; // the month of "03/2023": checked as a year only

const GENERIC = new Set(["bank", "group", "groupe", "sas", "sa", "ltd", "inc", "llc", "gmbh", "plc", "the", "and", "of", "de", "la", "le",
  "du", "des", "et", "company", "consulting", "services", "solutions", "university", "universite", "school", "ecole", "institute",
  "institut", "college", "certified", "certification", "certificate", "certificat", "foundation", "professional", "associate"]);
function named(input, name, share = 0.5) {
  const all = new Set(wordsOf(input)), words = wordsOf(name).filter((w) => (w.length >= 3 || /\d/.test(w)) && !GENERIC.has(w));
  if (!words.length) return fold(input).includes(fold(name).trim());
  return words.filter((w) => all.has(w)).length / words.length >= share;
}

// Verbs in the present (or base form) at the start of a line. English: base forms and their -s forms; French: present
// forms of -er verbs ("gère", "pilote", unlike "géré", "piloté") and some others, without the nouns they look like.
const EN_BASE = new Set(["handle", "run", "manage", "lead", "build", "design", "develop", "create", "improve", "reduce", "increase",
  "automate", "launch", "deliver", "analyse", "analyze", "implement", "migrate", "optimise", "optimize", "deploy", "maintain", "write",
  "train", "resolve", "support", "coordinate", "organise", "organize", "achieve", "cut", "save", "grow", "drive", "own", "monitor",
  "document", "test", "define", "mentor", "configure", "integrate", "provide", "investigate", "oversee", "sell", "teach", "make",
  "take", "perform", "execute", "conduct", "ensure", "administer", "troubleshoot", "diagnose", "escalate", "liaise", "collaborate",
  "negotiate", "prospect", "recruit", "present", "prepare", "produce", "review", "track", "report", "plan", "schedule", "prioritise",
  "prioritize", "streamline", "simplify", "consolidate", "establish", "introduce", "answer", "respond", "assist", "help", "guide",
  "advise", "operate", "process", "reconcile", "validate", "verify", "audit", "assess", "evaluate", "identify", "secure", "install",
  "upgrade", "facilitate", "contribute", "participate", "follow", "check", "fix", "communicate", "onboard", "coach", "supervise",
  "forecast", "generate", "work", "act", "serve", "partner", "pass"]); // not "set", "cut", "put", "read": the same in the past
const FR_ER = new Set(["ger", "pilot", "assur", "developp", "analys", "coordonn", "accompagn", "anim", "automatis", "optimis", "deploi",
  "administr", "supervis", "surveill", "conseill", "negoci", "prospect", "recrut", "install", "securis", "audit", "evalu", "identifi",
  "prepar", "present", "planifi", "men", "remport", "simplifi", "standardis", "fiabilis", "encadr", "realis", "modelis", "configur",
  "integr", "redig", "lanc", "livr", "cre", "amelior", "augment", "migr", "trait", "diagnostiqu", "escalad", "exploit", "contribu",
  "particip", "organis", "elabor", "accueill", "assist", "factur", "valid", "verifi", "corrig", "industrialis", "travaill"]);
const FR_NOUNS = new Set(["analyse", "recette", "forme", "controle", "pilote", "support", "suivi", "livre", "test", "document", "audit",
  "presente", "gestion", "animation", "creation", "migration", "integration", "assistance", "realisation"]);
const FR_OTHER = new Set(["concois", "conduis", "produis", "construis", "definis", "definit", "etablis", "etablit", "fournis", "fournit",
  "maintiens", "maintient", "obtiens", "obtient", "reduis", "mets", "resous", "resout", "ecris", "interviens", "intervient", "garantis",
  "garantit", "concoit", "accrois", "accroit"]);
export function presentStart(line, lang = "en") {
  const first = String(line).trim().replace(/^[-•*▪●·]\s*/, "").split(/[\s,:;.()/]+/)[0] || "";
  const low = first.toLowerCase(), w = fold(first);
  if (!w) return false;
  if (lang === "fr" || /[àâçéèêëîïôûù]/.test(low)) {
    if (FR_OTHER.has(w)) return true;
    if (low.endsWith("é") || low.endsWith("és") || low.endsWith("ée") || FR_NOUNS.has(w)) return false;
    const stem = w.replace(/(ent|es|e)$/, "");
    if (stem !== w && FR_ER.has(stem)) return true;
    if (lang === "fr") return false;
  }
  if (EN_BASE.has(w)) return true;
  if (w.endsWith("ies") && EN_BASE.has(`${w.slice(0, -3)}y`)) return true;
  if (w.endsWith("es") && EN_BASE.has(w.slice(0, -2))) return true;
  return w.endsWith("s") && EN_BASE.has(w.slice(0, -1));
}

// "08/2025", "2025", "Aug 2025" → [2025, 8]; a current job (empty, "Present", "Aujourd'hui") → null.
function endOf(end) {
  const s = fold(end).trim();
  if (!s || /present|current|now|today|aujourd|en cours|actuel/.test(s)) return null;
  const y = s.match(/(19|20)\d{2}/)?.[0];
  if (!y) return null;
  const m = s.match(/\b(0?[1-9]|1[0-2])[/.-](19|20)\d{2}/)?.[1];
  return [Number(y), m ? Number(m) : 12];
}

const LABEL = { en: "English", fr: "French" };

/** @param {string} input @param {any} out @param {{ today?: string, lang?: string }} [opts] */
export function checkCv(input, out, { today = new Date().toISOString().slice(0, 10), lang } = {}) {
  const problems = [], src = String(input || ""), cvLang = lang || cvLanguage(src);
  const have = numberSet(src), years = new Set(src.match(/\b(19|20)\d{2}\b/g) || []);
  const yearNow = Number(today.slice(0, 4)), monthNow = Number(today.slice(5, 7));
  const firstYear = Math.min(...[...years].map(Number).filter((y) => y >= 1950 && y <= yearNow), yearNow);
  const push = (kind, severe, where, value) => problems.push({ kind, severe, where, value });

  // A certification the CV does not name is one problem (it is left out), not one more per number in its line.
  const certName = (c) => c.replace(/\(?\b(19|20)\d{2}\)?/g, "").replace(/[,;–-]\s*$/, "").trim();
  const badCert = (c) => !named(src, certName(c));
  // Numbers: each must be in the CV; years of experience pass when the CV's dates allow them ("7 years").
  for (const f of fields(out)) {
    if (f.where === "certifications" && badCert(f.text)) continue;
    const text = f.text.replace(DATE_PART, "");
    for (const n of numbers(text)) {
      if (n.value <= 1 || have.has(key(n.value)) || have.has(key(n.scaled))) continue;
      const tail = text.slice(n.at + n.raw.length, n.at + n.raw.length + 12);
      if (/^\+?\s*(years?|yrs|ans|annees)/i.test(fold(tail)) && n.value <= yearNow - firstYear + 1) continue;
      push("number", true, f.where, n.raw);
    }
  }
  // Dates, employers, schools, degrees and certifications.
  const dated = [...(out.experience || []).map((e) => [[e.role, e.company].filter(Boolean).join(", "), e]),
    ...(out.education || []).map((e) => [[e.degree, e.school].filter(Boolean).join(", "), e]), ...(out.involvement || []).map((v) => [v.org, v])];
  for (const [where, e] of dated) {
    for (const d of [e.start, e.end]) for (const y of String(d || "").match(/\b(19|20)\d{2}\b/g) || []) if (!years.has(y)) push("year", true, where, y);
  }
  for (const e of out.experience || []) if (e.company && !named(src, e.company)) push("entity", true, "experience", e.company);
  for (const e of out.education || []) {
    if (e.school && !named(src, e.school)) push("entity", true, "education", e.school);
    if (e.degree && (out.lang || cvLang) === cvLang && !named(src, e.degree)) push("entity", true, "education", e.degree);
  }
  for (const c of String(out.certifications || "").split("\n").map((l) => l.trim()).filter(Boolean)) {
    if (badCert(c)) push("entity", true, "certifications", certName(c));
  }
  // Contact details: copied from the CV or empty.
  const flat = fold(src).replace(/\s+/g, ""), digits = src.replace(/\D/g, "");
  // Not severe: finish() removes them, no second call needed. A phone in another format passes (the last 8 digits).
  if (out.email && !fold(src).includes(fold(out.email).trim())) push("contact", false, "email", out.email);
  if (out.phone && !digits.includes(String(out.phone).replace(/\D/g, "").slice(-8))) push("contact", false, "phone", out.phone);
  for (const l of String(out.links || "").split("\n").map((x) => x.trim()).filter(Boolean)) {
    if (!flat.includes(fold(l).replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "").replace(/\s+/g, ""))) push("contact", false, "links", l);
  }
  // Language.
  if (out.lang && out.lang !== cvLang) push("language", true, "lang", cvLang);
  // Tense: the bullets of a job that has ended are in the past.
  const tense = [];
  for (const e of out.experience || []) {
    const end = endOf(e.end);
    if (!end || end[0] > yearNow || (end[0] === yearNow && end[1] >= monthNow)) continue;
    const job = [e.role, e.company].filter(Boolean).join(", ");
    for (const b of String(e.bullets || "").split("\n").map((x) => x.trim()).filter(Boolean)) if (presentStart(b, out.lang || cvLang)) tense.push([job, b]);
  }
  for (const [job, b] of tense) push("tense", tense.length >= 3, job, b);
  // Length.
  const inWords = wordsOf(src).length, outWords = fields(out).reduce((a, f) => a + wordsOf(f.text).length, 0)
    + wordsOf([out.name, out.email, out.phone, out.location, out.links].join(" ")).length
    + (out.experience || []).reduce((a, e) => a + wordsOf([e.company, e.start, e.end].join(" ")).length, 0)
    + (out.education || []).reduce((a, e) => a + wordsOf([e.degree, e.school, e.location, e.start, e.end].join(" ")).length, 0);
  if (inWords > 350 && outWords < inWords * 0.6) push("short", false, "", `${outWords}/${inWords}`);
  return { problems, inWords, outWords };
}

// The second call's message: what to correct, for the model.
export function retryPrompt(problems) {
  const say = {
    number: (p) => `- The number "${p.value}" (${p.where}) is not in the CV. Use only the CV's numbers, with their meaning, or write [number?].`,
    year: (p) => `- The year ${p.value} (${p.where}) is not in the CV. Use the CV's real dates.`,
    entity: (p) => `- "${p.value}" (${p.where}) is not named in the CV. Never add an employer, school, degree or certification.`,
    contact: (p) => `- The ${p.where} "${p.value}" is not in the CV. Copy contact details exactly from the CV, or leave them empty.`,
    language: (p) => `- The CV is written in ${LABEL[p.value]}: write the new CV in ${LABEL[p.value]} (lang "${p.value}").`,
    tense: (p) => `- "${p.value}" (${p.where}) is in the present, but this job has ended: write it in the past tense.`,
    short: () => "- The new CV is much shorter than the CV: keep more of its achievements, within the page budget.",
  };
  return ["Your CV has these problems. Correct them and answer with the whole corrected CV in the same format; keep everything else as it is.",
    ...problems.map((p) => say[p.kind](p))].join("\n");
}

// Notes for the job seeker, in the interface language.
const NOTE = {
  en: {
    number: (p) => `Check this number: "${p.value}" (${p.where}) is not in your CV. It was replaced by [number?]: write the real one or delete it.`,
    year: (p) => `Check the dates of "${p.where}": ${p.value} is not in your CV.`,
    entity: (p) => `Check "${p.value}": it is not named in your CV.`,
    dropped: (p) => `"${p.value}" was not in your CV, so it was left out.`,
    language: () => "This CV is not in the language of your CV: check it, or try again.",
    tense: (p) => `Write this line in the past tense, as the job has ended: "${p.value}" (${p.where}).`,
    short: (p) => `The new CV has ${p.value.split("/")[0]} words, yours had ${p.value.split("/")[1]}: look at what was removed and restore what matters.`,
    phone: "Your CV has no phone number: add the one you answer (recruiters often call first).",
    linkedin: "Your CV has no LinkedIn link: add it if you have a profile (recruiters open it).",
  },
  fr: {
    number: (p) => `Vérifiez ce nombre : « ${p.value} » (${p.where}) n’est pas dans votre CV. Il a été remplacé par [number?] : écrivez le vrai nombre ou supprimez-le.`,
    year: (p) => `Vérifiez les dates de « ${p.where} » : ${p.value} n’est pas dans votre CV.`,
    entity: (p) => `Vérifiez « ${p.value} » : ce nom n’est pas dans votre CV.`,
    dropped: (p) => `« ${p.value} » n’était pas dans votre CV : il a été retiré.`,
    language: () => "Ce CV n’est pas dans la langue de votre CV : vérifiez-le, ou réessayez.",
    tense: (p) => `Mettez cette ligne au passé, le poste est terminé : « ${p.value} » (${p.where}).`,
    short: (p) => `Le nouveau CV compte ${p.value.split("/")[0]} mots, le vôtre ${p.value.split("/")[1]} : regardez ce qui a été retiré et rétablissez ce qui compte.`,
    phone: "Votre CV n’a pas de numéro de téléphone : ajoutez celui auquel vous répondez (les recruteurs appellent souvent d’abord).",
    linkedin: "Votre CV n’a pas de lien LinkedIn : ajoutez-le si vous avez un profil (les recruteurs l’ouvrent).",
  },
};

// The CV sent back: invented contact details removed, invented numbers left after the retry replaced by [number?], and
// a note for each remaining problem; a note asking for the phone or LinkedIn when the CV has none (A6).
export function finish(input, out, problems, uiLang = "en") {
  const N = NOTE[uiLang === "fr" ? "fr" : "en"], cv = structuredClone(out), notes = [];
  for (const p of problems) {
    const drop = p.kind === "contact" || (p.kind === "entity" && p.where === "certifications");
    if (p.kind === "contact") {
      if (p.where === "links") cv.links = String(cv.links || "").split("\n").filter((l) => l.trim() !== p.value).join("\n");
      else cv[p.where] = "";
    }
    if (drop && p.kind === "entity") cv.certifications = String(cv.certifications || "").split("\n").filter((l) => !l.includes(p.value)).join("\n");
    if (p.kind === "number") {
      // The number alone, not inside another one ("40" is not replaced in "2040" or "400").
      const re = new RegExp(`(?<![\\d.,])${p.value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\d])`, "g");
      const swap = (s) => String(s ?? "").replace(re, "[number?]");
      for (const k of ["headline", "summary", "skills", "certifications", "languages"]) cv[k] = swap(cv[k]);
      for (const e of cv.experience || []) { e.context = swap(e.context); e.bullets = swap(e.bullets); }
      for (const pr of cv.projects || []) pr.bullets = swap(pr.bullets);
      for (const e of cv.education || []) e.details = swap(e.details);
    }
    notes.push(drop ? N.dropped(p) : N[p.kind](p));
  }
  const asked = (re) => [...(cv.notes || []), ...notes].some((n) => re.test(n));
  if (!findPhone(input) && !cv.phone && !asked(/phone|t[ée]l[ée]phone/i)) notes.push(N.phone);
  if (!/linkedin\.com\/in\//i.test(input) && !asked(/linkedin/i)) notes.push(N.linkedin);
  cv.notes = [...(cv.notes || []), ...[...new Set(notes)]];
  return cv;
}
