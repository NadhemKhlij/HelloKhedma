// "Tailor my CV" dialog (#tailorDialog), opened from an offer card (offers.js) or the CV match (cvpage.js).
// - Honest gap analysis, computed in the browser (ats.js): skills of the offer found in the active CV, the lines of
//   the CV that mention them (to put forward) and the missing skills, with the trainings that close them (gaps.js).
// - A ready-made prompt for the user's own AI assistant (Claude, ChatGPT…): CV + offer + skills + strict honesty
//   rules (never invent experience, skills or numbers). Folded under "Show the prompt" (it is long); copied to the
//   clipboard only.
//   The prompt templates (PROMPTS) are content, written in English and French like the interface.
// - "Rewrite with AI" (aiSection): signed-in users only. After a notice shown before every send, the CV and the offer
//   go to the cv-tailor Edge Function (Claude API, daily limit per account), which stores nothing. This is the only
//   place where the CV text leaves the browser, and only on that explicit click. "Create my CV for this offer" (same
//   notice, same limit) gets the whole CV back as structured data and opens it in the CV maker (cvmaker.js).
// - improveBox(): "✨ Improve my CV with AI" under the CV score on #/cv, with no offer (mode "improve", same notice and limit).
// - CV maker review 2026-12-03: the AI reads 12,000 characters of the CV at most (cvForAi): the cut falls at a line end
//   and every notice before sending (and the prompt to copy) says what is not sent (A8); the CV's own language goes with
//   it (cvLang, ats.js cvLanguage), so a French interface does not turn an English CV into French (A7).
import { $, h, copyText, toast } from "./lib.js";
import { t, lang, skillLabel } from "./i18n.js";
import { sb } from "./supabase.js";
import { state, path, fitColor, skillChip } from "./state.js";
import { extractSkills, matchSkills, cvLanguage } from "./ats.js";
import { sectionOf } from "./atsscore.js";
// cvmaker.js is loaded when an AI CV arrives (audit 2026-11-23 P3); opening #/cv/maker sets it up (cvpage.js).
import { gapTrainings } from "./gaps.js";
import { countFeature } from "./usage.js";

const PROMPTS = {
  en: ({ role, matched, missing, title, company, offer, cv }) => `You are an experienced recruiter and CV coach for ${role} roles. Help me tailor my CV to the job offer below, honestly.

Rules (very important):
- Never invent experience, employers, dates, degrees, skills, tools or numbers. Use only what is in my CV.
- Rewrite and reorder my existing bullet points so the ones that match the offer come first, using the offer's wording when it is true for me.
- If a bullet would be stronger with a number I did not give (volume, time saved, %), do not make one up: write [number?] and ask me.
- Do not add a skill the offer asks for that my CV does not show: list it under "Gaps" with an honest way to address it (a related experience I really have, a course to take, or how to talk about it in the interview).
- Write in the same language as my CV, and keep it concise.

Answer with:
1. A 2–3 line profile summary for this offer.
2. My rewritten bullet points, grouped by job, most relevant first.
3. Gaps: requirements I do not meet, and how to address each one honestly.
4. Questions for me: missing numbers or details that would make the CV stronger.

Skills from the offer found in my CV: ${matched || "none detected"}
Skills from the offer missing from my CV: ${missing || "none detected"}

=== JOB OFFER: ${title}${company ? ` at ${company}` : ""} ===
${offer}

=== MY CV ===
${cv}`,
  fr: ({ role, matched, missing, title, company, offer, cv }) => `Tu es un recruteur expérimenté et un coach CV pour les postes de ${role}. Aide-moi à adapter mon CV à l’offre d’emploi ci-dessous, honnêtement.

Règles (très important) :
- N’invente jamais d’expérience, d’employeur, de date, de diplôme, de compétence, d’outil ou de chiffre. Utilise uniquement ce qui figure dans mon CV.
- Réécris et réordonne mes puces existantes pour que celles qui correspondent à l’offre passent en premier, en reprenant le vocabulaire de l’offre quand il est vrai pour moi.
- Si une puce serait plus forte avec un chiffre que je n’ai pas donné (volume, temps gagné, %), n’en invente pas : écris [chiffre ?] et pose-moi la question.
- N’ajoute pas une compétence demandée par l’offre que mon CV ne montre pas : liste-la dans « Écarts » avec une façon honnête d’y répondre (une expérience proche que j’ai vraiment, une formation à suivre, ou comment en parler en entretien).
- Écris dans la même langue que mon CV, et reste concis.

Réponds avec :
1. Un résumé de profil de 2 à 3 lignes pour cette offre.
2. Mes puces réécrites, regroupées par poste, les plus pertinentes d’abord.
3. Écarts : les exigences que je ne remplis pas, et comment répondre honnêtement à chacune.
4. Questions pour moi : les chiffres ou détails manquants qui rendraient le CV plus fort.

Compétences de l’offre présentes dans mon CV : ${matched || "aucune détectée"}
Compétences de l’offre absentes de mon CV : ${missing || "aucune détectée"}

=== OFFRE D’EMPLOI : ${title}${company ? ` chez ${company}` : ""} ===
${offer}

=== MON CV ===
${cv}`,
};

// Lines of the CV that mention at least one skill of the offer, with those skills (most skills first).
function linesToPutForward(cvText, wanted) {
  const want = new Set(wanted);
  return cvText.split(/\n+/).map((line) => line.replace(/^[\s•\-–*·]+/, "").trim()).filter((line) => line.length > 15)
    .map((line) => ({ line, skills: extractSkills(line).map((s) => s.name).filter((n) => want.has(n)) }))
    .filter((x) => x.skills.length)
    .sort((a, b) => b.skills.length - a.skills.length)
    .slice(0, 6);
}

const copy = (text, area, message = t("Prompt copied. Paste it into your AI assistant.")) => { countFeature("tailor_prompt"); return copyText(text, area, message); };

// Messages for the error codes of the cv-tailor function.
const AI_ERRORS = {
  signed_out: "Sign in to use AI rewriting.",
  limit: "Daily limit reached (5 AI rewrites a day). Use the prompt to copy, or try again tomorrow.",
  not_configured: "AI rewriting is not set up yet. Use the prompt to copy meanwhile.",
  refusal: "The AI declined this request. Use the prompt to copy instead.",
  too_long: "Your CV or the offer is too long for AI rewriting. Use the prompt to copy.",
  busy: "The AI service is busy. Try again in a minute.",
  unreachable: "The AI service can't be reached (no connection, or not set up yet). Use the prompt to copy meanwhile.",
  truncated: "The CV was too long to finish. Try again.",
  outdated: "This needs the latest cv-tailor function: it is not deployed yet.",
};

// "Rewrite with AI": signed-in users only, a notice before every send. Two actions, one daily limit:
// - "Correct, tailor and create my CV" (main action, one AI call): the whole CV corrected and tailored to the offer,
//   loaded into the CV maker (cvmaker.js, #/cv/maker) with what was changed, the gaps and the [number?] to fill in;
//   the user checks it there and prints it or saves it as a CV version;
// - "Rewrite with AI": rewritten bullet points, gaps and questions as text only, with a copy button.
// The CV and the offer go to the cv-tailor function (Claude API) only when the user confirms the notice.
// The CV as the AI gets it: 12,000 characters at most (the cv-tailor function's limit), cut at the end of a line. cut:
// null, or { chars, from, heads }: the CV's length, the first words not sent and the headings in the part not sent.
const MAX_CV = 12000;
export function cvForAi(text = state.cv.text) {
  const all = String(text || "");
  if (all.length <= MAX_CV) return { text: all, cut: null };
  let end = all.lastIndexOf("\n", MAX_CV);
  if (end < MAX_CV * 0.8) end = MAX_CV;
  const rest = all.slice(end).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const heads = [...new Set(rest.filter((l) => sectionOf(l) || (l.length <= 40 && /\p{L}/u.test(l) && l === l.toUpperCase())))].slice(0, 4);
  return { text: all.slice(0, end), cut: { chars: all.length, from: (rest[0] || "").slice(0, 60), heads } };
}
// Said before every send (and under the prompt to copy) when the CV is cut.
export function cutNotice(cut) {
  if (!cut) return null;
  return h("p", { class: "text-xs", style: "color:var(--warn)", "data-cv-cut": "" },
    t("Your CV is too long for the AI ({n} characters, 12,000 at most): the end is not sent, from \"{from}…\".", { n: cut.chars.toLocaleString(lang), from: cut.from }),
    cut.heads.length ? ` ${t("Not sent with it: {list}.", { list: cut.heads.join(", ") })}` : "",
    ` ${t("Shorten your CV, or move what matters most higher, then send.")}`);
}

// One call to the cv-tailor function; throws an Error with a code (AI_ERRORS) on failure.
async function callCvTailor(body) {
  const { data, error } = await sb.functions.invoke("cv-tailor", { body });
  if (error) {
    let msg = error.message, code;
    try { const j = await error.context.json(); msg = j.error || msg; code = j.code; } catch { /* keep message */ }
    if (error.context?.status === 404) code = "not_configured"; // function not deployed yet
    if (error.name === "FunctionsFetchError") code = "unreachable"; // no connection, or not deployed (no CORS answer)
    throw Object.assign(new Error(msg), { code });
  }
  return data;
}

// "✨ Improve my CV with AI" under the CV score (cvpage.js), no job offer needed (2026-11-18): the active CV is corrected
// and improved for the selected path by the cv-tailor function (mode "improve"), then opens in the CV maker with what was
// changed and the notes. Same rules as the Tailor dialog: signed-in users, a notice before every send, 5 a day in all.
// found / missing: the path keywords found in / missing from the CV (cvpage.js pathReport).
export function improveBox({ found = [], missing = [] } = {}) {
  const role = path()?.name || "";
  const box = h("div", { class: "grid gap-2 mt-4 rounded-xl p-4", style: "background:var(--soft)", "data-improve": "" },
    h("p", { class: "font-semibold" }, t("✨ Improve my CV with AI")),
    h("p", { class: "text-sm mute" }, t("Claude corrects your CV and rewrites it for the {path} path: achievements first, clear wording, the right keywords, nothing invented. It opens in the CV maker with the list of changes.", { path: role })));
  if (!state.user) {
    box.append(h("p", { class: "text-xs mute" }, t("Free with an account: up to 5 AI rewrites a day.")),
      h("button", { type: "button", class: "btn justify-self-start", onClick: () => { countFeature("tailor_signin"); $("#authOpen").click(); } }, t("Sign in to use it")));
    return box;
  }
  const out = h("div", { class: "grid gap-2", "aria-live": "polite" });
  const go = h("button", { type: "button", class: "btn justify-self-start", onClick: () => {
    out.replaceChildren(h("div", { class: "rounded-lg p-3 text-sm grid gap-2", style: "background:var(--bg);border:1px solid var(--accent)" },
      h("p", {}, t("Your CV will be sent to Claude, Anthropic's AI, to improve it. HelloKhedma does not store it. Up to 5 AI rewrites a day.")),
      cutNotice(cvForAi().cut) || "",
      h("p", { class: "mute text-xs" }, t("The CV is opened in the CV maker, in place of the form's current content. Your saved CV versions are kept.")),
      h("div", { class: "flex flex-wrap gap-2" },
        h("button", { type: "button", class: "btn", onClick: run }, t("Send and improve my CV")),
        h("button", { type: "button", class: "btn-ghost", onClick: () => out.replaceChildren() }, t("Cancel")))));
  } }, t("✨ Improve my CV"));
  async function run() {
    go.disabled = true;
    out.replaceChildren(h("p", { class: "mute text-sm" }, t("Improving your CV… this can take up to two minutes.")));
    try {
      const send = cvForAi().text;
      const data = await callCvTailor({ cv: send, cvLang: cvLanguage(send), matched: found, missing, role, lang, mode: "improve" });
      if (!data?.cv) throw Object.assign(new Error(t("Update the cv-tailor function to use this.")), { code: "outdated" });
      const mk = await import("./cvmaker.js");
      if (!mk.loadAiCv(data.cv, t("the {path} path", { path: role }))) { out.replaceChildren(); return; }
      if (location.hash === "#/cv/maker") mk.renderCvMaker(); else location.hash = "#/cv/maker";
      toast(t("Your improved CV is in the CV maker, with what was changed. Check every line before using it."));
    } catch (e) {
      out.replaceChildren(h("p", { class: "text-sm", style: "color:var(--bad)" },
        AI_ERRORS[e.code] ? t(AI_ERRORS[e.code]) : t("AI rewriting failed: {msg}", { msg: e.message })));
    } finally { go.disabled = false; }
  }
  box.append(go, out);
  return box;
}

function aiSection({ offer, r }) {
  const box = h("div", { class: "grid gap-2 pt-3", style: "border-top:1px solid var(--line)" },
    h("p", { class: "text-sm font-medium" }, t("✨ Rewrite with AI in HelloKhedma")));
  if (!state.user) {
    box.append(h("p", { class: "mute text-xs" }, t("For signed-in users: up to 5 rewrites a day.")),
      h("button", { type: "button", class: "btn-ghost justify-self-start",
        onClick: () => { countFeature("tailor_signin"); $("#tailorDialog").close(); $("#authOpen").click(); } }, t("Sign in to use it")));
    return box;
  }
  const out = h("div", { class: "grid gap-2", "aria-live": "polite" });
  const makeCv = h("button", { type: "button", class: "btn", onClick: () => showNotice("cv") }, t("✨ Correct, tailor and create my CV"));
  const start = h("button", { type: "button", class: "btn-ghost", onClick: () => showNotice("rewrite") }, t("✍ Rewrite only (text)"));

  function showNotice(mode) {
    out.replaceChildren(h("div", { class: "rounded-lg p-3 text-sm grid gap-2", style: "background:var(--bg);border:1px solid var(--accent)" },
      h("p", {}, t("Your CV and this offer will be sent to Claude, Anthropic's AI, to write the suggestions. HelloKhedma does not store them. Up to 5 rewrites a day.")),
      cutNotice(cvForAi().cut),
      mode === "cv" ? h("p", { class: "mute text-xs" }, t("The CV is opened in the CV maker, in place of the form's current content. Your saved CV versions are kept.")) : null,
      h("div", { class: "flex flex-wrap gap-2" },
        h("button", { type: "button", class: "btn", onClick: () => run(mode) }, mode === "cv" ? t("Send and create the CV") : t("Send and rewrite")),
        h("button", { type: "button", class: "btn-ghost", onClick: () => out.replaceChildren() }, t("Cancel")))));
  }

  async function run(mode) {
    start.disabled = makeCv.disabled = true;
    out.replaceChildren(h("p", { class: "mute text-sm" }, mode === "cv"
      ? t("Correcting and tailoring your CV for this offer… this can take up to two minutes.") : t("Rewriting… this can take up to a minute.")));
    try {
      const send = cvForAi().text;
      const data = await callCvTailor({
        cv: send, cvLang: cvLanguage(send), offer: { title: offer.title, company: offer.company, text: String(offer.text || "").slice(0, 6000) },
        matched: r.matched, missing: r.missing, role: path()?.name || offer.title, lang, mode,
      });
      if (mode === "cv") {
        // An older cv-tailor (deployed before this feature) ignores mode and answers with text.
        if (!data?.cv) throw Object.assign(new Error(t("Update the cv-tailor function to use this.")), { code: "outdated" });
        const mk = await import("./cvmaker.js");
        if (!mk.loadAiCv(data.cv, [offer.title, offer.company].filter(Boolean).join(" · "))) { out.replaceChildren(); return; }
        $("#tailorDialog").close();
        if (location.hash === "#/cv/maker") mk.renderCvMaker(); else location.hash = "#/cv/maker";
        toast(t("Your corrected CV for this offer is in the CV maker, with what was changed. Check every line before using it."));
        return;
      }
      const result = h("div", { class: "rounded-lg p-3 text-sm whitespace-pre-wrap", style: "background:var(--bg);border:1px solid var(--line)" }, data.text);
      // replaceChildren() would print a null argument as the text "null": drop the optional parts first.
      out.replaceChildren(...[
        h("p", { class: "text-xs", style: "color:var(--warn)" }, t("Check every line before using it: the AI can make mistakes, and only you know what is true.")),
        data.truncated ? h("p", { class: "mute text-xs" }, t("The answer was cut short: try again with a shorter offer.")) : null,
        result,
        h("button", { type: "button", class: "btn-ghost justify-self-start", onClick: () => copy(data.text, null, t("Rewrite copied.")) }, t("📋 Copy the rewrite")),
      ].filter(Boolean));
    } catch (e) {
      out.replaceChildren(h("p", { class: "text-sm", style: "color:var(--bad)" },
        AI_ERRORS[e.code] ? t(AI_ERRORS[e.code]) : t("AI rewriting failed: {msg}", { msg: e.message })));
    } finally { start.disabled = makeCv.disabled = false; }
  }

  box.append(h("p", { class: "mute text-xs" }, t("One click: Claude corrects your CV (spelling, grammar, dates, wording), tailors it to this offer and opens the finished CV in the CV maker, with the list of changes and the gaps. Same honesty rules: nothing invented.")),
    h("div", { class: "flex flex-wrap gap-2" }, makeCv, start), out);
  return box;
}

// offer: { title, company, text }
export function openTailor(offer) {
  countFeature("tailor_open");
  const dlg = $("#tailorDialog"), body = $("#tailorBody");
  const close = h("button", { type: "button", class: "btn-ghost", onClick: () => dlg.close() }, t("Close"));
  const heading = h("h2", { class: "!mb-0" }, t("Tailor my CV"),
    h("span", { class: "block text-sm font-normal mute mt-1" }, [offer.title, offer.company].filter(Boolean).join(" · ")));

  if (!state.cv.text.trim()) {
    body.replaceChildren(heading, h("p", { class: "text-sm" }, t("Add your CV first on the "),
      h("a", { href: "#/cv", class: "underline", style: "color:var(--accent-ink)", onClick: () => dlg.close() }, t("CV check")), t(" page.")), close);
    dlg.showModal();
    return;
  }

  const required = extractSkills(`${offer.title} ${offer.text}`).map((s) => s.name);
  const r = matchSkills(required, state.cv.names);
  const forward = linesToPutForward(state.cv.text, r.matched);
  const prompt = PROMPTS[lang === "fr" ? "fr" : "en"]({
    role: path()?.name || offer.title, matched: r.matched.map(skillLabel).join(", "), missing: r.missing.map(skillLabel).join(", "),
    title: offer.title, company: offer.company, offer: String(offer.text || "").slice(0, 6000), cv: cvForAi().text,
  });
  const area = h("textarea", { class: "input w-full text-xs font-mono", rows: "7", readonly: true, "aria-label": t("Prompt for your AI assistant") }, prompt);
  const ext = (href, label) => h("a", { href, target: "_blank", rel: "noopener noreferrer", class: "btn-ghost" }, label);

  body.replaceChildren(
    heading,
    r.total ? h("p", { class: "font-bold", style: `color:${fitColor(r.score)}` }, t("{score}% match", { score: r.score }),
      h("span", { class: "mute text-sm font-normal" }, t(" · {matched} of {total} skills from the offer are in your CV", { matched: r.matched.length, total: r.total }),
        state.cv.name ? ` · ${state.cv.name}` : ""))
      : h("p", { class: "mute text-sm" }, t("No known skills found in this job description.")),
    h("div", {},
      h("p", { class: "text-sm font-medium mb-1" }, t("Put forward: lines of your CV that match the offer")),
      forward.length ? h("ul", { class: "grid gap-1.5 text-sm" }, forward.map((x) => h("li", { class: "rounded-lg p-2", style: "background:var(--bg);border:1px solid var(--line)" },
        h("span", {}, x.line.length > 160 ? `${x.line.slice(0, 160)}…` : x.line),
        h("span", { class: "flex flex-wrap gap-1 mt-1" }, x.skills.map((s) => skillChip(s, true))))))
        : h("p", { class: "mute text-sm" }, t("No line of your CV names a skill of this offer yet: say it explicitly where it is true."))),
    h("div", {},
      h("p", { class: "text-sm font-medium mb-1" }, t("Gaps: don't add them unless they are true · 📘 = HelloKhedma course")),
      r.missing.length ? h("div", { class: "flex flex-wrap gap-1.5" }, r.missing.map((s) => skillChip(s, false)))
        : h("p", { class: "mute text-sm" }, t("Nothing missing.")),
      gapTrainings(r.missing, { onOpen: () => dlg.close() })),
    h("div", { class: "grid gap-2" },
      h("p", { class: "text-sm font-medium" }, t("Rewrite it with your AI assistant")),
      h("p", { class: "mute text-xs" }, t("This prompt contains your CV and the offer, with strict honesty rules. It only leaves this device if you paste it somewhere. Check every line the AI writes before using it.")),
      // Folded by default (it is long): Copy works without opening it.
      cutNotice(cvForAi().cut),
      h("details", { class: "text-sm" }, h("summary", { class: "cursor-pointer", style: "color:var(--accent-ink)" }, t("Show the prompt")), h("div", { class: "mt-2" }, area)),
      h("div", { class: "flex flex-wrap gap-2" },
        h("button", { type: "button", class: "btn", onClick: () => copy(prompt, area) }, t("📋 Copy the prompt")),
        ext("https://claude.ai/new", t("Open Claude ↗")), ext("https://chatgpt.com/", t("Open ChatGPT ↗")))),
    aiSection({ offer, r }),
    h("div", { class: "flex justify-end" }, close),
  );
  dlg.showModal();
  body.scrollTop = 0;
}
