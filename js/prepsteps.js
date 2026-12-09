// The interview prep page's steps (js/prep.js), without its page: what the tracker card's "📋 Prep n/5" needs (tracker.js)
// and the step rules, pure and tested (prepSteps). Storage "hk.prep" = { [card id]: { offer?, ai?, answered?, asked?, qids?,
// at } } (synced by learnsync.js); qids = the ids of the job's questions in the Interview coach ("hk.coach").
import { ls } from "./lib.js";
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

// The five steps' state, from the card, its prep record and what the learner did elsewhere (pure; exported for the test).
// ctx: { rec, offer, coach: { [id]: record }, mocks: [records], questionIds: [ids], signedIn }
export function prepSteps(card, ctx) {
  const { rec = {}, offer = "", coach = {}, mocks = [], questionIds = [], signedIn = false } = ctx;
  const done = questionIds.filter((id) => answered(coach[id])).length;
  const need = Math.min(3, questionIds.length || 3);
  return {
    date: !!card.interview_at,
    job: offer.trim().length >= MIN_OFFER,
    questions: signedIn ? done >= need : !!rec.answered,
    rehearse: mocks.some((m) => m.card === card.id && (m.items || []).length),
    ask: !!rec.asked,
    answeredCount: done,
  };
}
export const STEP_KEYS = ["date", "job", "questions", "rehearse", "ask"];
export const countDone = (s) => STEP_KEYS.filter((k) => s[k]).length;

// For the tracker card's "📋 Prep n/5" (no question list there: AI questions sent to the coach and the path's questions
// answered in the coach are both found through the ids kept in the prep record).
export function prepCount(card) {
  const rec = prepOf(card.id);
  return countDone(prepSteps(card, { rec, offer: offerText(card, rec), coach: read(COACH_KEY, {}), mocks: read(MOCK_KEY, []),
    questionIds: rec.qids || [], signedIn: !!state.user }));
}

