// Debrief a real interview (mock interview roadmap #13, 2026-12-08): after the interview date, a tracker card gets
// "📝 Debrief" (tracker.js canDebrief). The learner writes down the questions they were asked (one per line, bullets and
// numbers stripped by parseQuestions) and how it went; "🎙️ Practise these questions" opens the mock interview with
// exactly them (offerpick.js practiseFor(card, questions) → mock.js: the questions are not changed by the AI, and the
// AI interviewer comments each answer in the report, as in any interview).
// - Kept under "hk.debriefs" ({ [card id]: { questions: [..], notes, at } }, newest MAX), synced for signed-in users
//   with the learning progress (learnsync.js LEARNING_KEYS: the newest copy of a card's debrief wins). Never sent
//   elsewhere; the questions reach the AI only when the learner starts an AI mock interview with them.
// - debriefOf(id) for the card badge, openDebrief(card) the dialog (#debriefDialog in index.html).
import { $, h, ls, toast } from "./lib.js";
import { t, tn } from "./i18n.js";

const KEY = "hk.debriefs", MAX = 60, MAX_QUESTIONS = 10, MAX_LEN = 300, MAX_NOTES = 2000;
const read = () => { try { return JSON.parse(ls.get(KEY) || "null") || {}; } catch { return {}; } };

// "1. Tell me about yourself\n- Why us?\n\n• What is a CTE?" → the questions, cleaned, at most MAX_QUESTIONS.
export function parseQuestions(text) {
  const seen = new Set();
  return String(text || "").split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•–·]|\(?\d{1,2}[.)]|q\d{1,2}[.:)]?)\s*/i, "").replace(/\s+/g, " ").trim().slice(0, MAX_LEN))
    .filter((l) => l.length > 2 && !seen.has(l.toLowerCase()) && seen.add(l.toLowerCase()))
    .slice(0, MAX_QUESTIONS);
}

export const debriefOf = (id) => (id ? read()[id] || null : null);

function save(id, d) {
  const all = read();
  delete all[id];
  if (d) all[id] = d;
  const kept = Object.entries(all).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, MAX);
  ls.set(KEY, JSON.stringify(Object.fromEntries(kept)));
}

export function openDebrief(card, onSaved = () => {}) {
  const dlg = $("#debriefDialog"), body = $("#debriefBody");
  const old = debriefOf(card.id);
  const qBox = h("textarea", { class: "input w-full text-sm", rows: 7, id: "debriefQuestions", maxlength: 4000,
    placeholder: `${t("One question per line, for example:")}\n${t("Tell me about yourself.")}\n${t("Why do you want to join us?")}` },
    (old?.questions || []).join("\n"));
  const notes = h("textarea", { class: "input w-full text-sm", rows: 3, id: "debriefNotes", maxlength: MAX_NOTES,
    placeholder: t("What went well, where you hesitated, what you would say differently…") }, old?.notes || "");
  const count = h("p", { class: "mute text-xs", "aria-live": "polite" });
  const practise = h("button", { type: "button", class: "btn", id: "debriefPractise", onClick: () => {
    const qs = keep();
    if (!qs) return;
    dlg.close();
    import("./offerpick.js").then((m) => m.practiseFor(card, qs));
  } }, t("🎙️ Practise these questions"));
  const draw = () => {
    const n = parseQuestions(qBox.value).length;
    count.textContent = n ? tn(n, "1 question", "{n} questions") + (n === MAX_QUESTIONS ? ` ${t("(at most {n})", { n: MAX_QUESTIONS })}` : "") : "";
    practise.disabled = !n;
  };
  // Saves and returns the questions (null when there is nothing to keep).
  const keep = () => {
    const questions = parseQuestions(qBox.value), text = notes.value.trim().slice(0, MAX_NOTES);
    if (!questions.length && !text) { if (old) save(card.id, null); onSaved(); return null; }
    save(card.id, { questions, notes: text, at: Date.now() });
    onSaved();
    return questions.length ? questions : null;
  };
  qBox.addEventListener("input", draw);
  body.replaceChildren(
    h("div", { class: "flex items-start gap-3" },
      h("div", { class: "flex-1" }, h("h2", { class: "!mb-0", id: "debriefTitle" }, t("📝 Debrief your interview")),
        h("p", { class: "mute text-sm" }, [card.title, card.company].filter(Boolean).join(" · "))),
      h("button", { type: "button", class: "btn-ghost !py-1", onClick: () => dlg.close() }, t("Close"))),
    h("p", { class: "text-sm" }, t("Write down the questions while you still remember them. Then practise them in a mock interview: the AI interviewer asks exactly these and comments each answer in the report.")),
    h("label", { class: "grid gap-1 text-sm" }, h("span", { class: "font-medium" }, t("Questions you were asked")), qBox),
    count,
    h("label", { class: "grid gap-1 text-sm" }, h("span", { class: "font-medium" }, t("How it went (optional)")), notes),
    h("p", { class: "mute text-xs" }, t("Kept in this browser (and in your account when you are signed in, with your learning progress).")),
    h("div", { class: "flex flex-wrap gap-2" }, practise,
      h("button", { type: "button", class: "btn-ghost", onClick: () => { keep(); toast(t("Debrief saved.")); dlg.close(); } }, t("Save"))));
  draw();
  if (!dlg.open) dlg.showModal();
  qBox.focus();
}
