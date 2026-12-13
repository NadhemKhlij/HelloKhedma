// Interview preparation for one job (#/prep/<card id>, owner 2026-12-09: "make the interview preparation done
// automatically when you pass the job offer to interview phase"). Opened by itself when a tracker card moves to the
// Interview stage (applications.js), and from the card's "📋 Prep n/8" button or Home's "Prepare →" link.
// Eight steps, each ticked off by what the learner does (js/prepsteps.js prepSteps(), pure, tested; the tracker card's
// "📋 Prep n/8" and Home use its prepCount() without loading this page). Owner 2026-12-11: "more extensive and helpful".
//   1. The interview: date (saved on the card, store.update; calendar file, tracker.js icsFor), format (video, on site,
//      phone), link or address, interviewers. Done with the date.
//   2. The job: the offer's text (the tracked offer, offerpick.js trackedOffer, or pasted here), its skills against the CV
//      for this path (ats.js), how to answer about the missing ones (gaps.js gapTrainings), and the AI box (below).
//      Done when the offer text is there.
//   3. The company and the role: the AI brief (the role, what they need first, what they value, what to clarify), a
//      research checklist with a web search for each (Google, opened by the learner), notes. Done with 3 ticks.
//   4. Pitch and stories: "Tell me about yourself" for this job (40+ words), and the requirements to prove
//      (prepsteps.js requirementsOf: the AI's, else the offer's skills) each matched to a story of the Interview coach
//      (signed in; "Write this story in the coach" adds an own STAR question) or a short example written here. Done with
//      the pitch and 3 stories.
//   5. The questions for this job: AI questions first, then the path's role questions, the technical questions of the
//      courses whose skills the offer asks for, three behavioural ones. Signed in: answered in the coach (focusQuestion;
//      AI questions become own questions there, job = card id), done at 3 answers; guests tick "I've prepared my answers".
//   6. Rehearse: a mock interview on this job (offerpick.js practiseFor); done when "hk.mock" has one with card = this id.
//   7. Questions to ask them: pick 2 or 3 (the AI's for this offer, then content/interview/common.json "ask"); thank-you
//      email (letters.js).
//   8. The day before: a checklist for the format (prepsteps.js dayChecklist); the morning e-mail reminder lists what is
//      left (follow-up-reminders, left.mjs).
// "▶ Watch my interview briefing" opens the narrated briefing (js/briefing.js, #/briefing/<card id>).
// The one-page cheat sheet (sheetOf): interview details, pitch, what they need, stories, topics, chosen questions, notes;
// on the page, as a .txt file, or printed / saved as PDF by the browser (css/input.css html[data-print="sheet"]).
// AI (signed-in users, notice before the first send, "hk.prepOk"): "🤖 Prepare this interview with the AI": explain-mistake
// mode "prep" (Claude) with the path name, job title, company and offer text (a public job ad; never the CV) → { questions,
// ask, topics, brief, requirements }, kept in "hk.prep". PREP_DAILY_LIMIT (default 10), usage kind "interview_prep".
// Storage (read and written through js/prepsteps.js, fields in its header): "hk.prep" = { [card id]: record } in this
// browser, synced to the account by js/learnsync.js (one record per card, the later "at" wins).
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
import { COACH_KEY, MOCK_KEY, MIN_OFFER, STEP_KEYS, read, prepOf, savePrep, offerText, answered, prepSteps, countDone, requirementsOf, storyOf, dayChecklist, words, countdown } from "./prepsteps.js";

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
export async function contentOf(pathId) {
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
export async function ai(body, mode = "prep") {
  if (!sb) throw Object.assign(new Error("offline"), { code: "unreachable" });
  const { data, error } = await sb.functions.invoke("explain-mistake", { body: { mode, lang: L, ...body } });
  if (error) {
    let msg = error.message, code;
    try { const j = await error.context.json(); msg = j.error || msg; code = j.code; } catch { /* keep the message */ }
    if (error.context?.status === 404) code = "not_configured";
    if (error.name === "FunctionsFetchError") code = "unreachable";
    throw Object.assign(new Error(msg), { code });
  }
  return data;
}
export const aiError = (e) => (ERRORS[e.code] ? t(ERRORS[e.code]) : t("The AI request failed: {msg}", { msg: e.message }));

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

const BASIC = () => ({ teamwork: t("Working well in a team"), problem: t("Solving a difficult problem"), learning: t("Learning something new quickly") });
const reqLabel = (r) => r.text || (r.skill ? t("Experience with {skill}", { skill: skillLabel(r.skill) }) : BASIC()[r.basic] || "");
const DAY_ITEMS = () => ({
  link: t("The video link opened and tested (app installed, account ready)"),
  devices: t("Camera, microphone and sound tested; laptop charged"),
  room: t("A quiet room, light in front of you, a plain background"),
  route: t("Route and travel time checked: arrive 10 minutes early"),
  bag: t("ID, printed CV and the offer in your bag"),
  contact: t("Address, floor and the name of the person to ask for"),
  signal: t("Phone charged, a quiet place with good signal"),
  number: t("The number they will call from and the time zone checked"),
  outfit: t("Outfit ready"),
  sheet: t("Cheat sheet read once more"),
});
const FORMATS = () => [["video", t("Video call")], ["onsite", t("On site")], ["phone", t("Phone")]];
const RESEARCH = () => [
  ["site", t("Their website: products, clients, recent projects"), (co) => `${co}`],
  ["news", t("Recent news (the last six months)"), (co) => `${co} news`],
  ["people", t("The people you will meet, on LinkedIn"), (co, who) => `${who || ""} ${co} site:linkedin.com`],
  ["reviews", t("Employee reviews (Glassdoor, Indeed)"), (co) => `${co} ${L === "fr" ? "avis salariés" : "employee reviews"}`],
  ["team", t("What this team builds (talks, blog, open jobs)"), (co, who, title) => `${co} ${title}`],
];
const google = (q) => `https://www.google.com/search?q=${encodeURIComponent(q.trim())}`;

// The one-page cheat sheet: sections of short lines, for the page, the text file and the printout (pure but for t()).
export function sheetOf({ card, rec, reqs, coach, ask, topics }) {
  const sec = (title, lines) => ({ title, lines: lines.filter(Boolean) });
  const fmt = FORMATS().find(([k]) => k === rec.format)?.[1];
  const storyLine = (r) => {
    const s = storyOf(rec, r.key, coach);
    if (!s) return null;
    const c = s.id ? coach[s.id] : null;
    const gist = s.note || (c?.star ? [c.star.situation, c.star.result].filter(Boolean).join(" → ") : c?.text || "");
    return t("{req}: {story}", { req: reqLabel(r), story: String(gist).replace(/\s+/g, " ").slice(0, 160) });
  };
  const picked = (rec.picked || []).map((i) => ask[i]).filter(Boolean);
  return [
    sec(t("The interview"), [card.interview_at ? fmtDateTime(card.interview_at) : "", fmt, rec.where, rec.who ? t("With: {who}", { who: rec.who }) : ""]),
    sec(t("My pitch"), [rec.pitch]),
    sec(t("What they need"), [...(rec.ai?.brief?.priorities || [])]),
    sec(t("My stories"), reqs.map(storyLine)),
    sec(t("To revise"), (topics || []).map((x) => x.topic)),
    sec(t("Questions to ask them"), picked.length ? picked : ask.slice(0, 3)),
    sec(t("My notes"), [rec.notes]),
  ].filter((x) => x.lines.length);
}

function draw(root, card, pathId, c) {
  const rec = prepOf(card.id), offer = offerText(card, rec), signedIn = !!state.user;
  const pathName = state.paths.find((p) => p.id === pathId)?.name || "";
  const offerSkills = extractSkills(`${card.title}\n${offer}`).map((s) => s.name);
  const qs = jobQuestions({ ai: rec.ai, role: c.own.role || [], tech: c.tech, behavioral: pathBehavioral(c.common, c.own, pathId), offerSkills });
  const qids = qs.map((q) => q.id).filter(Boolean);
  const reqs = requirementsOf(rec, offerSkills), reqKeys = reqs.map((r) => r.key);
  if (JSON.stringify(qids) !== JSON.stringify(rec.qids || []) || JSON.stringify(reqKeys) !== JSON.stringify(rec.reqs || [])) savePrep(card.id, { qids, reqs: reqKeys }); // for prepCount on the card
  const coach = read(COACH_KEY, {});
  const steps = prepSteps(card, { rec: prepOf(card.id), offer, coach, mocks: read(MOCK_KEY, []), questionIds: qids, signedIn, requirements: reqKeys });
  const n = countDone(steps), total = STEP_KEYS.length;
  const redraw = () => draw(root, card, pathId, c);
  const save = (patch, again = true) => { savePrep(card.id, patch); if (again) redraw(); };
  const company = (card.company || "").trim();

  const step = (key, title, ...body) => {
    const num = STEP_KEYS.indexOf(key) + 1;
    return h("li", { class: "panel grid gap-3 prep-step", "data-step": key, "data-done": steps[key] ? "1" : null },
      h("h2", { class: "!mb-0 flex items-center gap-2 text-lg" },
        h("span", { class: `prep-mark${steps[key] ? " is-done" : ""}`, "aria-hidden": "true" }, steps[key] ? "✓" : String(num)),
        h("span", {}, title), steps[key] ? h("span", { class: "sr-only" }, t("(done)")) : null),
      ...body);
  };
  const tick = (id, checked, label, onChange) => h("label", { class: "flex items-start gap-2 text-sm" },
    h("input", { type: "checkbox", id, class: "mt-1", checked, onChange }), h("span", {}, label));
  const sub = (text) => h("p", { class: "text-sm font-medium" }, text);

  // 1. The interview: date, format, place or link, interviewers.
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
  const fmtSel = h("select", { id: "prepFormat", class: "input", onChange: (e) => save({ format: e.target.value }) },
    ...FORMATS().map(([k, label]) => h("option", { value: k, selected: (rec.format || "video") === k }, label)));
  const field = (id, label, key, placeholder) => h("label", { for: id, class: "grid gap-1 text-sm" }, label,
    h("input", { id, class: "input", value: rec[key] || "", placeholder, maxlength: 200, onChange: (e) => save({ [key]: e.target.value.trim() }, false) }));
  const s1 = step("date", t("The interview"),
    card.interview_at ? h("p", {}, "📅 ", fmtDateTime(card.interview_at))
      : h("p", { class: "mute text-sm" }, t("When is it? Add the date to get a reminder on Home and a calendar file.")),
    h("div", { class: "flex flex-wrap items-end gap-2" },
      h("label", { for: "prepDate", class: "grid gap-1 text-sm" }, t("Date and time"), dateIn),
      h("button", { type: "button", class: "btn-ghost", onClick: saveDate }, card.interview_at ? t("Change") : t("Save")),
      card.interview_at ? h("button", { type: "button", class: "btn-ghost", onClick: () => download(`interview-${(card.company || card.title).replace(/\W+/g, "-")}.ics`, icsFor(card), "text/calendar") }, t("📅 Add to my calendar")) : null),
    h("div", { class: "grid gap-2 sm:grid-cols-3" },
      h("label", { for: "prepFormat", class: "grid gap-1 text-sm" }, t("Format"), fmtSel),
      field("prepWhere", rec.format === "onsite" ? t("Address") : rec.format === "phone" ? t("Who calls whom") : t("Video link"), "where", ""),
      field("prepWho", t("Interviewers (names, roles)"), "who", t("e.g. Sara, data manager"))));

  // 2. The job, and the AI (it reads the offer for the next steps).
  const cv = cvForPath(pathId) || activeCv(loadCvs());
  const cvSkills = new Set(extractSkills(cv?.text || "").map((s) => s.name));
  const m = matchSkills(offerSkills, cvSkills);
  const offerBox = h("textarea", { id: "prepOffer", class: "input w-full text-sm", rows: 5, maxlength: OFFER_MAX,
    placeholder: t("Paste the job offer here (from the company's site or the job board).") }, rec.offer || "");
  const jobBody = [];
  if (trackedOffer(card)) jobBody.push(h("details", {}, h("summary", { class: "text-sm" }, t("Read the offer again")), h("p", { class: "text-sm whitespace-pre-line mt-2" }, offer)));
  else {
    jobBody.push(h("label", { for: "prepOffer", class: "text-sm font-medium" }, t("The job offer")), offerBox,
      h("button", { type: "button", class: "btn-ghost justify-self-start", onClick: () => save({ offer: offerBox.value.trim().slice(0, OFFER_MAX) }) }, t("Save the offer")));
  }
  if (offerSkills.length) {
    jobBody.push(h("div", { class: "grid gap-1" },
      sub(t("Skills this job asks for")),
      h("div", { class: "flex flex-wrap gap-1.5", id: "prepSkills" }, ...offerSkills.map((s) => h("span", { class: "chip", title: cvSkills.has(s) ? t("In your CV") : t("Not in your CV") },
        cvSkills.has(s) ? "✓ " : "", skillLabel(s)))),
      cv?.text ? h("p", { class: "mute text-xs" }, t("Your CV ({cv}) covers {m} of {n}.", { cv: cv.name || t("CV"), m: m.matched.length, n: m.total }))
        : h("p", { class: "mute text-xs" }, t("Add your CV on the CV page to see which ones it covers."), " ", h("a", { href: "#/cv", class: "underline" }, t("CV page")))));
    if (cv?.text && m.missing.length) {
      const g = gapTrainings(m.missing);
      jobBody.push(h("div", { class: "grid gap-1" }, sub(t("Not in your CV: be ready to say how you would close the gap")),
        h("p", { class: "mute text-sm" }, t("Say what is close in your experience, what you have started learning, and how fast you learn. Never claim a skill you do not have.")), g));
    }
  }
  if (rec.ai?.topics?.length) {
    jobBody.push(h("div", { class: "grid gap-1" }, sub(t("Topics to revise (AI)")),
      h("ul", { class: "list-disc pl-5 text-sm grid gap-1" }, ...rec.ai.topics.map((x) => h("li", {}, h("b", {}, x.topic), x.why ? ` · ${x.why}` : "")))));
  }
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
      save({ ai: { questions: r.questions || [], ask: r.ask || [], topics: r.topics || [], brief: r.brief || null, requirements: r.requirements || [], at: Date.now() } });
      $('[data-step="research"]')?.scrollIntoView({ block: "start", behavior: "smooth" });
    } catch (e) { btn.disabled = false; aiStatus.style.color = "var(--bad)"; aiStatus.textContent = aiError(e); }
  };
  const AI_WHAT = t("The AI reads this offer and prepares: a brief on the role and the company, the requirements to prove with your stories, the questions this recruiter is likely to ask, questions to ask them and topics to revise.");
  if (!signedIn) aiBox.append(h("p", { class: "text-sm" }, "🤖 ", AI_WHAT, " ", t("Sign in to use it.")),
    h("button", { type: "button", class: "btn-ghost justify-self-start", onClick: () => $("#authOpen")?.click() }, t("Sign in")));
  else if (offer.length < MIN_OFFER) aiBox.append(h("p", { class: "text-sm mute" }, "🤖 ", t("Add the offer's text above: the AI then prepares the brief, the requirements and the likely questions.")));
  else {
    const b = h("button", { type: "button", class: "btn justify-self-start", id: "prepAiBtn", onClick: (e) => runAi(e.currentTarget) },
      rec.ai ? t("🤖 Ask the AI again") : t("🤖 Prepare this interview with the AI"));
    const old = rec.ai && !rec.ai.brief;
    aiBox.append(h("p", { class: "text-sm" }, rec.ai ? (old ? t("Ask again to get the brief and the requirements too.") : t("Done: see the brief, your stories and the questions below.")) : AI_WHAT), b, aiMsg, aiStatus);
  }
  jobBody.push(aiBox);
  const s2 = step("job", t("The job"), ...jobBody);

  // 3. The company and the role: the AI brief, a research checklist with searches, notes.
  const brief = rec.ai?.brief;
  const blist = (title, items) => (items?.length ? h("div", { class: "grid gap-1" }, sub(title), h("ul", { class: "list-disc pl-5 text-sm grid gap-1" }, ...items.map((x) => h("li", {}, x)))) : null);
  const research = new Set(rec.research || []);
  const s3 = step("research", t("The company and the role"),
    brief ? h("div", { class: "grid gap-3 rounded-lg p-3", id: "prepBrief", style: "background:var(--soft)" },
      h("p", { class: "text-sm" }, h("b", {}, t("🤖 The role in brief: ")), brief.team),
      blist(t("What they need in the first months"), brief.priorities),
      blist(t("What they value"), brief.values),
      blist(t("To clarify during the interview"), brief.clarify),
      h("p", { class: "mute text-xs" }, t("From the offer only: check it against what you find below.")))
      : h("p", { class: "mute text-sm" }, t("Ten minutes of research shows the recruiter you want this job, not just a job. Tick at least three:")),
    h("ul", { class: "grid gap-2", id: "prepResearch" }, ...RESEARCH().map(([id, label, q]) => h("li", { class: "flex flex-wrap items-start justify-between gap-2" },
      tick(`prepR-${id}`, research.has(id), label, (e) => { const s = new Set(prepOf(card.id).research || []); e.target.checked ? s.add(id) : s.delete(id); save({ research: [...s] }); }),
      company ? h("a", { href: google(q(company, rec.who, card.title)), target: "_blank", rel: "noopener noreferrer", class: "underline text-xs", style: "color:var(--accent-ink)" }, t("Search →")) : null))),
    h("label", { for: "prepNotes", class: "grid gap-1 text-sm" }, t("What I found (figures, products, news to mention)"),
      h("textarea", { id: "prepNotes", class: "input w-full text-sm", rows: 3, maxlength: 1500, onChange: (e) => save({ notes: e.target.value.trim() }, false) }, rec.notes || "")));

  // 4. Pitch and stories for this job's requirements.
  const pitchCount = h("span", { class: "mute text-xs", id: "prepPitchCount" });
  const showCount = (v) => { const w = words(v); pitchCount.textContent = t("{n} words · aim for 100 to 180 (about a minute).", { n: w }); };
  const pitchBox = h("textarea", { id: "prepPitch", class: "input w-full text-sm", rows: 5, maxlength: 2000,
    placeholder: t("Who you are now, the experience that matters for this job, and why this job at this company."),
    onInput: (e) => { showCount(e.target.value); save({ pitch: e.target.value }, false); }, onChange: () => redraw() }, rec.pitch || "");
  showCount(rec.pitch);
  const stories = Object.entries(coach).filter(([, r]) => answered(r)).map(([id, r]) => ({ id, q: r.q || id }));
  const writeStory = (r) => {
    const id = `own-${Date.now()}-${reqKeys.indexOf(r.key)}`;
    const all = read(COACH_KEY, {});
    all[id] = { q: t("Tell me about a time you showed this: {req}", { req: reqLabel(r) }), kind: "own", path: pathId, job: card.id, mode: "star", star: {}, text: "", ready: false, at: Date.now() };
    ls.set(COACH_KEY, JSON.stringify(all));
    save({ stories: { ...(prepOf(card.id).stories || {}), [r.key]: id } }, false);
    import("./coach.js").then((m2) => { m2.focusQuestion(id, "own"); location.hash = "#/coach"; });
  };
  const reqItem = (r, i) => {
    const has = storyOf(rec, r.key, coach), chosen = rec.stories?.[r.key] || "";
    return h("li", { class: "grid gap-2 py-2", style: "border-top:1px solid var(--line)", "data-req": r.key },
      h("p", { class: "font-medium flex items-center gap-2" }, has ? h("span", { title: t("Story ready") }, "✅") : h("span", { title: t("No story yet") }, "▫️"), reqLabel(r)),
      signedIn && stories.length ? h("label", { class: "grid gap-1 text-sm" }, t("My story from the coach"),
        h("select", { class: "input", id: `prepStory-${i}`, onChange: (e) => save({ stories: { ...(prepOf(card.id).stories || {}), [r.key]: e.target.value } }) },
          h("option", { value: "" }, t("None chosen")), ...stories.map((s) => h("option", { value: s.id, selected: chosen === s.id }, s.q.slice(0, 90))))) : null,
      h("label", { class: "grid gap-1 text-sm" }, signedIn && stories.length ? t("Or a short example") : t("A short example: the situation, what you did, the result"),
        h("textarea", { class: "input w-full text-sm", rows: 2, id: `prepNote-${i}`, maxlength: 600,
          onChange: (e) => save({ storyNotes: { ...(prepOf(card.id).storyNotes || {}), [r.key]: e.target.value.trim() } }) }, rec.storyNotes?.[r.key] || "")),
      signedIn ? h("button", { type: "button", class: "btn-ghost justify-self-start !py-1 text-sm", onClick: () => writeStory(r) }, t("✍️ Write this story in the coach (STAR)")) : null);
  };
  const s4 = step("stories", t("Your pitch and your stories"),
    h("label", { for: "prepPitch", class: "text-sm font-medium" }, t("\"Tell me about yourself\", for this job")), pitchBox, pitchCount,
    h("div", { class: "grid gap-1" }, sub(rec.ai?.requirements?.length ? t("What this job asks you to prove (AI): one story each") : t("What this job asks you to prove: one story each")),
      h("p", { class: "mute text-sm" }, tn(steps.storiesDone, "{n} requirement has a story. Aim for at least 3.", "{n} requirements have a story. Aim for at least 3.")),
      h("ul", { class: "grid", id: "prepStories" }, ...reqs.map(reqItem))));

  // 5. Questions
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
  const s5 = step("questions", t("The questions for this job"),
    rec.ai ? null : h("p", { class: "mute text-sm" }, t("🤖 The AI in step 2 adds the questions this recruiter is likely to ask, at the top.")),
    h("ul", { id: "prepQuestions", class: "grid" }, ...qs.map(qItem)),
    signedIn ? h("p", { class: "mute text-sm" }, tn(steps.answeredCount, "{n} answer prepared in the coach. Prepare at least 3.", "{n} answers prepared in the coach. Prepare at least 3."))
      : tick("prepAnswered", !!rec.answered, t("I've prepared my answers to these questions"), (e) => save({ answered: e.target.checked })));

  // 6. Rehearse
  const lastMock = read(MOCK_KEY, []).find((x) => x.card === card.id && (x.items || []).length);
  const s6 = step("rehearse", t("Rehearse"),
    h("p", { class: "text-sm" }, lastMock ? t("Last rehearsal: {date}. The report is in the mock interview's history.", { date: new Date(lastMock.at).toLocaleDateString(LOCALE, { day: "numeric", month: "long" }) })
      : t("A mock interview on this job: the interviewer asks your path's questions, adapted to this offer when you are signed in.")),
    h("button", { type: "button", class: lastMock ? "btn-ghost justify-self-start" : "btn justify-self-start", id: "prepMock", onClick: () => practiseFor(card, offer) },
      lastMock ? t("🎙️ Rehearse again") : t("🎙️ Start a mock interview for this job")));

  // 7. Questions to ask them (pick two or three), thank-you email
  const ask = [...(rec.ai?.ask || []), ...(c.common.ask || [])].slice(0, 8);
  const picked = new Set((rec.picked || []).map(Number));
  const s7 = step("ask", t("Questions to ask them"),
    h("p", { class: "mute text-sm" }, t("At the end, the recruiter asks if you have questions. Pick two or three: they go on your cheat sheet.")),
    h("ul", { class: "grid gap-1", id: "prepAsk" }, ...ask.map((x, i) => h("li", {},
      tick(`prepAsk-${i}`, picked.has(i), x, (e) => { const s = new Set((prepOf(card.id).picked || []).map(Number)); e.target.checked ? s.add(i) : s.delete(i); save({ picked: [...s].sort((a, b) => a - b) }); })))),
    h("p", { class: "mute text-sm" }, t("After the interview, send a thank-you email within a day."), " ",
      h("button", { type: "button", class: "underline", onClick: () => import("./letters.js").then((x) => x.openCardLetter(card, "thanks")) }, t("Write it"))));

  // 8. The day before
  const dayDone = new Set(rec.day || []), items = DAY_ITEMS();
  const s8 = step("day", t("The day before"),
    h("p", { class: "mute text-sm" }, t("Practical checks ({format}). With e-mail reminders on (Account page), you get the list of what is left the morning before.",
      { format: FORMATS().find(([k]) => k === (rec.format || "video"))?.[1] || "" })),
    h("ul", { class: "grid gap-1", id: "prepDay" }, ...dayChecklist(rec.format).map(({ id }) => h("li", {},
      tick(`prepDay-${id}`, dayDone.has(id), items[id], (e) => { const s = new Set(prepOf(card.id).day || []); e.target.checked ? s.add(id) : s.delete(id); save({ day: [...s] }); })))));

  // The cheat sheet: on the page, as a text file, or printed (css/input.css html[data-print="sheet"]).
  const sheet = sheetOf({ card, rec: prepOf(card.id), reqs, coach, ask, topics: rec.ai?.topics || [] });
  const title = [card.title, card.company].filter(Boolean).join(" · ");
  const sheetText = () => [title, "", ...sheet.flatMap((x) => [x.title.toUpperCase(), ...x.lines.map((l) => `- ${l}`), ""])].join("\n");
  const printSheet = () => {
    document.documentElement.dataset.print = "sheet";
    addEventListener("afterprint", () => delete document.documentElement.dataset.print, { once: true });
    print();
  };
  const sheetBox = h("details", { class: "panel", id: "prepSheetBox" },
    h("summary", { class: "font-semibold cursor-pointer" }, t("📄 My one-page cheat sheet")),
    h("div", { id: "prepSheet", class: "grid gap-3 mt-3" },
      h("p", { class: "text-lg font-semibold serif" }, title),
      ...(sheet.length > 1 ? sheet.map((x) => h("section", { class: "grid gap-1" }, h("h3", { class: "text-sm font-semibold" }, x.title),
        h("ul", { class: "list-disc pl-5 text-sm grid gap-0.5" }, ...x.lines.map((l) => h("li", { class: "whitespace-pre-line" }, l)))))
        : [h("p", { class: "mute text-sm" }, t("It fills itself as you go through the steps: your pitch, your stories, what they need, your questions."))])),
    h("div", { class: "flex flex-wrap gap-2 mt-3 no-print" },
      h("button", { type: "button", class: "btn-ghost", onClick: printSheet }, t("🖨️ Print or save as PDF")),
      h("button", { type: "button", class: "btn-ghost", onClick: () => download(`cheat-sheet-${(card.company || card.title).replace(/\W+/g, "-")}.txt`, sheetText(), "text/plain") }, t("Download (.txt)"))));

  root.replaceChildren(
    h("div", { class: "panel grid gap-2" },
      h("p", { class: "text-lg font-semibold" }, title, card.interview_at && countdown(card.interview_at) ? h("span", { class: "chip !py-0 !px-2 text-xs ml-2 align-middle" }, countdown(card.interview_at)) : null),
      h("div", { class: "prep-bar", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": total, "aria-valuenow": n, "aria-label": t("Preparation") },
        h("span", { style: `width:${Math.round((n / total) * 100)}%` })),
      h("p", { class: "mute text-sm", id: "prepProgress" }, n === total ? t("All {total} steps done: you are ready. Good luck!", { total }) : t("{n} of {total} steps done.", { n, total }))),
    h("a", { href: `#/briefing/${card.id}`, class: "panel flex flex-wrap items-center gap-3 no-underline", id: "prepBriefing" },
      h("span", { class: "text-2xl", "aria-hidden": "true" }, "▶"),
      h("span", { class: "grid" }, h("b", {}, t("Watch my interview briefing")),
        h("span", { class: "mute text-sm" }, rec.briefing ? t("Narrated by your coach: the role, example situations, questions and example answers.")
          : t("Narrated by your coach: the role, the likely questions and example answers. Signed in, the AI writes it for this offer.")))),
    sheetBox,
    h("ol", { class: "grid gap-4" }, s1, s2, s3, s4, s5, s6, s7, s8));
}
