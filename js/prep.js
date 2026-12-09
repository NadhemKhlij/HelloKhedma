// Interview preparation for one job (#/prep/<card id>, owner 2026-12-09: "make the interview preparation done
// automatically when you pass the job offer to interview phase"). Opened by itself when a tracker card moves to the
// Interview stage (applications.js), and from the card's "📋 Prep n/5" button or Home's "Prepare →" link.
// Five steps, each ticked off by what the learner does (js/prepsteps.js prepSteps(), pure, tested; the tracker card's
// "📋 Prep n/5" uses its prepCount() without loading this page):
//   1. The interview: its date (saved on the card, store.update) and a calendar file (tracker.js icsFor).
//   2. The job: the offer's text (the tracked offer, offerpick.js trackedOffer, or pasted here and kept in "hk.prep"),
//      the skills it asks for against the CV for this path (ats.js extractSkills / matchSkills) and the trainings for the
//      missing ones (gaps.js gapTrainings). Done when the offer text is there.
//   3. The questions for this job: AI questions (below) first, then the path's role questions, the technical questions
//      of the courses whose skills the offer asks for, and three behavioural ones. Signed in: each opens in the Interview
//      coach (coach.js focusQuestion; AI questions become own questions there, ids "own-…", with job = card id); done
//      when at least three have an answer there. Guests (no coach): model answers and tips here, done when they tick
//      "I've prepared my answers".
//   4. Rehearse: a mock interview on this job (offerpick.js practiseFor, with this card's id and offer text); done when
//      the mock history ("hk.mock") has an interview with card = this id.
//   5. Questions to ask them (the AI's for this offer, then content/interview/common.json "ask") and the thank-you
//      email (letters.js); done when ticked.
// AI step (signed-in users, notice before the first send, "hk.prepOk"): "🤖 Questions this recruiter is likely to ask":
// explain-mistake mode "prep" (Claude) with the path name, job title, company and offer text (a public job ad; never the
// CV) → { questions: [{ q, kind, why }], ask: [text], topics: [{ topic, why }] }, kept in "hk.prep". PREP_DAILY_LIMIT
// (default 10), usage kind "interview_prep". Nothing is stored on the server.
// Storage (read and written through js/prepsteps.js): "hk.prep" = { [card id]: { offer?, ai?, answered?, asked?, at } } in this browser, synced to the account by
// js/learnsync.js (one record per card, the later "at" wins).
import { $, h, ls, toast, download } from "./lib.js";
import { t, tn, lang, fetchContent, skillLabel, LOCALE } from "./i18n.js";
import { sb } from "./supabase.js";
import { state } from "./state.js";
import { extractSkills, matchSkills } from "./ats.js";
import { loadCvs, activeCv, cvForPath } from "./cvs.js";
import { courseInterviewQuestions, pathBehavioral, indexEntry, loadCourseIndex } from "./catalog.js";
import { gapTrainings } from "./gaps.js";
import { trackedOffer, practiseFor } from "./offerpick.js";
import { icsFor } from "./tracker.js";
import { countFeature } from "./usage.js";
import { COACH_KEY, MOCK_KEY, MIN_OFFER, read, prepOf, savePrep, offerText, answered, prepSteps, countDone } from "./prepsteps.js";

const NOTICE_KEY = "hk.prepOk", L = lang === "fr" ? "fr" : "en", OFFER_MAX = 6000;
const ERRORS = {
  signed_out: "Sign in to use the AI.",
  limit: "Daily limit reached. Try again tomorrow.",
  not_configured: "The AI is not set up yet.",
  unreachable: "The AI service can't be reached (no connection, or not set up yet).",
  refusal: "The AI declined this request.",
  too_long: "This offer is too long for the AI.",
  busy: "The AI service is busy. Try again in a minute.",
};

/* ---------- the questions for this job ---------- */
// AI questions first, then the path's role questions, the technical questions of the courses the offer's skills point
// to (first questions of each, at most 4), and three behavioural ones. Pure apart from the course index (indexEntry).
export function jobQuestions({ ai = null, role = [], tech = [], behavioral = [], offerSkills = [] }) {
  const want = new Set(offerSkills);
  const courseHits = (cid) => (indexEntry(cid)?.skills || []).filter((s) => want.has(s)).length;
  const byCourse = new Map();
  for (const q of tech) { const cid = q.course?.id; if (cid && courseHits(cid)) { if (!byCourse.has(cid)) byCourse.set(cid, []); byCourse.get(cid).push(q); } }
  const techPicked = [...byCourse.entries()].sort((a, b) => courseHits(b[0]) - courseHits(a[0]))
    .flatMap(([, qs]) => qs.slice(0, 2)).slice(0, 4);
  return [
    ...(ai?.questions || []).map((x, i) => ({ id: x.coachId || "", aiIndex: i, q: x.q, kind: x.kind || "role", why: x.why || "", ai: true })),
    ...role.slice(0, 3).map((x) => ({ id: x.id, q: x.q, kind: "role", why: x.why || "", model: x.model || "" })),
    ...techPicked.map((x) => ({ id: x.id, q: x.q, kind: "technical", why: "", model: x.model || "", course: x.course })),
    ...behavioral.slice(0, 3).map((x) => ({ id: x.id, q: x.q, kind: "behavioral", why: x.why || "", tips: x.tips || [], model: x.model || "" })),
  ];
}

const content = new Map(); // path id -> { common, own, tech }
async function contentOf(pathId) {
  if (content.has(pathId)) return content.get(pathId);
  await loadCourseIndex();
  const get = (f) => fetchContent("content/interview/", f);
  const [common, own, tech] = await Promise.all([get("common.json"), get(`${pathId}.json`).catch(() => ({ role: [] })),
    courseInterviewQuestions(pathId).catch(() => [])]);
  const v = { common, own, tech };
  content.set(pathId, v);
  return v;
}

/* ---------- AI ---------- */
async function ai(body) {
  if (!sb) throw Object.assign(new Error("offline"), { code: "unreachable" });
  const { data, error } = await sb.functions.invoke("explain-mistake", { body: { mode: "prep", lang: L, ...body } });
  if (error) {
    let msg = error.message, code;
    try { const j = await error.context.json(); msg = j.error || msg; code = j.code; } catch { /* keep the message */ }
    if (error.context?.status === 404) code = "not_configured";
    if (error.name === "FunctionsFetchError") code = "unreachable";
    throw Object.assign(new Error(msg), { code });
  }
  return data;
}
const aiError = (e) => (ERRORS[e.code] ? t(ERRORS[e.code]) : t("The AI request failed: {msg}", { msg: e.message }));

/* ---------- page ---------- */
const fmtDateTime = (d) => new Date(d).toLocaleString(LOCALE, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const localInput = (iso) => { if (!iso) return ""; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const KIND = () => ({ role: t("About the role"), technical: t("Technical"), behavioral: t("Behavioural") });

export async function renderPrep(id) {
  countFeature("prep");
  const root = $("#prepBody");
  const card = state.cards.find((c) => c.id === id);
  if (!card && !state.cardsLoaded) { root.replaceChildren(h("p", { class: "mute" }, t("Loading…"))); return; } // drawn again once the cards are loaded (router.js refreshInterview)
  if (!card) {
    root.replaceChildren(h("div", { class: "panel grid gap-2" },
      h("p", {}, t("This application is not in your tracker (it may be in your account: sign in, or it was deleted).")),
      h("a", { href: "#/applications", class: "btn justify-self-start" }, t("My applications"))));
    return;
  }
  root.replaceChildren(h("p", { class: "mute" }, t("Loading…")));
  const pathId = card.path_id || state.pathId;
  let c;
  try { c = await contentOf(pathId); } catch { c = { common: {}, own: { role: [] }, tech: [] }; }
  draw(root, card, pathId, c);
}

function draw(root, card, pathId, c) {
  const rec = prepOf(card.id), offer = offerText(card, rec), signedIn = !!state.user;
  const pathName = state.paths.find((p) => p.id === pathId)?.name || "";
  const offerSkills = extractSkills(`${card.title}\n${offer}`).map((s) => s.name);
  const qs = jobQuestions({ ai: rec.ai, role: c.own.role || [], tech: c.tech, behavioral: pathBehavioral(c.common, c.own, pathId), offerSkills });
  const qids = qs.map((q) => q.id).filter(Boolean);
  if (JSON.stringify(qids) !== JSON.stringify(rec.qids || [])) savePrep(card.id, { qids }); // for prepCount on the card
  const coach = read(COACH_KEY, {});
  const steps = prepSteps(card, { rec, offer, coach, mocks: read(MOCK_KEY, []), questionIds: qids, signedIn });
  const n = countDone(steps);
  const redraw = () => draw(root, card, pathId, c);

  const step = (key, num, title, ...body) => h("li", { class: "panel grid gap-3 prep-step", "data-step": key, "data-done": steps[key] ? "1" : null },
    h("h2", { class: "!mb-0 flex items-center gap-2 text-lg" },
      h("span", { class: `prep-mark${steps[key] ? " is-done" : ""}`, "aria-hidden": "true" }, steps[key] ? "✓" : String(num)),
      h("span", {}, title), steps[key] ? h("span", { class: "sr-only" }, t("(done)")) : null),
    ...body);

  // 1. Date
  const dateIn = h("input", { type: "datetime-local", id: "prepDate", class: "input", value: localInput(card.interview_at) });
  const saveDate = async () => {
    if (!dateIn.value) { dateIn.focus(); return; }
    try {
      await state.store.update(card.id, { interview_at: new Date(dateIn.value).toISOString() });
      const { refreshTracker } = await import("./applications.js");
      await refreshTracker();
      const fresh = state.cards.find((x) => x.id === card.id);
      if (fresh) Object.assign(card, fresh);
      toast(t("Interview date saved."));
      redraw();
    } catch (e) { toast(t("Could not save: {msg}", { msg: e.message })); }
  };
  const s1 = step("date", 1, t("The interview"),
    card.interview_at ? h("p", {}, "📅 ", fmtDateTime(card.interview_at)) : h("p", { class: "mute text-sm" }, t("When is it? Add the date to get a reminder on Home and a calendar file.")),
    h("div", { class: "flex flex-wrap items-end gap-2" },
      h("label", { for: "prepDate", class: "grid gap-1 text-sm" }, t("Date and time"), dateIn),
      h("button", { type: "button", class: "btn-ghost", onClick: saveDate }, card.interview_at ? t("Change") : t("Save")),
      card.interview_at ? h("button", { type: "button", class: "btn-ghost", onClick: () => download(`interview-${(card.company || card.title).replace(/\W+/g, "-")}.ics`, icsFor(card), "text/calendar") }, t("📅 Add to my calendar")) : null));

  // 2. The job
  const cv = cvForPath(pathId) || activeCv(loadCvs());
  const cvSkills = new Set(extractSkills(cv?.text || "").map((s) => s.name));
  const m = matchSkills(offerSkills, cvSkills);
  const offerBox = h("textarea", { id: "prepOffer", class: "input w-full text-sm", rows: 5, maxlength: OFFER_MAX,
    placeholder: t("Paste the job offer here (from the company's site or the job board).") }, rec.offer || "");
  const jobBody = [];
  if (trackedOffer(card)) jobBody.push(h("details", {}, h("summary", { class: "text-sm" }, t("Read the offer again")), h("p", { class: "text-sm whitespace-pre-line mt-2" }, offer)));
  else {
    jobBody.push(h("label", { for: "prepOffer", class: "text-sm font-medium" }, t("The job offer")), offerBox,
      h("button", { type: "button", class: "btn-ghost justify-self-start", onClick: () => { savePrep(card.id, { offer: offerBox.value.trim().slice(0, OFFER_MAX) }); redraw(); } }, t("Save the offer")));
  }
  if (offerSkills.length) {
    jobBody.push(h("div", { class: "grid gap-1" },
      h("p", { class: "text-sm font-medium" }, t("Skills this job asks for")),
      h("div", { class: "flex flex-wrap gap-1.5", id: "prepSkills" }, ...offerSkills.map((s) => h("span", { class: "chip", title: cvSkills.has(s) ? t("In your CV") : t("Not in your CV") },
        cvSkills.has(s) ? "✓ " : "", skillLabel(s)))),
      cv?.text ? h("p", { class: "mute text-xs" }, t("Your CV ({cv}) covers {m} of {n}.", { cv: cv.name || t("CV"), m: m.matched.length, n: m.total }))
        : h("p", { class: "mute text-xs" }, t("Add your CV on the CV page to see which ones it covers."), " ", h("a", { href: "#/cv", class: "underline" }, t("CV page")))));
    if (cv?.text && m.missing.length) { const g = gapTrainings(m.missing); if (g) jobBody.push(h("div", { class: "grid gap-1" }, h("p", { class: "text-sm font-medium" }, t("Revise before the interview")), g)); }
  }
  if (rec.ai?.topics?.length) {
    jobBody.push(h("div", { class: "grid gap-1" }, h("p", { class: "text-sm font-medium" }, t("Topics to revise (AI)")),
      h("ul", { class: "list-disc pl-5 text-sm grid gap-1" }, ...rec.ai.topics.map((x) => h("li", {}, h("b", {}, x.topic), x.why ? ` · ${x.why}` : "")))));
  }
  const s2 = step("job", 2, t("The job"), ...jobBody);

  // 3. Questions
  const aiBox = h("div", { class: "grid gap-2 rounded-lg p-3", style: "background:var(--soft)", id: "prepAi" });
  const aiStatus = h("p", { class: "text-sm", role: "status" });
  const aiMsg = h("div", { class: "grid gap-2" });
  const runAi = async (btn) => {
    if (ls.get(NOTICE_KEY) !== "1") {
      aiMsg.replaceChildren(h("div", { class: "rounded-lg p-3 text-sm grid gap-2", style: "background:var(--bg);border:1px solid var(--accent)" },
        h("p", {}, t("The job title, the company and the offer's text will be sent to Claude, Anthropic's AI, for this request only. Your CV is not sent, and HelloKhedma does not store anything on the server.")),
        h("div", { class: "flex flex-wrap gap-2" },
          h("button", { type: "button", class: "btn", onClick: () => { ls.set(NOTICE_KEY, "1"); aiMsg.replaceChildren(); runAi(btn); } }, t("I understand, continue")),
          h("button", { type: "button", class: "btn-ghost", onClick: () => aiMsg.replaceChildren() }, t("Cancel")))));
      return;
    }
    btn.disabled = true; aiStatus.style.color = ""; aiStatus.textContent = t("The AI is reading the offer…");
    try {
      const r = await ai({ role: pathName, title: card.title, company: card.company || "", offer: offer.slice(0, OFFER_MAX) });
      savePrep(card.id, { ai: { questions: r.questions || [], ask: r.ask || [], topics: r.topics || [], at: Date.now() } });
      redraw();
      $("#prepQuestions")?.scrollIntoView({ block: "start", behavior: "smooth" });
    } catch (e) { btn.disabled = false; aiStatus.style.color = "var(--bad)"; aiStatus.textContent = aiError(e); }
  };
  if (!signedIn) aiBox.append(h("p", { class: "text-sm" }, t("🤖 Signed in, the AI reads this offer and lists the questions this recruiter is likely to ask, the questions to ask them and the topics to revise.")),
    h("button", { type: "button", class: "btn-ghost justify-self-start", onClick: () => $("#authOpen")?.click() }, t("Sign in")));
  else if (offer.length < MIN_OFFER) aiBox.append(h("p", { class: "text-sm mute" }, t("🤖 Add the offer's text in step 2: the AI then lists the questions this recruiter is likely to ask.")));
  else {
    const b = h("button", { type: "button", class: "btn justify-self-start", id: "prepAiBtn", onClick: (e) => runAi(e.currentTarget) },
      rec.ai ? t("🤖 Ask the AI again") : t("🤖 Questions this recruiter is likely to ask"));
    aiBox.append(h("p", { class: "text-sm" }, rec.ai ? t("AI questions for this offer are at the top of the list.") : t("The AI reads this offer and lists the questions this recruiter is likely to ask, the questions to ask them and the topics to revise.")), b, aiMsg, aiStatus);
  }

  const toCoach = async (q) => {
    let id = q.id;
    if (!id) { // an AI question: becomes an own question in the coach, linked to this job
      id = `own-${Date.now()}-${q.aiIndex}`;
      const all = read(COACH_KEY, {});
      all[id] = { q: q.q, kind: "own", path: pathId, job: card.id, mode: q.kind === "technical" ? "free" : "star", star: {}, text: "", ready: false, at: Date.now() };
      ls.set(COACH_KEY, JSON.stringify(all));
      const ai2 = { ...rec.ai, questions: rec.ai.questions.map((x, i) => (i === q.aiIndex ? { ...x, coachId: id } : x)) };
      savePrep(card.id, { ai: ai2, qids: [...new Set([...(prepOf(card.id).qids || []), id])] });
    }
    const m2 = await import("./coach.js");
    m2.focusQuestion(id, q.id ? q.kind : "own");
    location.hash = "#/coach";
  };
  const qItem = (q) => {
    const r = q.id ? coach[q.id] : null, mark = r?.ready ? "✅" : answered(r) ? "✏️" : "";
    return h("li", { class: "grid gap-1 py-2", style: "border-top:1px solid var(--line)" },
      h("div", { class: "flex flex-wrap items-center gap-2" },
        h("span", { class: "chip !py-0 !px-2 text-xs" }, q.ai ? `🤖 ${KIND()[q.kind] || q.kind}` : KIND()[q.kind]),
        mark ? h("span", { title: r?.ready ? t("Ready") : t("Answer started") }, mark) : null),
      h("p", { class: "font-medium" }, q.q),
      q.why ? h("p", { class: "mute text-sm" }, q.why) : null,
      signedIn ? h("button", { type: "button", class: "btn-ghost justify-self-start !py-1 text-sm", onClick: () => toCoach(q) },
        answered(r) ? t("Continue in the coach →") : t("Prepare my answer in the coach →"))
        : (q.model || q.tips?.length) ? h("details", { class: "text-sm" }, h("summary", {}, t("Tips and a model answer")),
          q.tips?.length ? h("ul", { class: "list-disc pl-5 mt-1" }, ...q.tips.map((x) => h("li", {}, x))) : null,
          q.model ? h("p", { class: "mt-1 whitespace-pre-line" }, q.model) : null) : null);
  };
  const s3 = step("questions", 3, t("The questions for this job"), aiBox,
    h("ul", { id: "prepQuestions", class: "grid" }, ...qs.map(qItem)),
    signedIn ? h("p", { class: "mute text-sm" }, tn(steps.answeredCount, "{n} answer prepared in the coach. Prepare at least 3.", "{n} answers prepared in the coach. Prepare at least 3."))
      : h("label", { class: "flex items-center gap-2 text-sm" },
        h("input", { type: "checkbox", id: "prepAnswered", checked: !!rec.answered, onChange: (e) => { savePrep(card.id, { answered: e.target.checked }); redraw(); } }),
        t("I've prepared my answers to these questions")));

  // 4. Rehearse
  const lastMock = read(MOCK_KEY, []).find((x) => x.card === card.id && (x.items || []).length);
  const s4 = step("rehearse", 4, t("Rehearse"),
    h("p", { class: "text-sm" }, lastMock ? t("Last rehearsal: {date}. The report is in the mock interview's history.", { date: new Date(lastMock.at).toLocaleDateString(LOCALE, { day: "numeric", month: "long" }) })
      : t("A mock interview on this job: the interviewer asks your path's questions, adapted to this offer when you are signed in.")),
    h("button", { type: "button", class: lastMock ? "btn-ghost justify-self-start" : "btn justify-self-start", id: "prepMock", onClick: () => practiseFor(card, offer) },
      lastMock ? t("🎙️ Rehearse again") : t("🎙️ Start a mock interview for this job")));

  // 5. Questions to ask them, thank-you email
  const ask = [...(rec.ai?.ask || []), ...(c.common.ask || [])].slice(0, 8);
  const s5 = step("ask", 5, t("Questions to ask them"),
    h("p", { class: "mute text-sm" }, t("At the end, the recruiter asks if you have questions. Pick two or three:")),
    h("ul", { class: "list-disc pl-5 text-sm grid gap-1" }, ...ask.map((x) => h("li", {}, x))),
    h("label", { class: "flex items-center gap-2 text-sm" },
      h("input", { type: "checkbox", id: "prepAsked", checked: !!rec.asked, onChange: (e) => { savePrep(card.id, { asked: e.target.checked }); redraw(); } }),
      t("I've chosen my questions")),
    h("p", { class: "mute text-sm" }, t("After the interview, send a thank-you email within a day."), " ",
      h("button", { type: "button", class: "underline", onClick: () => import("./letters.js").then((x) => x.openCardLetter(card, "thanks")) }, t("Write it"))));

  root.replaceChildren(
    h("div", { class: "panel grid gap-2" },
      h("p", { class: "text-lg font-semibold" }, [card.title, card.company].filter(Boolean).join(" · ")),
      h("div", { class: "prep-bar", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 5, "aria-valuenow": n, "aria-label": t("Preparation") },
        h("span", { style: `width:${n * 20}%` })),
      h("p", { class: "mute text-sm", id: "prepProgress" }, n === 5 ? t("All five steps done: you are ready. Good luck!") : t("{n} of 5 steps done.", { n }))),
    h("ol", { class: "grid gap-4" }, s1, s2, s3, s4, s5));
}
