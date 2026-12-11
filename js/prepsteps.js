// The interview prep page's steps (js/prep.js), without its page: what the tracker card's "📋 Prep n/8" and Home need
// (tracker.js, home.js) and the step rules, pure and tested (prepSteps, requirementsOf, dayChecklist). Storage "hk.prep" =
// { [card id]: { format?, where?, who?, offer?, ai?, research?: [ids], notes?, pitch?, stories?: { [req key]: coach id },
// storyNotes?: { [req key]: text }, answered?, picked?: [i], asked?, day?: [ids], qids?, reqs?, at } } (synced by
// learnsync.js); qids = the job's questions in the Interview coach ("hk.coach"), reqs = the requirement keys shown (for
// the card's counter). The morning e-mail (follow-up-reminders, left.mjs) reads the same record: keep both in step.
import { ls } from "./lib.js";
import { t } from "./i18n.js";
import { state } from "./state.js";
import { trackedOffer } from "./offerpick.js";

export const KEY = "hk.prep", COACH_KEY = "hk.coach", MOCK_KEY = "hk.mock", MIN_OFFER = 80;
export const read = (k, d) => { try { return JSON.parse(ls.get(k) || "null") ?? d; } catch { return d; } };
export const allPrep = () => read(KEY, {});
export const prepOf = (id) => allPrep()[id] || {};
export function savePrep(id, patch) { ls.set(KEY, JSON.stringify({ ...allPrep(), [id]: { ...prepOf(id), ...patch, at: Date.now() } })); }

export const offerText = (card, rec = prepOf(card.id)) => {
  const o = trackedOffer(card);
  return (o?.text || rec.offer || "").trim();
};
export const answered = (r) => !!r && !r.deleted && !!(String(r.text || "").trim() || ["situation", "task", "action", "result"].some((k) => String(r.star?.[k] || "").trim()));

// The steps' state, from the card, its prep record and what the learner did elsewhere (pure; exported for the test).
// ctx: { rec, offer, coach: { [id]: record }, mocks: [records], questionIds: [ids], signedIn, requirements: [keys] }
export function prepSteps(card, ctx) {
  const { rec = {}, offer = "", coach = {}, mocks = [], questionIds = [], signedIn = false, requirements = [] } = ctx;
  const done = questionIds.filter((id) => answered(coach[id])).length;
  const need = Math.min(3, questionIds.length || 3);
  const storiesDone = requirements.filter((k) => storyOf(rec, k, coach)).length;
  const day = dayChecklist(rec.format);
  return {
    date: !!card.interview_at,
    job: offer.trim().length >= MIN_OFFER,
    research: (rec.research || []).length >= 3,
    stories: words(rec.pitch) >= PITCH_MIN && storiesDone >= Math.min(3, requirements.length || 3),
    questions: signedIn ? done >= need : !!rec.answered,
    rehearse: mocks.some((m) => m.card === card.id && (m.items || []).length),
    ask: !!rec.asked || (rec.picked || []).length >= 2,
    day: day.every((x) => (rec.day || []).includes(x.id)),
    answeredCount: done, storiesDone,
  };
}
export const PITCH_MIN = 40;
export const words = (s) => String(s || "").trim().split(/\s+/).filter(Boolean).length;
// A requirement has a story when a coach answer was chosen for it (and still has text) or a short example was written here.
export const storyOf = (rec, key, coach) => {
  const id = rec.stories?.[key];
  if (id && answered(coach[id])) return { id };
  const note = String(rec.storyNotes?.[key] || "").trim();
  return note.length >= 15 ? { note } : null;
};

// The requirements to match with stories: the AI's when there are some, else the offer's skills (at most 6), else the
// behavioural basics any recruiter checks. Each has a stable key (saved choices follow it).
export function requirementsOf(rec, offerSkills = []) {
  const keyOf = (s) => String(s).toLowerCase().replace(/[^a-z0-9à-ÿ]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  if (rec.ai?.requirements?.length) return rec.ai.requirements.slice(0, 6).map((x) => ({ key: `r-${keyOf(x.req)}`, text: x.req, skill: x.skill || "" }));
  if (offerSkills.length) return offerSkills.slice(0, 6).map((s) => ({ key: `s-${keyOf(s)}`, skill: s, text: "" }));
  return ["teamwork", "problem", "learning"].map((k) => ({ key: `b-${k}`, basic: k, text: "" }));
}

// The day-before checklist for the interview's format ("video" | "onsite" | "phone"; unknown = video).
export function dayChecklist(format) {
  const f = ["onsite", "phone"].includes(format) ? format : "video";
  const own = {
    video: ["link", "devices", "room"],
    onsite: ["route", "bag", "contact"],
    phone: ["signal", "number"],
  }[f];
  return [...own, "outfit", "sheet"].map((id) => ({ id }));
}

export const STEP_KEYS = ["date", "job", "research", "stories", "questions", "rehearse", "ask", "day"];
export const countDone = (s) => STEP_KEYS.filter((k) => s[k]).length;

// For the tracker card's "📋 Prep n/5" (no question list there: AI questions sent to the coach and the path's questions
// answered in the coach are both found through the ids kept in the prep record).
export function prepCount(card) {
  const rec = prepOf(card.id);
  return countDone(prepSteps(card, { rec, offer: offerText(card, rec), coach: read(COACH_KEY, {}), mocks: read(MOCK_KEY, []),
    questionIds: rec.qids || [], signedIn: !!state.user, requirements: rec.reqs || [] }));
}

// "today", "tomorrow", "in 3 days" until the interview (calendar days; "" once it is past). Prep page and Home.
export function countdown(iso, now = new Date()) {
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const n = Math.round((day(new Date(iso)) - day(now)) / 86_400_000);
  return n < 0 ? "" : n === 0 ? t("today") : n === 1 ? t("tomorrow") : t("in {n} days", { n });
}
