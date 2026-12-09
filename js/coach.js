// Interview coach (#/coach, owner's choice 2026-12-05: "a page for coaching, not interview, to develop my interview
// answers"; signed-in users only, as the owner decided). The learner works on one answer at a time, calmly, away from
// an interview:
//   - Questions: the path's interview questions (content/interview/common.json behavioural, content/interview/<path>.json
//     role, the path's courses' technical questions: the same as #/interview) and their own ("Add my own question").
//   - The answer: four STAR boxes (Situation, Task, Action, Result) or a free answer, saved as they type.
//   - Checks on the device (answerChecks, pure, tested): length and speaking time, a number, "I" more than "we", the STAR
//     parts, hedging words. Nothing is sent for them.
//   - "🤖 Coach my answer": explain-mistake mode "coach" (Claude): scores 1-5 (structure, relevance, evidence, clarity),
//     what works, what to change, the STAR parts found, a stronger version keeping the learner's facts, three follow-ups
//     a recruiter would ask (each can become a question of its own). Own daily limit (COACH_DAILY_LIMIT, default 20).
//     A notice before the first send ("hk.coachOk").
//   - "🎙️ Practise aloud with Nadhem" (or Amal, 2026-12-05: "with" menu, "hk.coachWho" on this device): a live coaching call (js/livecall.js with coach = { question, draft },
//     live-interview mode "coach", LIVE_COACH_DAILY_LIMIT, default 3 a day), consent box each time; the learner's voice
//     and the question + draft go to Google (Gemini). At the end "Use what I said as my answer" puts the learner's words
//     into the free answer.
// Storage: "hk.coach" = { [question id]: { q, kind, path, mode, star, text, prev?, ai?, ready, at } } in this browser,
// synced to the account by js/learnsync.js (one record per question, the later "at" wins; a deleted own question is
// kept as { deleted: true, at } so another device does not bring it back). Own question ids: "own-<time>"; those added from
// an interview prep page (js/prep.js, AI questions for one job) also keep job = the tracker card id.
// focusQuestion(id, kind): the prep page opens a question here.
import { $, h, ls, toast } from "./lib.js";
import { t, tn, lang, fetchContent } from "./i18n.js";
import { sb } from "./supabase.js";
import { state, path } from "./state.js";
import { courseInterviewQuestions, pathBehavioral } from "./catalog.js";
import { countFeature } from "./usage.js";

const KEY = "hk.coach", NOTICE_KEY = "hk.coachOk", L = lang === "fr" ? "fr" : "en";
const PARTS = ["situation", "task", "action", "result"];
const MAX = { part: 2500, text: 6000 };
const AUDIO = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const ERRORS = {
  signed_out: "Sign in to use the Interview coach.",
  limit: "Daily limit reached. Try again tomorrow.",
  not_configured: "The AI coach is not set up yet.",
  unreachable: "The AI service can't be reached (no connection, or not set up yet).",
  refusal: "The AI declined this request.",
  too_long: "This answer is too long for the AI.",
  busy: "The AI service is busy. Try again in a minute.",
};

/* ---------- storage ---------- */
const all = () => { try { return JSON.parse(ls.get(KEY) || "{}") || {}; } catch { return {}; } };
const getRec = (id) => { const r = all()[id]; return r && !r.deleted ? r : null; };
function putRec(id, rec) { ls.set(KEY, JSON.stringify({ ...all(), [id]: { ...rec, at: Date.now() } })); }
function dropRec(id) { ls.set(KEY, JSON.stringify({ ...all(), [id]: { deleted: true, at: Date.now() } })); }

/* ---------- checks on the device (pure, exported for the smoke test) ---------- */
const words = (s) => (String(s || "").match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []);
const count = (s, re) => (String(s || "").match(re) || []).length;
const I_RE = /\b(i|i'm|i’m|i've|i’ve|i'd|my|me|myself|je|j['’]|moi|mon|ma|mes)(?=\b|\s|[a-zà-ÿ])/giu;
const WE_RE = /\b(we|we're|we’re|our|us|nous|notre|nos|on)\b/giu;
const HEDGE_RE = /\b(maybe|perhaps|i think|i guess|sort of|kind of|probably|kinda|peut-être|je pense|je crois|un peu|plus ou moins|genre)\b/giu;
// rec: { mode: "star" | "free", star: { situation, task, action, result }, text }, kind: "behavioral" | "role" | "technical" | "own".
// → [{ id, ok, text }] (text in English, through t() by the page).
export function answerChecks(rec, kind) {
  const star = rec.mode === "star";
  const full = star ? PARTS.map((k) => rec.star?.[k] || "").join(" ") : rec.text || "";
  const n = words(full).length;
  if (!n) return [];
  const out = [];
  const [lo, hi] = kind === "technical" ? [50, 300] : [100, 330];
  const minutes = Math.max(0.5, Math.round((n / 130) * 2) / 2);
  out.push({ id: "length", ok: n >= lo && n <= hi, n, minutes,
    text: n < lo ? "{n} words (about {m} min aloud): too short, add a concrete example." : n > hi ? "{n} words (about {m} min aloud): too long, cut to the key points." : "{n} words, about {m} min aloud: a good length." });
  if (star) {
    const missing = PARTS.filter((k) => !words(rec.star?.[k]).length);
    out.push({ id: "star", ok: !missing.length, missing, text: missing.length ? "Missing STAR parts: {parts}." : "All four STAR parts are there." });
    if (words(rec.star?.result).length) out.push({ id: "result", ok: /\d/.test(rec.star.result), text: /\d/.test(rec.star.result) ? "Your result has a number." : "Measure your result: a number, a percentage, a time saved." });
  } else if (kind !== "technical") {
    out.push({ id: "number", ok: /\d/.test(full), text: /\d/.test(full) ? "There is a number in your answer." : "Add a number: how many, how long, how much." });
  }
  const iN = count(full, I_RE), weN = count(full, WE_RE);
  if (kind !== "technical" || iN + weN) out.push({ id: "i", ok: iN >= weN, text: iN >= weN ? "You say what you did yourself (\"I\")." : "More \"we\" than \"I\": say what you did yourself." });
  const hedges = count(full, HEDGE_RE);
  if (hedges >= 2) out.push({ id: "hedge", ok: false, n: hedges, text: "{n} hesitant words (maybe, I think, sort of…): say it with confidence." });
  return out;
}
const PART_NAME = () => ({ situation: t("Situation"), task: t("Task"), action: t("Action"), result: t("Result") });
const checkText = (c) => t(c.text, { n: c.n, m: String(c.minutes).replace(".", L === "fr" ? "," : "."), parts: (c.missing || []).map((k) => PART_NAME()[k]).join(", ") });

/* ---------- questions ---------- */
const cache = new Map();
async function questionsOf(p) {
  if (cache.has(p.id)) return cache.get(p.id);
  const get = (f) => fetchContent("content/interview/", f);
  const [common, own, tech] = await Promise.all([get("common.json"), get(`${p.id}.json`).catch(() => ({ role: [] })), courseInterviewQuestions(p.id).catch(() => [])]);
  const list = [
    ...pathBehavioral(common, own, p.id).map((x) => ({ id: x.id, q: x.q, kind: "behavioral", why: x.why || "", tips: x.tips || [], model: x.model || "" })),
    ...(own.role || []).map((x) => ({ id: x.id, q: x.q, kind: "role", why: x.why || "", tips: [], model: x.model || "" })),
    ...tech.map((x) => ({ id: x.id, q: x.q, kind: "technical", why: "", tips: [], model: x.model || "", course: x.course })),
  ];
  cache.set(p.id, list);
  return list;
}
const KINDS = () => ({ behavioral: t("Behavioural"), role: t("About the role"), technical: t("Technical"), own: t("My own questions") });

/* ---------- AI ---------- */
async function ai(body) {
  if (!sb) throw Object.assign(new Error("offline"), { code: "unreachable" });
  const { data, error } = await sb.functions.invoke("explain-mistake", { body: { mode: "coach", lang: L, ...body } });
  if (error) {
    let msg = error.message, code;
    try { const j = await error.context.json(); msg = j.error || msg; code = j.code; } catch { /* keep the message */ }
    if (error.context?.status === 404) code = "not_configured";
    if (error.name === "FunctionsFetchError") code = "unreachable";
    throw Object.assign(new Error(msg), { code });
  }
  return data;
}

/* ---------- page ---------- */
const ui = { deck: "behavioral", id: null, level: "junior" };
// Opens a question when the coach is shown next (the interview prep page, js/prep.js: "Prepare my answer in the coach").
export function focusQuestion(id, kind) { ui.id = id; ui.deck = kind === "own" || String(id).startsWith("own-") ? "own" : kind; }
let live = null; // the running live coaching call ({ stop })

window.addEventListener("hashchange", () => {
  if (/^#\/coach\b/.test(location.hash)) return;
  if (live) { live.stop(); live = null; }
});

export async function renderCoach() {
  countFeature("coach");
  if (live) return; // a live session is running: keep it
  const root = $("#icBody");
  const p = path();
  if (!p) { root.replaceChildren(h("p", { class: "panel" }, t("Choose a career path on the home page first."))); return; }
  if (!state.user) {
    root.replaceChildren(h("div", { class: "panel grid gap-3", id: "coachSignedOut" },
      h("h2", { class: "!mb-0" }, t("Sign in to use the Interview coach")),
      h("p", { class: "mute text-sm" }, t("Prepare your answers one question at a time: write them with the STAR method, get AI coaching and a stronger version that keeps your own facts, then practise aloud with Nadhem or Amal in a live conversation. Your answers are saved to your account.")),
      h("button", { type: "button", class: "btn justify-self-start", onClick: () => $("#authOpen")?.click() }, t("Sign in"))));
    return;
  }
  root.replaceChildren(h("p", { class: "mute" }, t("Loading…")));
  let list;
  try { list = await questionsOf(p); } catch { root.replaceChildren(h("p", { class: "panel" }, t("Could not load the interview questions. Check your connection and try again."))); return; }
  draw(root, p, list);
}

function ownOf(p) {
  return Object.entries(all()).filter(([id, r]) => id.startsWith("own-") && !r.deleted && r.path === p.id)
    .map(([id, r]) => ({ id, q: r.q, kind: "own", why: "", tips: [], model: "" })).sort((a, b) => a.id.localeCompare(b.id));
}

function draw(root, p, list) {
  const own = ownOf(p);
  const items = [...list, ...own];
  if (!items.some((x) => x.id === ui.id)) ui.id = null;
  const decks = ["behavioral", "role", "technical", "own"].filter((k) => k === "own" || list.some((x) => x.kind === k));
  if (!decks.includes(ui.deck)) ui.deck = decks[0];
  const saved = items.filter((x) => getRec(x.id) && (getRec(x.id).text || PARTS.some((k) => getRec(x.id).star?.[k])));
  const ready = saved.filter((x) => getRec(x.id).ready).length;

  const pick = h("div", { class: "grid grid-cols-1 gap-2 content-start min-w-0" });
  const deckSel = h("select", { id: "coachDeck", class: "input w-full", onChange: () => { ui.deck = deckSel.value; listDraw(); } },
    ...decks.map((k) => h("option", { value: k, selected: k === ui.deck }, KINDS()[k])));
  const listBox = h("ul", { class: "grid gap-1 coach-list", id: "coachList" });
  function listDraw() {
    const shown = items.filter((x) => x.kind === ui.deck);
    listBox.replaceChildren(...shown.map((x) => {
      const r = getRec(x.id);
      const mark = r?.ready ? "✅" : r?.ai ? "🤖" : r && (r.text || PARTS.some((k) => r.star?.[k])) ? "✏️" : "";
      return h("li", {}, h("button", { type: "button", class: `coach-q${x.id === ui.id ? " is-on" : ""}`, "aria-current": x.id === ui.id ? "true" : null,
        onClick: () => { ui.id = x.id; draw(root, p, list); $("#coachEditor")?.scrollIntoView({ block: "start", behavior: "smooth" }); } },
        mark ? h("span", { "aria-hidden": "true" }, mark) : null, h("span", {}, x.q)));
    }));
    if (!shown.length) listBox.append(h("li", { class: "mute text-sm" }, t("No question here yet. Add your own below.")));
  }
  listDraw();
  const ownInput = h("input", { id: "coachOwn", class: "input flex-1", maxlength: 600, placeholder: t("e.g. Why are you leaving your current job?") });
  const addOwn = () => {
    const q = ownInput.value.replace(/\s+/g, " ").trim();
    if (!q) { ownInput.focus(); return; }
    const id = `own-${Date.now()}`;
    putRec(id, { q, kind: "own", path: p.id, mode: "star", star: {}, text: "", ready: false });
    ui.deck = "own"; ui.id = id;
    draw(root, p, list);
  };
  ownInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addOwn(); } });
  pick.append(
    h("div", { class: "panel grid grid-cols-1 gap-2 min-w-0" },
      h("label", { for: "coachDeck", class: "text-sm font-medium" }, t("Questions")), deckSel, listBox,
      h("label", { for: "coachOwn", class: "text-sm font-medium mt-2" }, t("Add my own question")),
      h("div", { class: "flex gap-2" }, ownInput, h("button", { type: "button", class: "btn-ghost", onClick: addOwn }, t("Add")))),
    h("p", { class: "mute text-sm", id: "coachProgress" }, tn(saved.length, "{n} answer prepared, {r} ready for the interview.", "{n} answers prepared, {r} ready for the interview.", { r: ready })));

  const q = items.find((x) => x.id === ui.id);
  const editor = q ? editorOf(root, p, list, q) : h("div", { class: "panel grid gap-2", id: "coachEditor" },
    h("h2", { class: "!mb-0" }, t("Choose a question")),
    h("p", { class: "mute text-sm" }, t("Pick a question on the left, or add one you expect. Write your answer, get coaching, then practise it aloud.")));
  root.replaceChildren(h("div", { class: "grid gap-4 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] items-start" }, pick, editor));
}

function editorOf(root, p, list, q) {
  const rec = getRec(q.id) || { q: q.q, kind: q.kind, path: p.id, mode: q.kind === "technical" ? "free" : "star", star: {}, text: "", ready: false };
  rec.star ||= {};
  let timer = 0;
  const status = h("span", { class: "mute text-xs", role: "status" });
  const save = () => { putRec(q.id, { ...rec, q: q.q, kind: q.kind, path: p.id }); status.textContent = t("Saved"); };
  const later = () => { clearTimeout(timer); status.textContent = ""; timer = setTimeout(() => { save(); checksDraw(); }, 600); };

  // The answer: STAR boxes or a free answer.
  const modeName = `coachMode-${q.id}`;
  const radio = (v, label) => h("label", { class: "chip cursor-pointer" },
    h("input", { type: "radio", name: modeName, value: v, checked: rec.mode === v, class: "mr-1", onChange: () => { rec.mode = v; save(); boxDraw(); checksDraw(); } }), label);
  const HINT = {
    situation: t("Where and when: the team, the project, the problem (one or two sentences)."),
    task: t("Your goal or your responsibility in it."),
    action: t("What you did yourself, step by step: \"I…\". This is the longest part."),
    result: t("The outcome, with a number if you can, and what you learned."),
  };
  const box = h("div", { class: "grid gap-3" });
  function boxDraw() {
    if (rec.mode === "star") {
      box.replaceChildren(...PARTS.map((k) => {
        const id = `coach-${k}`;
        const ta = h("textarea", { id, class: "input", rows: k === "action" ? 5 : 3, maxlength: MAX.part, "aria-describedby": `${id}-hint` });
        ta.value = rec.star[k] || "";
        ta.addEventListener("input", () => { rec.star[k] = ta.value; later(); });
        return h("div", { class: "grid gap-1" }, h("label", { for: id, class: "text-sm font-medium" }, PART_NAME()[k]),
          h("span", { id: `${id}-hint`, class: "mute text-xs" }, HINT[k]), ta);
      }));
    } else {
      const ta = h("textarea", { id: "coach-text", class: "input", rows: 10, maxlength: MAX.text });
      ta.value = rec.text || "";
      ta.addEventListener("input", () => { rec.text = ta.value; later(); });
      box.replaceChildren(h("label", { for: "coach-text", class: "text-sm font-medium" }, t("Your answer")), ta,
        rec.prev != null ? h("button", { type: "button", class: "btn-ghost justify-self-start text-sm", onClick: () => { rec.text = rec.prev; delete rec.prev; save(); boxDraw(); checksDraw(); } }, t("↩ Back to my previous version")) : null);
    }
  }
  boxDraw();

  const checks = h("ul", { class: "grid gap-1 text-sm", id: "coachChecks", "aria-label": t("Checks") });
  function checksDraw() {
    const cs = answerChecks(rec, q.kind);
    checks.replaceChildren(...cs.map((c) => h("li", { class: "flex gap-2" },
      h("span", { "aria-hidden": "true", style: `color:var(${c.ok ? "--ok" : "--warn"})` }, c.ok ? "✓" : "!"), h("span", {}, checkText(c)))));
  }
  checksDraw();

  const text = () => (rec.mode === "star" ? PARTS.filter((k) => (rec.star[k] || "").trim()).map((k) => `${PART_NAME()[k]}: ${rec.star[k].trim()}`).join("\n") : (rec.text || "").trim());
  const msg = h("div", { class: "grid gap-2" });
  const aiBox = h("div", { class: "grid gap-3", id: "coachAi" });

  const level = h("select", { id: "coachLevel", class: "input w-auto", onChange: () => { ui.level = level.value; } },
    ...[["junior", t("Junior")], ["mid", t("Mid-level")], ["senior", t("Senior")]].map(([v, l]) => h("option", { value: v, selected: v === ui.level }, l)));

  function askAi() {
    if (!text()) { msg.replaceChildren(h("p", { class: "text-sm", style: "color:var(--bad)" }, t("Write your answer first."))); return; }
    if (ls.get(NOTICE_KEY) !== "1") {
      msg.replaceChildren(h("div", { class: "rounded-lg p-3 text-sm grid gap-2", style: "background:var(--bg);border:1px solid var(--accent)" },
        h("p", {}, t("The question and your answer will be sent to Claude, Anthropic's AI, to coach you. HelloKhedma does not store them on the server. Do not write personal data you would not tell a recruiter.")),
        h("div", { class: "flex flex-wrap gap-2" },
          h("button", { type: "button", class: "btn", onClick: () => { ls.set(NOTICE_KEY, "1"); msg.replaceChildren(); askAi(); } }, t("I understand, coach me")),
          h("button", { type: "button", class: "btn-ghost", onClick: () => msg.replaceChildren() }, t("Cancel")))));
      return;
    }
    save();
    aiBtn.disabled = true;
    msg.replaceChildren(h("p", { class: "mute text-sm", role: "status" }, t("Your coach is reading your answer…")));
    const answer = rec.mode === "star" ? Object.fromEntries(PARTS.map((k) => [k, (rec.star[k] || "").slice(0, MAX.part)])) : { text: (rec.text || "").slice(0, MAX.text) };
    ai({ role: p.name, level: ui.level, kind: q.kind, question: q.q, answer, model: q.kind === "technical" ? q.model.slice(0, 4000) : "" })
      .then((r) => { rec.ai = { ...r, at: Date.now() }; save(); draw(root, p, list); $("#coachAi")?.scrollIntoView({ block: "start", behavior: "smooth" }); })
      .catch((err) => msg.replaceChildren(h("p", { class: "text-sm", style: "color:var(--bad)" }, ERRORS[err.code] ? t(ERRORS[err.code]) : t("The AI request failed: {msg}", { msg: err.message }))))
      .finally(() => { aiBtn.disabled = false; });
  }
  function aiDraw() {
    const r = rec.ai;
    if (!r) { aiBox.replaceChildren(); return; }
    const crit = [["structure", t("Structure")], ["relevance", t("Relevance")], ["evidence", t("Evidence")], ["clarity", t("Clarity")]];
    const bullets = (title, xs) => (xs?.length ? h("div", { class: "grid gap-1" }, h("h3", { class: "font-medium" }, title), h("ul", { class: "list-disc pl-5 grid gap-1 text-sm" }, ...xs.map((x) => h("li", {}, x)))) : null);
    const starOn = r.star?.applies;
    aiBox.replaceChildren(h("div", { class: "panel grid gap-3" },
      h("h2", { class: "!mb-0" }, t("Your coach's feedback")),
      h("div", { class: "grid grid-cols-2 sm:grid-cols-4 gap-2" }, ...crit.map(([k, label]) => h("div", { class: "rounded-lg p-2 text-center", style: "background:var(--soft)" },
        h("div", { class: "text-xs mute" }, label), h("div", { class: "text-lg font-semibold" }, `${Number(r[k]) || 1}/5`)))),
      bullets(t("What works"), r.strengths), bullets(t("What to change"), r.improve),
      starOn ? h("div", { class: "grid gap-1" }, h("h3", { class: "font-medium" }, t("STAR parts found")),
        h("ul", { class: "grid gap-1 text-sm" }, ...PARTS.map((k) => h("li", {}, h("b", {}, `${PART_NAME()[k]}: `), r.star[k] || h("span", { style: "color:var(--warn)" }, t("missing")))))) : null,
      r.better ? h("div", { class: "grid gap-2" }, h("h3", { class: "font-medium" }, t("A stronger version")),
        h("p", { class: "text-sm whitespace-pre-wrap rounded-lg p-3", style: "background:var(--soft)" }, r.better),
        h("p", { class: "mute text-xs" }, t("It keeps your facts. Replace each [placeholder] with your real figure or tool: never invent one.")),
        h("button", { type: "button", class: "btn-ghost justify-self-start", onClick: () => {
          rec.prev = rec.mode === "free" ? rec.text || "" : text();
          rec.mode = "free"; rec.text = r.better; save(); draw(root, p, list);
          toast(t("The stronger version is now your answer. Edit it in your own words."));
        } }, t("Use it as my answer"))) : null,
      r.followups?.length ? h("div", { class: "grid gap-1" }, h("h3", { class: "font-medium" }, t("Follow-up questions a recruiter could ask")),
        h("ul", { class: "grid gap-2 text-sm" }, ...r.followups.map((f) => h("li", { class: "flex flex-wrap items-center gap-2" }, h("span", { class: "flex-1 min-w-[12rem]" }, f),
          h("button", { type: "button", class: "btn-ghost text-sm", onClick: () => {
            const id = `own-${Date.now()}`;
            putRec(id, { q: f, kind: "own", path: p.id, mode: "star", star: {}, text: "", ready: false });
            ui.deck = "own"; ui.id = id; draw(root, p, list);
          } }, t("Prepare this one")))))) : null));
  }
  aiDraw();

  const aiBtn = h("button", { type: "button", class: "btn", id: "coachAiBtn", onClick: askAi }, t("🤖 Coach my answer"));
  // The live coach: Nadhem or Amal, the 3D coaches (remembered on this device).
  const liveLabel = () => t("🎙️ Practise aloud with {name}", { name: coachWho() });
  const liveBtn = h("button", { type: "button", class: "btn-ghost", id: "coachLiveBtn", onClick: () => startLive(root, p, q, rec, text()) }, liveLabel());
  const whoPick = h("select", { id: "coachWho", class: "input !py-1", onChange: (e) => { ls.set(WHO_KEY, e.target.value); liveBtn.textContent = liveLabel(); } },
    Object.keys(COACHES).map((n) => h("option", { value: n, selected: n === coachWho() }, n)));
  const readyBox = h("input", { type: "checkbox", id: "coachReady", checked: !!rec.ready, onChange: () => { rec.ready = readyBox.checked; save(); } });
  const del = q.kind === "own" ? h("button", { type: "button", class: "btn-ghost text-sm", onClick: () => {
    if (!confirm(t("Delete this question and your answer?"))) return;
    dropRec(q.id); ui.id = null; draw(root, p, list);
  } }, t("Delete this question")) : null;

  return h("div", { class: "grid gap-4", id: "coachEditor" },
    h("div", { class: "panel grid gap-3" },
      h("div", { class: "flex flex-wrap items-center gap-2" }, h("span", { class: "chip" }, KINDS()[q.kind]),
        q.course ? h("a", { href: `#/course/${q.course.id}`, class: "text-sm underline mute" }, q.course.name) : null, h("span", { class: "ml-auto" }, status)),
      h("h2", { class: "!mb-0 serif text-xl", id: "coachQuestion" }, q.q),
      q.why ? h("p", { class: "mute text-sm" }, h("b", {}, t("Why they ask: ")), q.why) : null,
      q.tips?.length ? h("ul", { class: "list-disc pl-5 mute text-sm" }, ...q.tips.map((x) => h("li", {}, x))) : null,
      h("fieldset", { class: "flex flex-wrap gap-2 items-center" }, h("legend", { class: "sr-only" }, t("How to write it")),
        radio("star", t("STAR boxes")), radio("free", t("Free answer"))),
      box,
      checks,
      h("div", { class: "flex flex-wrap items-center gap-2" }, aiBtn, liveBtn,
        h("label", { class: "text-sm flex items-center gap-1", for: "coachWho" }, t("with"), whoPick),
        h("label", { class: "text-sm flex items-center gap-1 ml-auto", for: "coachLevel" }, t("Level"), level)),
      msg,
      h("label", { class: "flex items-center gap-2 text-sm", for: "coachReady" }, readyBox, t("This answer is ready for the interview")),
      q.model ? h("details", { class: "text-sm" }, h("summary", { class: "cursor-pointer" }, t("See a model answer")), h("p", { class: "mt-2 whitespace-pre-wrap mute" }, q.model)) : null,
      del),
    aiBox);
}

/* ---------- live coaching with Nadhem or Amal ---------- */
function startLive(root, p, q, rec, draft) {
  const host = $("#coachEditor .panel") || root;
  $("#coachLive")?.remove();
  const ok = h("input", { type: "checkbox", class: "mt-1", id: "coachLiveOk" });
  const box = h("div", { class: "rounded-lg p-3 text-sm grid gap-2", id: "coachLive", style: "background:var(--bg);border:1px solid var(--accent)" });
  const go = h("button", { type: "button", class: "btn", disabled: true, id: "coachLiveGo", onClick: () => {
    box.replaceChildren(h("p", { class: "mute text-sm" }, t("Connecting…")));
    const media = navigator.mediaDevices.getUserMedia({ audio: AUDIO });
    Promise.all([media, import("./livecall.js")]).then(([stream, m]) => {
      const room = h("div", { class: "grid gap-4", id: "coachRoom" });
      root.replaceChildren(room);
      const who = coachWho(), c = COACHES[who];
      live = m.openLive(room, { p, opts: { level: ui.level }, stream, who, still: c.still, model: c.model,
        coach: { question: q.q, draft: draft.slice(0, 4000) },
        onDone: () => { live = null; renderCoach(); },
        onReport: (lines, reason) => { live = null; liveEnd(root, p, q, lines, reason, who); } });
      $("#h-coach")?.scrollIntoView({ block: "start" });
    }).catch((err) => {
      media.then((st) => st.getTracks().forEach((tr) => tr.stop())).catch(() => {});
      box.replaceChildren(h("p", { class: "text-sm", style: "color:var(--bad)" }, err?.name === "NotAllowedError"
        ? t("The browser blocked the microphone. Allow it in the site settings.") : t("The microphone could not start: {msg}", { msg: err?.message || err })));
    });
  } }, t("Start the live session"));
  ok.addEventListener("change", () => { go.disabled = !ok.checked; });
  box.append(h("label", { class: "flex items-start gap-2" }, ok,
      h("span", {}, t("I understand that during this live session my voice, this question and my written draft go to Google (Gemini) so {name} can understand me and coach me. {name}'s voice is generated by Gemini and the face is drawn in my browser: {name} is an AI coach. HelloKhedma does not record or store the call. I won't give personal data I wouldn't tell a recruiter.", { name: coachWho() }))),
    h("div", { class: "flex flex-wrap gap-2" }, go, h("button", { type: "button", class: "btn-ghost", onClick: () => box.remove() }, t("Cancel"))));
  host.append(box);
  ok.focus();
}
// The 3D coaches: picture, model and resting face, as in js/mock.js INTERVIEWERS.
const COACHES = {
  Nadhem: { still: "icons/interviewers/nadhem.webp", model: { url: "icons/interviewers/nadhem.glb", body: "M",
    baseline: { headRotateX: -0.2, eyeBlinkLeft: -0.1, eyeBlinkRight: -0.1, eyeLookUpLeft: 0, eyeLookUpRight: 0, eyeLookDownLeft: -0.3, eyeLookDownRight: -0.3 } } },
  Amal: { still: "icons/interviewers/amal.webp", model: { url: "icons/interviewers/amal.glb", body: "F" } },
};
const WHO_KEY = "hk.coachWho";
const coachWho = () => (COACHES[ls.get(WHO_KEY)] ? ls.get(WHO_KEY) : "Nadhem");

// The session ended after the learner spoke: what they said, to keep as their answer, and the transcript.
function liveEnd(root, p, q, lines, reason, who = "Nadhem") {
  const mine = lines.filter((l) => l.who === "candidate" && l.text).map((l) => l.text);
  const last = mine.reduce((a, b) => (b.split(/\s+/).length >= 20 ? b : a), mine[mine.length - 1] || "");
  const transcript = lines.filter((l) => l.text).map((l) => `${l.who === "candidate" ? t("You") : who}: ${l.text}`).join("\n\n");
  const pickBox = h("textarea", { id: "coachSaid", class: "input", rows: 8, maxlength: MAX.text });
  pickBox.value = last;
  root.replaceChildren(h("div", { class: "panel grid gap-3", id: "coachLiveEnd" },
    h("h2", { class: "!mb-0" }, t("Coaching session ended")),
    reason ? h("p", { class: "text-sm", style: "color:var(--warn)" }, reason) : null,
    h("p", { class: "mute text-sm" }, t("Here is your last full answer, as heard. Edit it, then keep it as your written answer to \"{q}\".", { q: q.q })),
    h("label", { for: "coachSaid", class: "text-sm font-medium" }, t("What you said")), pickBox,
    h("div", { class: "flex flex-wrap gap-2" },
      h("button", { type: "button", class: "btn", onClick: () => {
        const rec = getRec(q.id) || { q: q.q, kind: q.kind, path: p.id, star: {}, ready: false };
        const prev = rec.mode === "free" ? rec.text || "" : PARTS.map((k) => rec.star?.[k] || "").filter(Boolean).join("\n");
        putRec(q.id, { ...rec, q: q.q, kind: q.kind, path: p.id, prev, mode: "free", text: pickBox.value.trim() });
        ui.id = q.id; toast(t("Saved as your answer.")); renderCoach();
      } }, t("Use what I said as my answer")),
      h("button", { type: "button", class: "btn-ghost", onClick: () => { ui.id = q.id; renderCoach(); } }, t("Back to my answer"))),
    transcript ? h("details", { class: "text-sm rounded-lg p-3", style: "background:var(--soft)" },
      h("summary", { class: "cursor-pointer font-medium" }, t("Transcript")), h("p", { class: "mt-2 whitespace-pre-wrap" }, transcript)) : null));
}
