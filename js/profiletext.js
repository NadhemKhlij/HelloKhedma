// Professional summary (ROADMAP 5.5), in the letters dialog (#letterDialog, letters.js show()): a prompt to copy into the
// user's own AI assistant, then the answer pasted back and checked here.
// - openProfile({ cv, kind, l }): "cv" = the 3-4 lines at the top of a CV, "linkedin" = LinkedIn headline + About section.
//   Opened from the CV score (#/cv, cvpage.js: the active CV version) and from the Summary block of the CV maker
//   (cvmaker.js: the form's own text, when it holds more than a name and an address).
// - The text language (EN / FR) is the CV's own by default (ats.js cvLanguage), separate from the interface language.
// - profileChecks() (no DOM, tested): length, skills and numbers that are not in the CV (an AI may invent them), worn-out
//   phrases, [brackets] left to fill in.
// - "Use it in the CV maker" puts the pasted summary in the form (cvmaker.js setSummary).
// Nothing is sent or saved by HelloKhedma: the prompt leaves the device only if the user pastes it somewhere.
import { h, copyText, toast } from "./lib.js";
import { t, tn, skillLabel } from "./i18n.js";
import { state, path, byKind } from "./state.js";
import { extractSkills, matchSkills, cvLanguage } from "./ats.js";
import { cvForAi, cutNotice } from "./tailor.js";
import { show, title, tabs, ext, closeLetters, needCv } from "./letters.js";

export const LIMITS = { headline: 220, about: 2600, cvMin: 25, cvMax: 90 }; // LinkedIn: characters; CV summary: words
const MIN_CV = 200; // characters: below this, a CV maker form is still too empty to write from

const RULES = {
  en: `Rules (very important):
- Never invent experience, employers, dates, degrees, skills, tools or numbers. Use only what is in my CV.
- If a number or a detail would make it stronger but is not in my CV, write it in [brackets] so I can fill it in.
- Do not claim a skill listed as missing below.
- Plain and specific: no clichés ("passionate", "results-driven", "team player").`,
  fr: `Règles (très important) :
- N’invente jamais d’expérience, d’employeur, de date, de diplôme, de compétence, d’outil ou de chiffre. Utilise uniquement ce qui figure dans mon CV.
- Si un chiffre ou un détail rendrait le texte plus fort mais n’est pas dans mon CV, écris-le entre [crochets] pour que je le complète.
- Ne m’attribue aucune compétence indiquée comme absente ci-dessous.
- Simple et précis : pas de formules toutes faites (« passionné », « dynamique et motivé », « force de proposition »).`,
};
const TASKS = {
  cv: {
    en: (role) => `You are an experienced recruiter for ${role} roles. Write the professional summary at the top of my CV, honestly.

${RULES.en}
- 3 or 4 lines, 40 to 70 words, in English, without "I" or "my".
- Order: 1) my job title and years of experience, as my CV shows them; 2) two or three of my strongest skills for ${role} roles; 3) one result or achievement from my CV; 4) what I am looking for.
- If I am a beginner or changing careers, say it positively, with a project, a degree or a transferable experience from my CV.

Give me 2 versions, plain text only: one sober, one more direct.`,
    fr: (role) => `Tu es un recruteur expérimenté pour les postes de ${role}. Rédige l’accroche (profil) en haut de mon CV, honnêtement.

${RULES.fr}
- 3 ou 4 lignes, 40 à 70 mots, en français, sans « je » ni « mon ».
- Ordre : 1) mon métier et mes années d’expérience, tels que mon CV les montre ; 2) deux ou trois de mes compétences les plus fortes pour les postes de ${role} ; 3) un résultat ou une réalisation tirés de mon CV ; 4) ce que je recherche.
- Si je débute ou si je me reconvertis, dis-le de façon positive, avec un projet, un diplôme ou une expérience transférable de mon CV.

Donne-moi 2 versions, en texte brut : une sobre, une plus directe.`,
  },
  linkedin: {
    en: (role) => `You are an experienced recruiter for ${role} roles. Write my LinkedIn headline and About section, honestly.

${RULES.en}
- Headline: ${LIMITS.headline} characters at most, in English: the job title I target, then two or three real skills recruiters search for.
- About: 120 to 220 words, in the first person, short paragraphs. The first two lines must make a recruiter want to click "see more". Then: what I do, two proofs from my CV, my tools, what I am looking for and how to contact me.
- Never write my phone number or my postal address: the profile is public.

Answer in plain text, with "HEADLINE" then "ABOUT" above each part.`,
    fr: (role) => `Tu es un recruteur expérimenté pour les postes de ${role}. Rédige le titre et la section « Infos » de mon profil LinkedIn, honnêtement.

${RULES.fr}
- Titre : ${LIMITS.headline} caractères au maximum, en français : le métier que je vise, puis deux ou trois vraies compétences que les recruteurs recherchent.
- Infos : 120 à 220 mots, à la première personne, en paragraphes courts. Les deux premières lignes doivent donner envie de cliquer sur « voir plus ». Ensuite : ce que je fais, deux preuves tirées de mon CV, mes outils, ce que je recherche et comment me contacter.
- N’écris jamais mon numéro de téléphone ni mon adresse postale : le profil est public.

Réponds en texte brut, avec « TITRE » puis « INFOS » au-dessus de chaque partie.`,
  },
};
const LABELS = {
  en: { have: "Skills for this job found in my CV", lack: "Skills missing from my CV (do not claim them)", none: "none detected", cv: "MY CV" },
  fr: { have: "Compétences du métier présentes dans mon CV", lack: "Compétences absentes de mon CV (ne pas me les attribuer)", none: "aucune détectée", cv: "MON CV" },
};
export function profilePrompt({ kind, l, role, matched = [], missing = [], cv }) {
  const w = LABELS[l], sep = l === "fr" ? " :" : ":";
  return `${TASKS[kind][l](role)}

${w.have}${sep} ${matched.join(", ") || w.none}
${w.lack}${sep} ${missing.join(", ") || w.none}

=== ${w.cv} ===
${cv}`;
}

const fold = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const CLICHES = /\b(passionate|results?[- ]driven|team player|hard[- ]?working|self[- ]starter|go[- ]getter|think outside the box|passionnee?|motivee?|dynamique|force de proposition|esprit d.equipe)\b/g;
// "1,200", "1 200" and "1200" are the same number; "3.5" and "3,5" too; the digit of a name (S3, GA4) is not one.
const numbers = (s) => (String(s || "").match(/(?<![\p{L}\d])(?:\d{1,3}(?:[.,\u00a0\u202f ]\d{3})+(?!\d)|\d+(?:[.,]\d+)?)/gu) || [])
  .map((n) => n.replace(/[.,\u00a0\u202f ](?=\d{3}(?!\d))/g, "").replace(",", "."));

// What to look at in a pasted text. part: "cv" | "headline" | "about". Returns { words, chars, length: "ok" | "short" |
// "long", skills: [names not in the CV], numbers: [not in the CV], cliches: [found], brackets: [left to fill in] }.
export function profileChecks(text, cv, part) {
  const s = String(text || "").trim(), words = s.split(/\s+/).filter(Boolean).length, chars = [...s].length;
  const length = part === "cv" ? (words < LIMITS.cvMin ? "short" : words > LIMITS.cvMax ? "long" : "ok") : chars > LIMITS[part] ? "long" : "ok";
  const known = new Set(extractSkills(cv).map((x) => x.name)), inCv = new Set(numbers(cv));
  const brackets = [...new Set(s.match(/\[[^\]\n]+\]/g) || [])];
  const filled = s.replace(/\[[^\]\n]+\]/g, " "); // what is in brackets is a question to the user, not a claim
  return {
    words, chars, length, brackets,
    skills: extractSkills(filled).map((x) => x.name).filter((n) => !known.has(n)),
    numbers: [...new Set(numbers(filled))].filter((n) => !inCv.has(n)),
    cliches: [...new Set(fold(s).match(CLICHES) || [])],
  };
}

function checksView(text, cv, part) {
  const c = profileChecks(text, cv, part);
  const row = (ok, msg) => h("li", { style: `color:var(${ok ? "--ok" : "--warn"})` }, `${ok ? "✓" : "⚠"} ${msg}`);
  const size = part === "cv" ? tn(c.words, "{n} word", "{n} words") : t("{n} of {max} characters", { n: c.chars, max: LIMITS[part] });
  return h("ul", { class: "grid gap-1 text-sm", "data-profile-checks": part }, [
    row(c.length === "ok", c.length === "ok" ? size : c.length === "short" ? t("{size}: a little short, aim for 40 to 70 words", { size })
      : part === "cv" ? t("{size}: too long, aim for 40 to 70 words", { size }) : t("{size}: LinkedIn will refuse it, shorten it", { size })),
    c.skills.length ? row(false, t("Not in your CV: {list}. Remove it, or add it to your CV if it is true.", { list: c.skills.map(skillLabel).join(", ") })) : null,
    c.numbers.length ? row(false, t("Numbers that are not in your CV: {list}. Check them.", { list: c.numbers.join(", ") })) : null,
    !c.skills.length && !c.numbers.length ? row(true, t("No skill or number that your CV does not show")) : null,
    c.cliches.length ? row(false, t("Worn-out words: {list}. A fact says more.", { list: c.cliches.join(", ") })) : null,
    c.brackets.length ? row(false, t("Still to fill in: {list}", { list: c.brackets.join(", ") })) : null,
  ].filter(Boolean));
}

// cv: the text to write from (the CV maker's form); the active CV version when it is missing or too short.
// pasted: what the user already pasted, kept when a tab is changed.
export function openProfile({ cv = "", kind = "cv", l = null, pasted = {} } = {}) {
  const source = cv.trim().length >= MIN_CV ? cv : state.cv.text.trim() ? state.cv.text : cv;
  const role = path()?.name || "";
  const heading = title(t("Professional summary"), t("For the {path} path", { path: role }));
  if (!source.trim()) { show(heading, needCv()); return; }
  const lg = l || cvLanguage(source), { text: cvPart, cut } = cvForAi(source);
  const wanted = extractSkills(byKind("keyword").map((k) => k.title).join(" ; ")).map((s) => s.name);
  const m = matchSkills(wanted, new Set(extractSkills(source).map((s) => s.name)));
  const prompt = profilePrompt({ kind, l: lg, role, matched: m.matched.map(skillLabel), missing: m.missing.map(skillLabel), cv: cvPart });
  const reopen = (next) => openProfile({ cv, kind, l: lg, pasted, ...next });
  const area = h("textarea", { class: "input w-full text-xs font-mono", rows: "7", readonly: true, "aria-label": t("Prompt for your AI assistant") }, prompt);

  const box = (part, label, rows) => {
    const out = h("div", { "aria-live": "polite" });
    const el = h("textarea", { class: "input w-full text-sm", rows });
    el.value = pasted[part] || "";
    const check = () => { pasted[part] = el.value; out.replaceChildren(...(el.value.trim() ? [checksView(el.value, source, part)] : [])); };
    el.addEventListener("input", check);
    check();
    return h("div", { class: "grid gap-2" }, h("label", { class: "grid gap-1 text-sm" }, label, el), out);
  };
  const use = async () => {
    const text = (pasted.cv || "").trim();
    if (!text) { toast(t("Paste the summary first.")); return; }
    const maker = await import("./cvmaker.js");
    if (!maker.setSummary(text)) return;
    closeLetters();
    if (location.hash === "#/cv/maker") maker.renderCvMaker(); else location.hash = "#/cv/maker";
    toast(t("Summary added to the CV maker. Read it once more before sending your CV."));
  };

  show(heading,
    tabs(t("Where it goes"), [["cv", t("Top of my CV")], ["linkedin", t("LinkedIn profile")]], kind, (k) => reopen({ kind: k })),
    h("p", { class: "text-sm" }, kind === "cv"
      ? t("The first lines a recruiter reads. Copy the prompt into your own AI assistant, then paste its answer below: HelloKhedma checks it against your CV.")
      : t("Your headline and your About section. Copy the prompt into your own AI assistant, then paste its answer below: HelloKhedma checks it against your CV.")),
    h("div", { class: "flex flex-wrap items-center gap-2" }, h("span", { class: "mute text-sm" }, t("Text language")),
      tabs(t("Text language"), [["en", "English"], ["fr", "Français"]], lg, (next) => reopen({ l: next }))),
    cutNotice(cut),
    area,
    h("p", { class: "mute text-xs" }, t("This prompt contains your CV. It only leaves this device if you paste it somewhere.")),
    h("div", { class: "flex flex-wrap gap-2" },
      h("button", { type: "button", class: "btn", onClick: () => copyText(prompt, area, t("Prompt copied. Paste it into your AI assistant.")) }, t("📋 Copy the prompt")),
      ext("https://claude.ai/new", t("Open Claude ↗")), ext("https://chatgpt.com/", t("Open ChatGPT ↗"))),
    ...(kind === "cv"
      ? [box("cv", t("Paste the version you prefer"), "4"),
        h("button", { type: "button", class: "btn-ghost justify-self-start", onClick: use }, t("Use it in the CV maker"))]
      : [box("headline", t("Paste the headline"), "2"), box("about", t("Paste the About section"), "7")]));
}
