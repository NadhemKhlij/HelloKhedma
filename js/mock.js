// Mock interview (#/mock, from Interview prep): a video-call style interview room. An interviewer (Sarah: drawn portrait
// in icons/interviewers/, scripts/gen-avatars.mjs; Nadhem, since 2026-12-03 in place of the drawn Mehdi: a 3D avatar of
// HelloKhedma's founder, js/interviewer3d.js, its still picture as fallback; Amal, 2026-12-05, a second 3D interviewer
// built the same way from Amal's own avatar; the mouth moves per syllable or per mouth
// shape while the voice is heard: lips(), from the voice's start / word / end events) asks the questions
// aloud with the browser's own voices: its natural voice when it has one and "Natural voice" is on (owner's choice
// 2026-12-03: Edge's "Online (Natural)" voices, Chrome's Google voices; the browser sends the interviewer's lines, never
// the learner's voice, to its speech service; back to an installed voice if it fails), otherwise a voice installed on
// the device (chooseVoice, exported for the smoke test),
// the candidate answers by voice (turned into text on the device by js/speech.js, Whisper; the audio is never uploaded
// or kept) or by typing, and gets a report at the end.
// - Questions: content/interview/common.json (behavioral, "b-intro" first), content/interview/<path>.json (role, and the
//   path's own behavioral model answers, e.g. its "Tell me about yourself": catalog.js pathBehavioral) and the interview
//   questions of the path's courses (catalog.js), unseen ones first. Same files in French under fr/.
// - AI interviewer (signed-in users, after a notice once, "hk.mockOk"): explain-mistake function, mode "interview":
//   "start" (counts the interview, MOCK_DAILY_LIMIT a day; adapts the questions to a job offer when one is given),
//   "turn" after each answer (follow-up question, rephrasing or next) and "report" (scores 1-5 on structure, relevance,
//   evidence, clarity, feedback, a stronger version of each answer, overall verdict). Only text is sent: the answers,
//   the questions, the job offer if any, the role and level. If an AI call fails the interview goes on without AI.
// - Practice without AI (guests, or by choice): the same room, fixed questions, the report shows the model answers.
// - Delivery measures (js/mockdelivery.js: pace, filler words, hedging, I/we, numbers, length) are computed here.
// - Voice answers: "Check my microphone" on the set-up page (level meter, "I can hear you", the microphone's name; the
//   same microphone is then used by the room) and, the first time, the speech engine downloads before the first
//   question with its progress (or the learner types instead), so the words show while the learner speaks. The room
//   says when it hears the learner, when it transcribes, and when the microphone sends no sound.
// - Camera (optional): its picture only (no sound: the tile is muted and gets the video tracks alone) in the "you"
//   tile. Body language (js/bodylang.js, on the device: face visible, eye contact, smile, head movement, framing) is
//   measured while the learner answers; only the counts are kept (rec.body), shown in "How you looked on camera", in the
//   review and, as one line of text, in the AI report. Microphone and camera stop when the page is left.
// - "Record the interview to watch it again" (opt-in, js/mockrecord.js): the learner's microphone and camera are
//   recorded in this browser (IndexedDB, the last 2 interviews), with a chapter per question; the report plays it back.
// - Interview type (the "focus" setting: behavioral = HR screening, technical = technical interview, mixed = hiring
//   manager) and interviewer style (friendly | challenging): they choose the questions, the intro and the acknowledgements,
//   and go to the AI (type, style) for its follow-ups, answers and report (2026-12-03).
// - "Do you have any questions for us?" after the last question: up to 3 questions from the learner; the AI answers in
//   role (step "qa"), practice mode takes note; the report rates them (AI) or lists good questions (common.json "ask").
// - "↻ Try this question again" on each question of the report: a one-question room (last feedback shown), the new
//   answer kept under item.retries (newest 3) and scored by the AI (step "retry", compared with the first answer).
// - "🎙️ Practise" on an interview in the tracker (offerpick.js practiseFor / takePractice): the set-up opens on that job,
//   its offer text in the offer box; the record keeps the target ("title · company") and the card id (card: the prep page, js/prep.js, ticks "Rehearse").
// - The report starts with "Your review" (what went well, points to work on, weak spots); a practice interview can get
//   the AI review afterwards (signed in). The AI also returns the STAR parts of each answer (shown for behavioural ones).
//   "Your progress" on the set-up page (2+ interviews): score trend, criterion averages, weak spots that come back, the
//   courses behind weak technical answers. While the AI prepares its reply, the interviewer says "Mm-hmm." after 0.7 s.
// - "Ask me about my CV" (signed in, AI): the active CV's text goes with the start step only, for that interview only
//   (never remembered): the third opt-in case where CV text leaves the browser (CLAUDE.md, privacy policy).
// - Answer timer: a spoken answer turns the clock to the warning colour at 2 minutes ("time to wrap up"), then "finish
//   now" at 3; a typed one gets the same hint at 250 words. "⏱️ 60-second pitch" (set-up page): "Tell me about
//   yourself" alone with a 60 s countdown (a spoken answer stops 3 s after), no follow-ups, then the report with "Your
//   pitch" (time used); rec.mode "pitch", left out of "Your progress"; its retries keep the countdown.
// - Weak answers come back in "Review today" (roadmap #15, 2026-12-06): an AI-scored answer at srs.js WEAK_SCORE (3/5)
//   or below becomes a review card (question; feedback and stronger answer), kept in this browser ("hk.srs.mock"); a
//   retry scored STRONG_SCORE+ retires it. The report says how many and links to #/review/mock.
// - Live exercise (roadmap #14, 2026-12-18): a technical interview turns one question into a short exercise from the
//   path's courses that the browser checks itself (catalog.js courseTasks: runnable SQL, Python with hidden tests, an
//   Excel formula), drawn with the course runner (practice.js taskRunner, loaded then). The learner runs and checks it,
//   then "I'm done" (or skips it); the interviewer asks to walk through the solution, answered like any question (AI
//   follow-ups included). The item keeps task { course, index, code, solved, attempt, seconds }; the code goes into the
//   exchange (code: the language) so the AI report scores it with the explanation. The report shows the code, whether it
//   passed the check, the expected answer and the course; no "Try this question again" on it.
// - History: the last HISTORY interviews in this browser ("hk.mock"; answers included, never synced), settings in
// - Anna, live video (beta, signed-in users, owner's choice 2026-12-04): a third interviewer choice that opens a real-time
//   spoken call instead of this room (js/livecall.js: a Simli avatar speaking with Google's Gemini Live; live-interview
//   function, LIVE_LIMIT a day). A consent box each time (never remembered): the learner's voice goes live to Google and
//   Anna's voice to Simli. Uses the set-up page's path, level, type and style; not the pitch drill, the CV or the offer;
//   since 2026-12-04 her call ends on the usual report: the transcript cut into questions and answers (groupLive), kept
//   in the history (mode "live"), the AI review written from it (step "report"; after the AI notice).
// - Nadhem, live conversation (beta, signed-in users, 2026-12-04, owner: "Simli is not free"): with Nadhem chosen, the
//   "Live conversation" box opens the same live call without Simli (livecall.js who "Nadhem": his 3D face drawn here,
//   Gemini's voice played in the page; LIVE_3D_LIMIT a day). Its own consent box; same report (who "Nadhem").
//   "hk.mock.prefs". countFeature("mock") once a day. Smoke tests: practice mode with typed answers to the report (with
//   the learner's questions and a retry), the microphone check, the voice choice, the tracker's "Practise".
// - Set-up page layout (2026-12-04, from the owner's design mock-up): steps (Set-up · Interview · Report), a preview tile
//   (the chosen interviewer in a corner, the microphone level, "Preview my camera" on request: picture only, stopped at the
//   start or when the page is left), big tool buttons and switches (microphone check, voice, camera, interviewer's voice,
//   hands-free, record), the privacy note, then the numbered settings with a summary above the start button.
import { $, h, ls, toast, download } from "./lib.js";
import { t, tn, lang, LOCALE, fetchContent } from "./i18n.js";
import { sb } from "./supabase.js";
import { state, path } from "./state.js";
import { courseInterviewQuestions, courseTasks, taskCode, pathBehavioral } from "./catalog.js";
import { countFeature } from "./usage.js";
import { delivery, PACE } from "./mockdelivery.js";
import { voiceSupported, engineReady, loadEngine, openMic, onEngineProgress } from "./speech.js";
import { recentOffers, offerAsText, takePractice } from "./offerpick.js";
import { activeCv } from "./cvs.js";
import { loadFaceModel, watchFace, bodyChecks, bodyLine } from "./bodylang.js";
import { startRecording, saveRecording, loadRecording, deleteRecording } from "./mockrecord.js";
import { addMockCards, retireMockCard, mockCard, WEAK_SCORE, STRONG_SCORE } from "./srs.js";

const PREFS_KEY = "hk.mock.prefs", HISTORY_KEY = "hk.mock", NOTICE_KEY = "hk.mockOk", HISTORY = 10;
const AI_LIMIT = 3, LIVE_LIMIT = 2, LIVE_3D_LIMIT = 3, MAX_ANSWER = 4000, MAX_OFFER = 6000, MAX_CV = 8000, MAX_FOLLOWUPS = 2, MAX_TURNS = 4;
const WRAP_UP = 120, FINISH = 180, PITCH = 60, TYPED_WORDS = 250; // answer timer (s) and the typed equivalent (words)
const L = lang === "fr" ? "fr" : "en";
// The interviewers. Sarah: drawn portrait (icons/interviewers/sarah*.svg). Nadhem (owner's choice 2026-12-03, in place
// of the drawn Mehdi): a 3D avatar of HelloKhedma's founder (interviewer3d.js; model and resting head / eyes from the
// private repository 3D-AVATAR), with a still picture of it for the set-up page and as the fallback.
const INTERVIEWERS = {
  Sarah: { gender: "F", pic: "sarah" },
  // Anna (2026-12-04): the live video interviewer (js/livecall.js), signed-in users; a placeholder picture on the set-up page.
  Anna: { gender: "F", live: true, still: "icons/interviewers/anna.webp" },
  Nadhem: { gender: "M", still: "icons/interviewers/nadhem.webp",
    model: { url: "icons/interviewers/nadhem.glb", body: "M",
      baseline: { headRotateX: -0.2, eyeBlinkLeft: -0.1, eyeBlinkRight: -0.1, eyeLookUpLeft: 0, eyeLookUpRight: 0, eyeLookDownLeft: -0.3, eyeLookDownRight: -0.3 } } },
  // Amal (2026-12-05): a second 3D interviewer, Amal's own Avaturn avatar (T2 export with its mouth shapes, prepared by
  // scripts/prep-avatar.mjs; it rests looking straight ahead, no baseline needed). Everything Nadhem does, she does.
  Amal: { gender: "F", still: "icons/interviewers/amal.webp", model: { url: "icons/interviewers/amal.glb", body: "F" } },
};
// The 3D interviewers (Nadhem, Amal): a 3D face in the room and an optional live conversation.
const is3d = (name) => !!INTERVIEWERS[name]?.model;
// Interviews saved before 2026-12-03 name Mehdi: same voice, Nadhem's face.
// A live call: Anna always; a 3D interviewer when "Live conversation" is ticked (signed in).
const isLive = (o) => !!INTERVIEWERS[o.who]?.live || (is3d(o.who) && !!o.liveTalk);
const interviewerOf = (name) => (name === "Mehdi" ? "Nadhem" : INTERVIEWERS[name] ? name : "Sarah");
const isMale = (name) => INTERVIEWERS[interviewerOf(name)].gender === "M";
const AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const VIDEO = { facingMode: "user", width: { ideal: 640 } };
const ERRORS = {
  signed_out: "Sign in to use the AI interviewer.",
  limit: "Daily limit reached ({n} AI interviews a day). Try again tomorrow, or practise without AI.",
  not_configured: "The AI interviewer is not set up yet.",
  unreachable: "The AI service can't be reached (no connection, or not set up yet).",
  refusal: "The AI declined this request.",
  too_long: "This interview is too long for the AI.",
  busy: "The AI service is busy. Try again in a minute.",
};
const read = (k, d) => { try { return JSON.parse(ls.get(k) || "null") ?? d; } catch { return d; } };
const DEFAULTS = { who: "Sarah", length: 5, focus: "mixed", level: "junior", style: "friendly", answer: "voice", voiceOn: true,
  naturalVoice: true, handsFree: true, camera: false, ai: true };
const TYPE_OF = { behavioral: "hr", technical: "technical", mixed: "manager" }; // the AI's interview type for each "focus"
// Said instead of a question at the end ("Do you have any questions for us?" → "No, that's all"): no AI call.
const NO_QUESTION = /^\W*(no|non|nope|nothing|rien|aucune?|pas de questions?|no questions?|that'?s all|c'?est tout|i'?m good|ça ira|ca ira|non merci|no thanks?)\b/i;
const prefs = () => { const p = { ...DEFAULTS, ...read(PREFS_KEY, {}) }; p.who = interviewerOf(p.who); return p; };
const savePrefs = (p) => ls.set(PREFS_KEY, JSON.stringify(p));
const history = () => read(HISTORY_KEY, []);
function saveRecord(rec) {
  const rest = history().filter((r) => r.id !== rec.id);
  ls.set(HISTORY_KEY, JSON.stringify([rec, ...rest].slice(0, HISTORY)));
}

let S = null; // the running interview (room), or null
let live = null; // the live video call with Anna (js/livecall.js { stop }) or its end screen, or null
let content = null, contentPath = null;

/* ---------- content ---------- */
const getJson = (file) => fetchContent("content/interview/", file);
async function loadContent(pathId) {
  if (content && contentPath === pathId) return content;
  const [common, role, tech, tasks] = await Promise.all([getJson("common.json"), getJson(`${pathId}.json`).catch(() => ({ role: [] })),
    courseInterviewQuestions(pathId).catch(() => []), courseTasks(pathId).catch(() => [])]);
  content = { common: { ...common, behavioral: pathBehavioral(common, role, pathId) }, role: role.role || [], tech, tasks }; // the path's own model answers
  contentPath = pathId;
  return content;
}

const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
// Unseen questions first (ids asked in the saved interviews), in random order.
const pick = (list, n, seen) => [...shuffle(list.filter((q) => !seen.has(q.id))), ...shuffle(list.filter((q) => seen.has(q.id)))].slice(0, n);

function chooseQuestions(c, n, focus) {
  const seen = new Set(history().flatMap((r) => r.items.map((i) => i.id)));
  const opener = c.common.behavioral.find((q) => q.id === "b-intro");
  const behav = c.common.behavioral.filter((q) => !["b-intro", "b-salary"].includes(q.id));
  const role = c.role, tech = c.tech.length ? c.tech : c.role;
  const rest = n - (opener ? 1 : 0);
  let body;
  if (focus === "behavioral") body = pick(behav, rest, seen);
  else if (focus === "technical") {
    const r = pick(role, Math.ceil(rest / 2), seen), tq = pick(tech.filter((q) => !r.includes(q)), rest - r.length, seen);
    body = r.flatMap((q, i) => [q, tq[i]]).filter(Boolean);
    if (body.length < rest) body.push(...pick([...role, ...tech].filter((q) => !body.includes(q)), rest - body.length, seen));
  } else {
    const nb = Math.ceil(rest / 2), nt = rest >= 4 && c.tech.length ? 1 : 0, nr = rest - nb - nt;
    const b = pick(behav, nb, seen), r = pick(role, nr, seen), tq = nt ? pick(c.tech, nt, seen) : [];
    body = [];
    for (let i = 0; i < Math.max(b.length, r.length); i++) body.push(b[i], r[i]);
    body = [...body.filter(Boolean), ...tq];
  }
  const kind = (q) => (c.common.behavioral.includes(q) ? "behavioral" : c.role.includes(q) ? "role" : "tech");
  const list = [opener, ...body].filter(Boolean).slice(0, n).map((q) => ({ id: q.id, text: q.q, model: q.model || "", tips: q.tips || [], why: q.why || "", kind: kind(q), course: q.course || null, example: q.example || "" }));
  // A technical interview: one question (the one before last, or the last of a short one) becomes a live exercise.
  const task = focus === "technical" && list.length >= 3 ? pick(c.tasks || [], 1, seen)[0] : null;
  if (task) list[list.length >= 4 ? list.length - 2 : list.length - 1] = { id: task.id, text: task.q, model: "", tips: [], why: "", kind: "exercise",
    course: task.course, example: "", task: task.task };
  return list;
}

/* ---------- the interviewer: picture and voice ---------- */
// The interviewer's portrait: two pictures, the open mouth shown over the closed one while speaking (css/input.css).
function avatar(name) {
  const f = INTERVIEWERS[interviewerOf(name)];
  if (f.still) return h("span", { class: "mock-portrait", "aria-hidden": "true" }, h("img", { src: f.still, alt: "", class: "mock-face", decoding: "async" }));
  return h("span", { class: "mock-portrait", "aria-hidden": "true" },
    h("img", { src: `icons/interviewers/${f.pic}.svg`, alt: "", class: "mock-face", decoding: "async" }),
    h("img", { src: `icons/interviewers/${f.pic}-talk.svg`, alt: "", class: "mock-face mock-face-talk", decoding: "async" }));
}

const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
let voices = [];
const loadVoices = () => { voices = synth?.getVoices() || []; };
loadVoices();
synth?.addEventListener?.("voiceschanged", loadVoices);
// Voice names (Windows, Edge "Online (Natural)", macOS / iOS, Android, Chrome's Google voices), whole words only.
const FEMALE = /\b(samantha|victoria|karen|moira|tessa|serena|fiona|zira|hazel|susan|libby|sonia|maisie|amelie|amélie|audrey|aurelie|aurélie|marie|julie|hortense|denise|virginie|celine|céline|léa|lea|ava|emma|jenny|aria|michelle|ana|eloise|vivienne|coralie|brigitte|yvette|female|femme)\b/i;
const MALE = /\b(daniel|alex|fred|tom|oliver|arthur|george|david|mark|rishi|thomas|nicolas|paul|henri|claude|andrew|brian|guy|christopher|eric|roger|steffan|ryan|remy|rémy|alain|jerome|jérôme|yves|male|homme)\b/i;
const NATURAL = /natural|neural|premium|enhanced|google/i;
// The interviewer's voice: a natural voice first (an online voice of the browser when allowed, then installed voices named
// natural / premium / enhanced), then the interviewer's gender, then the main region (en-US, en-GB, fr-FR). Installed
// voices only when `natural` is false. Pure: voices = [{ name, lang, localService, default }].
export function chooseVoice(list, name, lang, natural) {
  const want = isMale(name) ? MALE : FEMALE, avoid = isMale(name) ? FEMALE : MALE;
  let best = null, top = -Infinity;
  for (const v of list) {
    if (!String(v.lang || "").toLowerCase().replace("_", "-").startsWith(lang) || (!natural && !v.localService)) continue;
    const score = (v.localService ? 0 : 100) + (NATURAL.test(v.name) ? 50 : 0) + (want.test(v.name) ? 10 : 0) - (avoid.test(v.name) ? 20 : 0)
      + (/^(en-us|en-gb|fr-fr)$/i.test(String(v.lang).replace("_", "-")) ? 2 : 0) + (v.default ? 1 : 0);
    if (score > top) { top = score; best = v; }
  }
  return best;
}
const pickVoice = (who, natural) => chooseVoice(voices, who, L, natural);
const hasNaturalVoice = () => voices.some((v) => !v.localService && String(v.lang || "").toLowerCase().startsWith(L));
let onVoices = null; // the set-up page's refresh when the browser's voice list arrives
synth?.addEventListener?.("voiceschanged", () => onVoices?.());

/* ---------- AI calls ---------- */
async function ai(body) {
  if (!sb) throw Object.assign(new Error("offline"), { code: "unreachable" });
  const { data, error } = await sb.functions.invoke("explain-mistake", { body: { mode: "interview", lang: L, ...body } });
  if (error) {
    let msg = error.message, code;
    try { const j = await error.context.json(); msg = j.error || msg; code = j.code; } catch { /* keep the message */ }
    if (error.context?.status === 404) code = "not_configured";
    if (error.name === "FunctionsFetchError") code = "unreachable";
    throw Object.assign(new Error(msg), { code });
  }
  return data;
}
const aiError = (err) => (ERRORS[err.code] ? t(ERRORS[err.code], { n: AI_LIMIT }) : t("The AI request failed: {msg}", { msg: err.message }));

/* ---------- entry point ---------- */
export async function renderMock() {
  countFeature("mock");
  if (S || live) return; // an interview is running: keep the room
  const root = $("#mockBody");
  const p = path();
  if (!p) { root.replaceChildren(h("p", { class: "panel" }, t("Choose a career path on the home page first."))); return; }
  root.replaceChildren(h("p", { class: "mute" }, t("Loading…")));
  try { await loadContent(p.id); } catch { root.replaceChildren(h("p", { class: "panel" }, t("Could not load the interview questions. Check your connection and try again."))); return; }
  renderSetup(root, p);
}

// Leaving the page stops the microphone, the camera and the voice.
// What was answered so far is saved (no AI report: it can be asked for from the history).
window.addEventListener("hashchange", () => {
  if (/^#\/mock\b/.test(location.hash)) return;
  closeTest();
  if (live) { live.stop(); live = null; }
  if (S) { S.ended = true; finish(S, true); }
});

// The microphone check of the set-up page ({ media, mic, stream, m, mon }); "Start" hands its microphone to the room.
let test = null, engineWatch = null;
// "Preview my camera" on the set-up page: the getUserMedia promise, and how the page puts the tile back.
let peek = null, stopPeekView = () => {};
function stopPeek() {
  if (!peek) return;
  const got = peek;
  peek = null;
  got.then((st) => st.getTracks().forEach((tr) => tr.stop())).catch(() => {});
  stopPeekView();
}
let target = null; // the job to practise for ("🎙️ Practise" in the tracker): { title, company, offer }
const targetName = (x) => [x.title, x.company].filter(Boolean).join(" · ");

// The microphone and camera of a room, asked inside the click (iPhone: the audio context and the first spoken word need
// a tap). The microphone checked on the set-up page goes on into the room (the room stops it at the end).
function acquire(opts) {
  if (opts.voiceOn && synth) { synth.cancel(); synth.speak(new SpeechSynthesisUtterance(" ")); }
  let media = null, mic = null, reused = null;
  if (opts.answer === "voice" && test?.m && test.stream?.getAudioTracks().some((tr) => tr.readyState === "live")) {
    const tt = test;
    test = null;
    tt.mon?.stop();
    reused = tt.stream;
    mic = Promise.resolve(tt.m);
    media = opts.camera
      ? navigator.mediaDevices.getUserMedia({ video: VIDEO }).then((v) => new MediaStream([...tt.stream.getAudioTracks(), ...v.getVideoTracks()]))
      : Promise.resolve(tt.stream);
    loadEngine().catch(() => {});
  } else {
    closeTest();
    if (opts.answer === "voice" || opts.camera) {
      media = navigator.mediaDevices.getUserMedia({ audio: opts.answer === "voice" ? AUDIO : false, video: opts.camera ? VIDEO : false });
      if (opts.answer === "voice") { mic = openMic(media); loadEngine().catch(() => {}); }
    }
  }
  return { media, mic, reused };
}
function release({ media, mic, reused }) {
  mic?.then((m) => m.close()).catch(() => {});
  media?.then((st) => st.getTracks().forEach((tr) => tr.stop())).catch(() => {});
  reused?.getTracks().forEach((tr) => tr.stop());
}
const mediaError = (err) => (err?.name === "NotAllowedError"
  ? t("The browser blocked the microphone or the camera. Allow it in the site settings, or choose typed answers without the camera.")
  : t("The microphone or camera could not start: {msg}", { msg: err?.message || err }));
function closeTest() {
  stopPeek();
  if (!test) return;
  const tt = test;
  test = null;
  tt.mon?.stop();
  Promise.resolve(tt.mic).then((m) => m?.close()).catch(() => {});
  Promise.resolve(tt.media).then((st) => st?.getTracks().forEach((tr) => tr.stop())).catch(() => {});
}

/* ---------- setup ---------- */
function renderSetup(root, p) {
  const pr = prefs();
  const signedIn = !!state.user;
  if (!signedIn && INTERVIEWERS[pr.who].live) pr.who = "Sarah"; // Anna needs an account
  const canVoice = voiceSupported();
  if (!canVoice) pr.answer = "type";
  const radio = (name, value, label, extra = {}) => h("label", { class: "mock-option" },
    h("input", { type: "radio", name, value, checked: String(pr[name]) === String(value), ...extra }), h("span", {}, label));
  const check = (name, label, extra = {}) => h("label", { class: "flex items-start gap-2 text-sm" },
    h("input", { type: "checkbox", name, checked: !!pr[name], class: "mt-1", ...extra }), h("span", {}, label));
  const group = (title, ...kids) => h("fieldset", { class: "grid gap-2" }, h("legend", { class: "font-semibold text-sm mb-1" }, title), h("div", { class: "flex flex-wrap gap-2" }, ...kids));

  const cv = signedIn ? activeCv() : null; // "Ask me about my CV" (opt-in, each interview)
  // "🎙️ Practise" from the tracker: the job to prepare for (read once; kept for this set-up page).
  target = takePractice() || target;
  const offers = recentOffers(p.id).slice(0, 20);
  const offerBox = h("textarea", { class: "input w-full text-sm", rows: 4, maxlength: MAX_OFFER, id: "mockOffer",
    placeholder: t("Paste the job offer you are preparing for (optional): the AI interviewer adapts its questions to it.") });
  const offerPick = offers.length ? h("select", { class: "input text-sm", "aria-label": t("Use an offer you saw on the Offers page"),
    onChange: (e) => { const o = offers[Number(e.target.value)]; if (o) offerBox.value = offerAsText(o).slice(0, MAX_OFFER); } },
    h("option", { value: "" }, t("Use an offer you saw on the Offers page…")),
    offers.map((o, i) => h("option", { value: i }, [o.title, o.company].filter(Boolean).join(" · ")))) : null;

  closeTest();
  const engineNote = h("p", { class: "mute text-xs", id: "mockEngineNote" });
  let loading = null; // download progress of the speech engine (0..1) once it started
  const meter = h("span", { class: "mock-meter", "aria-hidden": "true" }, h("span"));
  const micStatus = h("p", { class: "text-sm", "aria-live": "polite" });
  const micLabel = h("span", {}, t("🎙️ Check my microphone"));
  const micBtn = h("button", { type: "button", class: "mock-tool", onClick: () => checkMic() }, micLabel);
  const micBox = h("div", { class: "contents" }, micBtn);
  const meterBox = h("div", { class: "mock-level" }, meter, h("span", { "aria-hidden": "true" }, t("Microphone")));
  const showEngineNote = (voiceChosen) => {
    micBox.hidden = !canVoice || !voiceChosen;
    meterBox.hidden = micBox.hidden;
    engineNote.textContent = !canVoice ? t("Voice answers need a recent browser with microphone access: answers are typed on this one.")
      : !voiceChosen ? "" : engineReady() ? t("Speech engine ready.")
      : loading != null ? t("Downloading the speech engine: {pct}% (about 100 MB, only the first time). It runs on your device: your voice is never uploaded.", { pct: Math.round(loading * 100) })
      : t("The first time, your browser downloads the speech engine from HelloKhedma (about 100 MB, kept for next time). It runs on your device: your voice is never uploaded.");
  };
  showEngineNote(pr.answer === "voice");
  engineWatch?.();
  engineWatch = onEngineProgress((v) => { loading = v; if (engineNote.isConnected) showEngineNote(!micBox.hidden); });

  // Microphone check: level meter and "I can hear you" (nothing transcribed); starts the speech engine's download.
  function checkMic() {
    micStatus.style.color = "";
    micStatus.textContent = t("Say a few words…");
    meter.style.setProperty("--level", "0");
    if (!test) {
      const media = navigator.mediaDevices.getUserMedia({ audio: AUDIO });
      test = { media, mic: openMic(media) };
      loadEngine().catch(() => {});
    }
    const tt = test;
    Promise.all([tt.media, tt.mic]).then(([stream, m]) => {
      if (test !== tt) return;
      tt.stream = stream; tt.m = m;
      tt.mon?.stop();
      const name = stream.getAudioTracks()[0]?.label || t("this microphone");
      let heard = false;
      const timer = setTimeout(() => {
        if (heard || test !== tt) return;
        micStatus.style.color = "var(--warn)";
        micStatus.textContent = t("I can't hear you through {name}. Choose another microphone in the browser (the microphone icon in the address bar) or in your computer's sound settings, then check again.", { name });
      }, 8000);
      tt.mon = m.monitor({
        onLevel: (v) => meter.style.setProperty("--level", v.toFixed(2)),
        onHeard: () => {
          heard = true; clearTimeout(timer);
          micStatus.style.color = "var(--ok)";
          micStatus.textContent = t("✓ I can hear you ({name}).", { name });
        },
      });
      micLabel.textContent = t("Check again");
    }).catch((err) => {
      if (test === tt) closeTest();
      micStatus.style.color = "var(--bad)";
      micStatus.textContent = err?.name === "NotAllowedError"
        ? t("The browser blocked the microphone. Allow it in the site settings (the icon in the address bar), then check again.")
        : t("The microphone could not start: {msg}", { msg: err?.message || err });
    });
  }

  const talkBox = signedIn ? h("label", { class: "flex items-start gap-2 text-sm", id: "mockTalkBox" },
    h("input", { type: "checkbox", name: "liveTalk", class: "mt-1", checked: !!pr.liveTalk }),
    h("span", { id: "mockTalkText" })) : null;
  // Its text names the chosen 3D interviewer (sync below).
  const talkText = (who) => t("🎙️ Live conversation with {name} (beta): talk naturally and get answers in real time, with a 3D face. Your voice goes live to Google (Gemini). 10 minutes, up to {n} a day.", { name: who, n: LIVE_3D_LIMIT });
  const naturalBox = check("naturalVoice", t("Natural voice from your browser when it has one (your browser sends the interviewer's lines, never your voice, to its speech service: Microsoft for Edge, Google for Chrome)"));
  const syncNatural = () => { naturalBox.hidden = !hasNaturalVoice(); };
  syncNatural();
  onVoices = () => { if (naturalBox.isConnected) syncNatural(); };
  // "Hear the voice": a short line in the chosen interviewer's voice, with the current setting.
  function hearVoice() {
    const f = new FormData(form), who = f.get("who") || "Sarah";
    if (INTERVIEWERS[who]?.live) { toast(t("Anna's voice is heard in the live call: it comes from Google's Gemini, not from your browser.")); return; }
    const voice = pickVoice(who, !!f.get("naturalVoice") && hasNaturalVoice());
    if (!voice) { toast(t("No voice is available in this browser: the questions will show as text.")); return; }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(t("Hi, I'm {name}. I'll be your interviewer today. Take your time with each answer.", { name: who }));
    u.voice = voice; u.lang = voice.lang;
    synth.speak(u);
  }

  const aiNote = h("p", { class: "mute text-xs" }, signedIn
    ? t("The AI interviewer asks follow-up questions like a recruiter and writes a full report: scores, feedback and a stronger version of each answer. Up to {n} AI interviews a day.", { n: AI_LIMIT })
    : t("Sign in to get the AI interviewer (follow-up questions and a full report). Without signing in you can practise with fixed questions and model answers."));
  const msg = h("div", { "aria-live": "polite" });
  const liveNote = h("p", { class: "mute text-xs", id: "mockLiveNote" }, signedIn
    ? t("Anna (beta) talks with you live, like a video call: you speak, she answers and asks follow-up questions, then gives spoken feedback. Your voice goes live to Google (Gemini) and her video is made by Simli. 10 minutes, up to {n} live interviews a day. The settings below that apply: interview type, style and level.", { n: LIVE_LIMIT })
    : t("Sign in to talk live with Anna, our video interviewer (beta)."));
  // Anna is a video call: "Show my camera" is ticked when she is chosen (owner, 2026-12-04), until the learner changes it.
  let camTouched = false;
  // Keeps the page in step with the form: Anna's note, the camera, the interviewer in the corner of the preview, the
  // camera's state, the option notes, the speech engine note and the summary above the start button.
  const sync = () => {
    const f = new FormData(form), who = f.get("who") || "Sarah", live = !!INTERVIEWERS[who]?.live;
    liveNote.hidden = signedIn && !live;
    if (talkBox) { talkBox.hidden = !is3d(who); if (is3d(who)) talkBox.querySelector("#mockTalkText").textContent = talkText(who); }
    const cam = form.elements.camera;
    if (cam && !cam.disabled && !camTouched) cam.checked = live || !!pr.camera;
    pip.replaceChildren(h("span", { class: "mock-person-pic" }, avatar(who)), h("span", {}, who));
    const camOn = !!cam?.checked;
    youChip.textContent = f.get("answer") === "voice" && canVoice ? t("🎙️ Speak") : t("⌨️ Type");
    if (!peek) camOff.replaceChildren(h("span", { class: "text-3xl", "aria-hidden": "true" }, camOn ? "📷" : "🚫"),
      h("b", {}, camOn ? t("Camera on for the interview") : t("Camera off")),
      camOn ? h("button", { type: "button", class: "btn-ghost text-sm", onClick: () => peekCamera() }, t("Preview my camera"))
        : h("span", { class: "text-sm mute" }, t("You can do the interview with your voice only, or by typing.")));
    for (const [name, id] of [["camera", "mockHintCamera"], ["handsFree", "mockHintHandsFree"], ["record", "mockHintRecord"]]) {
      const li = form.querySelector(`#${id}`);
      if (li) li.hidden = !f.get(name);
    }
    showEngineNote(f.get("answer") === "voice");
    const taskNote = form.querySelector("#mockTaskNote");
    if (taskNote) taskNote.hidden = f.get("focus") !== "technical";
    const type = { behavioral: t("HR screening"), technical: t("Technical interview"), mixed: t("Hiring manager") }[f.get("focus")] || "";
    const level = { junior: t("Junior"), mid: t("Mid-level"), senior: t("Senior") }[f.get("level")] || "";
    summary.textContent = live ? t("Live video interview with {name} · 10 min", { name: who })
      : t("{type} · {level} · {n} questions with {name}", { type, level, n: f.get("length") || 5, name: who });
  };
  // "Preview my camera": the picture only, in the preview tile; stopped at the start, when the camera is unticked or the
  // page is left (stopPeek).
  function peekCamera() {
    stopPeek();
    const got = navigator.mediaDevices.getUserMedia({ video: VIDEO });
    peek = got;
    got.then((st) => {
      if (peek !== got) { st.getTracks().forEach((tr) => tr.stop()); return; }
      peekVideo.srcObject = st; peekVideo.hidden = false; camOff.hidden = true;
      peekVideo.play?.().catch(() => {});
    }).catch((err) => {
      if (peek === got) peek = null;
      toast(err?.name === "NotAllowedError" ? t("The browser blocked the camera. Allow it in the site settings (the icon in the address bar).")
        : t("The camera could not start: {msg}", { msg: err?.message || err }));
    });
  }
  stopPeekView = () => { peekVideo.srcObject = null; peekVideo.hidden = true; camOff.hidden = false; if (form.isConnected) sync(); };
  const pip = h("div", { class: "mock-pip", "aria-hidden": "true" });
  const camOff = h("div", { class: "mock-peek-off" });
  const peekVideo = h("video", { class: "mock-peek", muted: true, playsinline: true, autoplay: true, hidden: true });
  peekVideo.muted = true;
  const youChip = h("span", { class: "mock-tag" });
  const tile = h("div", { class: "mock-preview" }, peekVideo, camOff,
    h("div", { class: "mock-tags" }, h("span", { class: "mock-tag" }, t("You")), youChip), pip, meterBox);
  const hint = (id, text) => h("li", { id, hidden: true }, text);
  const hints = h("ul", { class: "mock-hints" },
    hint("mockHintCamera", t("Show my camera, like a video call: eye contact, smile and posture are measured on your device (no picture is kept or sent)")),
    hint("mockHintHandsFree", t("Hands-free: stop recording when I pause for a few seconds")),
    hint("mockHintRecord", t("Record the interview to watch it again (your microphone and camera, kept in this browser only, never uploaded; the last 2 interviews)")));
  const tool = (name, icon, label, extra = {}) => h("label", { class: "mock-tool" },
    h("span", { class: "mock-tool-icon", "aria-hidden": "true" }, icon), h("span", {}, label),
    h("input", { type: "checkbox", name, checked: !!pr[name], class: "mock-switch", ...extra }));
  const num = (n) => h("span", { class: "mock-num", "aria-hidden": "true" }, n);
  const section = (n, title, ...kids) => h("fieldset", { class: "mock-sec" }, h("legend", {}, num(n), title), ...kids);
  const pill = (name, value, label, extra = {}) => h("label", { class: "mock-pill" },
    h("input", { type: "radio", name, value, checked: String(pr[name]) === String(value), ...extra }), h("span", {}, label));
  const card = (name, value, label, sub, extra = {}, pre = null) => h("label", { class: "mock-choice" },
    h("input", { type: "radio", name, value, checked: String(pr[name]) === String(value), ...extra }),
    pre, h("span", { class: "font-medium" }, label), sub ? h("span", { class: "mute text-xs" }, sub) : null);
  const bars = (n) => h("span", { class: "mock-bars", "aria-hidden": "true" }, [1, 2, 3].map((i) => h("span", { "data-on": i <= n ? "1" : null })));
  const TONE = { Sarah: t("Drawn portrait"), Nadhem: t("3D"), Amal: t("3D"), Anna: t("🎥 Live video · beta") };
  const summary = h("p", { class: "mock-summary", "aria-live": "polite" });

  const form = h("form", { class: "grid gap-5", onSubmit: (e) => { e.preventDefault(); start(); },
    onChange: (e) => { if (e.target.name === "camera") { camTouched = true; if (!e.target.checked) stopPeek(); } sync(); } },
    h("ol", { class: "mock-steps", "aria-label": t("Steps") },
      h("li", { "aria-current": "step" }, h("span", { "aria-hidden": "true" }, "1"), t("Set-up")),
      h("li", {}, h("span", { "aria-hidden": "true" }, "2"), t("The interview")),
      h("li", {}, h("span", { "aria-hidden": "true" }, "3"), t("Your report"))),
    h("div", { class: "grid gap-1" },
      h("h2", { class: "serif !mb-0 mock-hello" }, t("Ready when you are.")),
      h("p", { class: "mute text-sm" }, t("{path} · questions recruiters ask for this role", { path: p.name }), " · ",
        t("Check your microphone, choose your interviewer and practise without pressure, as often as you like."))),
    target ? h("div", { class: "flex flex-wrap items-center gap-2 rounded-lg p-3 text-sm", style: "background:var(--soft)", id: "mockTarget" },
      h("span", {}, "🎯 ", t("Practising for: {job}", { job: targetName(target) })),
      h("button", { type: "button", class: "underline mute text-xs ml-auto", onClick: () => { target = null; renderSetup(root, p); } }, t("Not for this job"))) : null,
    h("div", { class: "mock-setup" },
      h("div", { class: "mock-left" },
        tile,
        h("div", { class: "mock-tools", role: "group", "aria-label": t("Microphone, camera and sound") },
          micBox,
          synth ? h("button", { type: "button", class: "mock-tool", onClick: () => hearVoice() }, h("span", {}, t("▶ Hear the voice"))) : null,
          tool("camera", "📷", t("Camera"), { disabled: !navigator.mediaDevices?.getUserMedia, "aria-describedby": "mockHintCamera" }),
          tool("voiceOn", "🗣️", t("Interviewer's voice")),
          tool("handsFree", "✋", t("Hands-free"), { "aria-describedby": "mockHintHandsFree" }),
          tool("record", "⏺️", t("Record"), { disabled: !window.MediaRecorder, "aria-describedby": "mockHintRecord" })),
        micStatus,
        engineNote,
        hints,
        h("p", { class: "mock-privacy" }, h("span", { "aria-hidden": "true" }, "🔒"),
          h("span", {}, t("Your microphone and camera stay on this device: speech is turned into text in your browser, and a recording, if you choose one, is kept in this browser only. With the AI interviewer, only the text of your answers is sent. Anna (live video) is the exception: her notice comes before the call.")))),
      h("div", { class: "panel mock-settings" },
        h("h3", { class: "font-semibold" }, t("Settings")),
        section("1", t("Your interviewer"),
          h("div", { class: "mock-people" }, Object.keys(INTERVIEWERS).map((who) => h("label", { class: "mock-person" },
            h("input", { type: "radio", name: "who", value: who, checked: pr.who === who, disabled: !!INTERVIEWERS[who].live && !signedIn }),
            h("span", { class: "mock-person-pic" }, avatar(who)), h("span", { class: "font-medium" }, who),
            h("span", { class: "mute text-xs" }, TONE[who])))),
          liveNote),
        section("2", t("AI or practice"),
          h("div", { class: "mock-duo" },
            card("ai", "true", t("🤖 AI interviewer"), t("Follow-up questions and a full report"), { disabled: !signedIn }),
            card("ai", "false", t("📋 Practice without AI"), t("Fixed questions and model answers"))),
          aiNote),
        section("3", t("Interview type"),
          h("div", { class: "flex flex-wrap gap-2" }, pill("focus", "behavioral", t("HR screening")), pill("focus", "technical", t("Technical interview")),
            pill("focus", "mixed", t("Hiring manager"))),
          content?.tasks?.length ? h("p", { id: "mockTaskNote", class: "mute text-sm", hidden: pr.focus !== "technical" },
            "🧪 ", t("A technical interview includes a short live exercise ({kinds}), checked in your browser.",
              { kinds: [...new Set(content.tasks.map((x) => ({ sql: "SQL", python: "Python", excel: "Excel" })[taskCode(x.task)]))].join(", ") })) : null,
          h("fieldset", { class: "grid gap-2" }, h("legend", { class: "text-sm font-medium mb-1" }, t("Interviewer style")),
            h("div", { class: "flex flex-wrap gap-2" }, pill("style", "friendly", t("😊 Friendly")), pill("style", "challenging", t("🧐 Challenging"))))),
        section("4", t("Level"),
          h("div", { class: "mock-trio" },
            card("level", "junior", t("Junior"), t("0-2 years"), {}, bars(1)),
            card("level", "mid", t("Mid-level"), t("2-5 years"), {}, bars(2)),
            card("level", "senior", t("Senior"), t("5+ years"), {}, bars(3)))),
        section("5", t("Length"),
          h("div", { class: "mock-seg" },
            [[3, "10"], [5, "20"], [7, "30"]].map(([n, min]) => h("label", {},
              h("input", { type: "radio", name: "length", value: n, checked: Number(pr.length) === n,
                "aria-label": t("{n} questions · about {min} min", { n, min }) }),
              h("span", { class: "font-medium", "aria-hidden": "true" }, t("{n} questions", { n })), h("span", { class: "text-xs mute", "aria-hidden": "true" }, t("about {min} min", { min })))))),
        section("6", t("How you answer"),
          h("div", { class: "mock-seg" },
            h("label", {}, h("input", { type: "radio", name: "answer", value: "voice", checked: pr.answer === "voice", disabled: !canVoice }), h("span", { class: "font-medium" }, t("🎙️ Speak"))),
            h("label", {}, h("input", { type: "radio", name: "answer", value: "type", checked: pr.answer !== "voice" }), h("span", { class: "font-medium" }, t("⌨️ Type"))))),
        h("div", { class: "grid gap-2" },
          talkBox,
          naturalBox,
          signedIn && cv?.text?.trim() ? h("label", { class: "flex items-start gap-2 text-sm", id: "mockCvBox" },
            h("input", { type: "checkbox", name: "useCv", class: "mt-1" }),
            h("span", {}, t("Ask me about my CV (AI interviewer): the text of your CV “{name}” is sent to Claude, Anthropic's AI, for this interview only, to ask about your own experience. HelloKhedma does not store it.", { name: cv.name || t("My CV") }))) : null,
          signedIn ? h("details", { class: "grid gap-2" }, h("summary", { class: "cursor-pointer text-sm font-medium" }, t("Prepare for a specific job offer (AI interviewer)")),
            h("div", { class: "grid gap-2 mt-2" }, offerPick, offerBox)) : null),
        h("div", { class: "mock-go" },
          summary,
          h("button", { type: "submit", class: "btn mock-cta", id: "mockStart" }, "▶ ", t("Start the interview")),
          !signedIn ? h("button", { type: "button", class: "btn-ghost", onClick: () => $("#authOpen")?.click() }, t("Sign in")) : null,
          h("p", { class: "mute text-xs text-center" }, t("Find a quiet place. You can end the interview at any time.")),
          h("div", { class: "rounded-lg p-3 grid gap-2 text-sm", style: "background:var(--soft)", id: "mockPitchBox" },
            h("p", {}, h("b", {}, t("⏱️ 60-second pitch")), " · ", t("Practise “Tell me about yourself” in one minute, with the settings above: who you are, what you have done, what you want next.")),
            h("button", { type: "button", class: "btn-ghost justify-self-start", id: "mockPitchStart", onClick: () => start(true) }, t("Start the pitch drill"))),
          msg))));
  if (!signedIn) form.querySelector('input[name="ai"][value="false"]').checked = true;
  sync();
  if (target) { // the job from the tracker: its offer in the offer box, the AI interviewer when signed in
    offerBox.value = String(target.offer || "").slice(0, MAX_OFFER);
    form.querySelector("details")?.setAttribute("open", "");
    if (signedIn) form.querySelector('input[name="ai"][value="true"]').checked = true;
  }

  function read() {
    const f = new FormData(form);
    return { who: f.get("who") || "Sarah", ai: signedIn && f.get("ai") !== "false", length: Number(f.get("length")) || 5,
      focus: f.get("focus") || "mixed", level: f.get("level") || "junior", style: f.get("style") === "challenging" ? "challenging" : "friendly",
      answer: canVoice && f.get("answer") === "voice" ? "voice" : "type",
      voiceOn: !!f.get("voiceOn"), naturalVoice: !!f.get("naturalVoice"), handsFree: !!f.get("handsFree"), camera: !!f.get("camera"),
      record: !!f.get("record"), useCv: signedIn && f.get("ai") !== "false" && !!f.get("useCv"), liveTalk: signedIn && !!f.get("liveTalk") };
  }

  // Anna, or a 3D interviewer live: a consent box each time (never remembered), then the call opens with the microphone asked in
  // the click.
  function startLive(opts) {
    const who = is3d(opts.who) ? opts.who : "Anna", face = INTERVIEWERS[who];
    const ok = h("input", { type: "checkbox", class: "mt-1", id: "mockLiveOk" });
    const go = h("button", { type: "button", class: "btn", disabled: true, id: "mockLiveGo", onClick: () => {
      msg.replaceChildren(h("p", { class: "mute text-sm" }, t("Connecting…")));
      closeTest();
      const mic = navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, ...AUDIO } });
      // "Show my camera": asked in the same click; if it is refused, the call goes on without it.
      const media = !opts.camera ? mic : mic.then((a) => navigator.mediaDevices.getUserMedia({ video: VIDEO })
        .then((v) => new MediaStream([...a.getAudioTracks(), ...v.getVideoTracks()]), () => a));
      Promise.all([media, import("./livecall.js")]).then(([stream, m]) => {
        live = m.openLive(root, { p, opts, stream, who, still: face.still, model: face.model || null, onDone: () => { live = null; renderMock(); },
          onReport: (lines, reason) => { live = null; liveReport(root, p, opts, lines, reason); } });
        $("#h-mock")?.scrollIntoView({ block: "start" });
      }).catch((err) => {
        media.then((st) => st.getTracks().forEach((tr) => tr.stop())).catch(() => {});
        msg.replaceChildren(h("p", { class: "text-sm", style: "color:var(--bad)" }, err?.name ? mediaError(err) : t("Something went wrong.")));
      });
    } }, t("Start the live interview"));
    ok.addEventListener("change", () => { go.disabled = !ok.checked; });
    msg.replaceChildren(h("div", { class: "rounded-lg p-3 text-sm grid gap-2", style: "background:var(--bg);border:1px solid var(--accent)", id: "mockLiveConsent" },
      h("label", { class: "flex items-start gap-2" }, ok,
        h("span", {}, who !== "Anna"
          ? t("I understand that during this live conversation my voice is streamed to Google (Gemini) to understand me and answer. {name}'s voice is generated by Gemini and the face is drawn in my browser: {name} is an AI interviewer. HelloKhedma does not record or store the call. I won't give personal data I wouldn't tell a recruiter.", { name: who })
          : t("I understand that during this live interview my voice is streamed to Google (Gemini) to understand me and answer, and that Anna's voice goes to Simli, which makes her video. Anna is an AI-generated interviewer. HelloKhedma does not record or store the call. I won't give personal data I wouldn't tell a recruiter."))),
      h("div", { class: "flex flex-wrap gap-2" }, go,
        h("button", { type: "button", class: "btn-ghost", onClick: () => msg.replaceChildren() }, t("Cancel")))));
  }

  function start(pitch = false) {
    const opts = read();
    if (INTERVIEWERS[opts.who]?.live || (isLive(opts) && !pitch)) {
      if (pitch) { msg.replaceChildren(h("p", { class: "text-sm", style: "color:var(--bad)" }, t("The 60-second pitch drill runs with Sarah, Nadhem or Amal, without the live call."))); return; }
      savePrefs({ ...prefs(), who: opts.who, length: opts.length, focus: opts.focus, level: opts.level, style: opts.style, liveTalk: opts.liveTalk });
      startLive(opts);
      return;
    }
    const { useCv, ...keep } = opts; // the CV box is never remembered: ticked for one interview at a time
    savePrefs({ ...keep, ai: opts.ai || pr.ai });
    const offer = signedIn && opts.ai ? offerBox.value.trim().slice(0, MAX_OFFER) : "";
    if (opts.ai && ls.get(NOTICE_KEY) !== "1") {
      msg.replaceChildren(h("div", { class: "rounded-lg p-3 text-sm grid gap-2", style: "background:var(--bg);border:1px solid var(--accent)" },
        h("p", {}, t("Your answers as text, the questions and the job offer you added will be sent to Claude, Anthropic's AI, to ask follow-up questions and write your report. HelloKhedma does not store them. Your voice and your camera never leave your device: speech is turned into text in your browser. Do not give personal data you would not tell a recruiter. Up to {n} AI interviews a day.", { n: AI_LIMIT })),
        h("div", { class: "flex flex-wrap gap-2" },
          h("button", { type: "button", class: "btn", onClick: () => { ls.set(NOTICE_KEY, "1"); msg.replaceChildren(); launch(opts, offer, pitch); } }, t("I understand, start")),
          h("button", { type: "button", class: "btn-ghost", onClick: () => msg.replaceChildren() }, t("Cancel")))));
      return;
    }
    launch(opts, offer, pitch);
  }

  // Runs inside the click: the microphone, the audio context and the first spoken word need a tap on iPhone.
  function launch(opts, offer, pitch = false) {
    const intro = content.common.behavioral.find((x) => x.id === "b-intro");
    const questions = !pitch ? chooseQuestions(content, opts.length, opts.focus)
      : intro ? [{ id: intro.id, text: intro.q, model: intro.model || "", tips: intro.tips || [], why: intro.why || "", kind: "behavioral", course: null, example: intro.example || "" }] : [];
    if (!questions.length) { msg.replaceChildren(h("p", { class: "text-sm", style: "color:var(--bad)" }, t("No questions for this path yet."))); return; }
    stopPeek();
    const got = acquire(opts);
    $("#mockStart").disabled = true;
    $("#mockPitchStart").disabled = true;
    msg.replaceChildren(h("p", { class: "mute text-sm" }, t("Connecting…")));
    const job = target ? targetName(target) : "", jobCard = target?.card || ""; // the tracker card (prep page, js/prep.js)
    Promise.all([got.media, got.mic]).then(([stream, m]) => {
      target = null;
      openRoom(p, opts, questions, offer, stream, m, { target: job, card: jobCard, pitch, cv: !pitch && opts.useCv ? String(cv?.text || "").slice(0, MAX_CV) : "" });
    }).catch((err) => {
      $("#mockStart").disabled = false;
      $("#mockPitchStart").disabled = false;
      release(got);
      msg.replaceChildren(h("p", { class: "text-sm", style: "color:var(--bad)" }, mediaError(err)));
    });
  }

  const past = history();
  const full = past.filter((r) => r.mode !== "pitch"); // pitch drills are not interviews: left out of the progress
  root.replaceChildren(form, full.length >= 2 ? progressPanel(full) : "", past.length ? historyPanel(root, p, past) : "");
}

// "Your progress" (2 interviews or more, this browser): the overall score of each AI-reviewed interview (bars, oldest
// first, hover for the date; a table for screen readers), the average per criterion, and the weak spots that come back:
// delivery checks failed in half the interviews or more, STAR parts often missing, and the courses behind weak
// technical answers.
function progressPanel(past) {
  const old = [...past].reverse(); // oldest first
  const scored = old.filter((r) => r.report?.answers?.length);
  const date = (r) => new Date(r.at).toLocaleDateString(LOCALE, { day: "numeric", month: "short" });
  const parts = [];
  if (scored.length) {
    const scores = scored.map((r) => overallScore(r.report)), last = scores[scores.length - 1], delta = last - scores[0];
    parts.push(h("div", { class: "flex flex-wrap items-end gap-4" },
      h("div", {}, h("p", { class: "text-3xl font-semibold leading-none" }, String(last), h("span", { class: "mute text-sm font-normal" }, " /100")),
        h("p", { class: "mute text-xs mt-1" }, scored.length < 2 ? t("Your last AI-reviewed interview")
          : delta > 0 ? t("+{n} since your first AI-reviewed interview", { n: delta }) : delta < 0 ? t("{n} since your first AI-reviewed interview", { n: delta })
          : t("The same as your first AI-reviewed interview"))),
      h("div", { class: "mock-trend flex-1 min-w-[10rem]", role: "img", "aria-label": t("Score of each AI-reviewed interview: {list}", { list: scored.map((r, i) => `${date(r)} ${scores[i]}`).join(", ") }) },
        scored.map((r, i) => h("span", { style: `height:${Math.max(4, scores[i])}%`, title: `${date(r)} · ${scores[i]}/100`, "data-tip": `${date(r)} · ${scores[i]}/100` })))));
    const recent = scored.slice(-5);
    parts.push(h("div", { class: "grid grid-cols-2 sm:grid-cols-4 gap-2" }, CRITERIA.map(([k]) => {
      const v = avg(recent.flatMap((r) => r.report.answers.map((a) => Number(a[k]) || 1)));
      return h("div", { class: "text-xs" },
        h("div", { class: "flex justify-between" }, h("span", {}, criterionLabel(k)), h("b", {}, `${v.toFixed(1)}/5`)),
        h("div", { class: "mock-bar", role: "img", "aria-label": t("{label}: {n} out of 5", { label: criterionLabel(k), n: v.toFixed(1) }) }, h("span", { style: `width:${v * 20}%` })));
    })));
  }
  // Weak spots that come back.
  const recurring = [];
  const lastFive = past.slice(0, 5);
  const counts = {};
  for (const r of lastFive) for (const c of deliveryOf(r).checks) if (c.level !== "ok") counts[c.id] = (counts[c.id] || 0) + 1;
  const TIPS = { pace: t("Your pace was off"), pauses: t("Long pauses mid-answer"), fillers: t("Many filler words"), hedges: t("Hedging (“I think”, “maybe”)"),
    ownership: t("“We” more than “I”"), numbers: t("Too few numbers or results"), length: t("Answers too short or too long") };
  for (const [id, n] of Object.entries(counts).sort((a, b) => b[1] - a[1])) {
    if (n >= 2 && n * 2 >= lastFive.length) recurring.push(t("{what}: in {n} of your last {m} interviews", { what: TIPS[id] || id, n, m: lastFive.length }));
  }
  const stories = scored.flatMap((r) => r.report.answers.map((a, i) => [a.star, r.items[i]])).filter(([st, it]) => st && it && (it.kind === "behavioral" || st.applies)).map(([st]) => st);
  for (const [k, label] of STAR()) {
    const missing = stories.filter((st) => !st[k]).length;
    if (stories.length >= 2 && missing * 2 >= stories.length) recurring.push(t("{part} missing in {a} of {b} stories", { part: label, a: missing, b: stories.length }));
  }
  const names = Object.fromEntries((content?.tech || []).filter((q) => q.course).map((q) => [q.course.id, q.course.name]));
  const courses = new Map();
  for (const r of scored) r.items.forEach((it, i) => {
    const c = courseOf(it), a = r.report.answers[i];
    if (c && a && answerScore(a) < 3) courses.set(c.id, c.name || names[c.id] || c.id);
  });
  return h("div", { class: "panel grid gap-4", id: "mockProgress" },
    h("h2", { class: "!mb-0" }, t("Your progress")),
    ...parts,
    !scored.length ? h("p", { class: "mute text-sm" }, t("Scores show here once an interview has an AI review.")) : null,
    h("div", { class: "grid gap-1" },
      h("h3", { class: "font-semibold text-sm" }, t("Weak spots that come back")),
      recurring.length ? h("ul", { class: "list-disc pl-5 text-sm grid gap-1" }, recurring.map((x) => h("li", {}, x)))
        : h("p", { class: "mute text-sm" }, t("Nothing comes back from one interview to the next."))),
    courses.size ? h("div", { class: "grid gap-1" },
      h("h3", { class: "font-semibold text-sm" }, t("Revise the topics of your weak technical answers")),
      h("ul", { class: "text-sm grid gap-1" }, [...courses].slice(0, 4).map(([id, name]) => h("li", {}, "📘 ",
        h("a", { href: `#/course/${id}`, class: "underline", style: "color:var(--accent-ink)" }, name))))) : null);
}

function historyPanel(root, p, past) {
  return h("div", { class: "panel grid gap-3" },
    h("h2", { class: "!mb-0" }, t("Your past interviews")),
    h("ul", { class: "grid gap-2" }, past.map((r) => h("li", { class: "flex flex-wrap items-center gap-2 text-sm" },
      h("span", {}, new Date(r.at).toLocaleDateString(LOCALE, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })),
      h("span", { class: "chip" }, r.pathName),
      r.target ? h("span", { class: "mute" }, `🎯 ${r.target}`) : null,
      h("span", { class: "mute" }, r.mode === "pitch" ? t("60-second pitch") : r.ai ? t("AI interviewer") : t("Practice")),
      r.report ? h("b", {}, t("{n}/100", { n: overallScore(r.report) })) : null,
      h("button", { type: "button", class: "btn-ghost !py-1 ml-auto", onClick: () => renderReport(root, r) }, t("Open the report"))))),
    h("p", { class: "mute text-xs flex flex-wrap items-center gap-2" }, t("Kept in this browser only (last {n} interviews).", { n: HISTORY }),
      h("button", { type: "button", class: "underline", onClick: () => { ls.del(HISTORY_KEY); renderSetup(root, p); } }, t("Delete them"))));
}

/* ---------- the room ---------- */
const acks = (style) => (style === "challenging" ? [t("Okay."), t("Noted."), t("All right."), t("Understood.")]
  : [t("Thank you."), t("Okay, thank you."), t("Thanks, that's clear."), t("All right, thank you.")]);
// What every AI step gets about the interview.
const aiCtx = (run) => ({ interviewer: run.opts.who, role: run.p.name, level: run.opts.level, offer: run.offer,
  type: TYPE_OF[run.opts.focus] || "manager", style: run.opts.style || "friendly" });

// extra: { target: "title · company", card: tracker card id, retry: { rec, index }, note: "last time's feedback" }
function openRoom(p, opts, questions, offer, stream, mic, extra = {}) {
  const root = $("#mockBody");
  const me = state.user?.email?.[0]?.toUpperCase() || t("You").slice(0, 1);
  const them = h("div", { class: "mock-tile mock-them", "data-state": "idle" },
    avatar(opts.who),
    h("span", { class: "mock-name" }, opts.who, h("span", { class: "mute" }, ` · ${t("Interviewer")}`)),
    h("span", { class: "mock-dots", "aria-hidden": "true" }, h("span"), h("span"), h("span")));
  // The camera tile shows the picture only: it gets the video tracks alone, and is muted through the property (a
  // "muted" attribute set from script does not mute a video), or it plays the microphone back = echo (owner, 2026-12-03).
  const video = stream?.getVideoTracks().length ? h("video", { autoplay: true, playsinline: true, class: "mock-video" }) : null;
  if (video) { video.muted = true; video.volume = 0; video.srcObject = new MediaStream(stream.getVideoTracks()); }
  const meTile = h("div", { class: "mock-tile mock-me" }, video || h("span", { class: "mock-initial", "aria-hidden": "true" }, me),
    h("span", { class: "mock-name" }, t("You")));
  const status = h("p", { class: "mock-status", role: "status" });
  const caption = h("p", { class: "mock-caption", "aria-live": "polite" });
  const answerArea = h("div", { class: "grid gap-2" });
  const progress = h("span", { class: "chip" });
  const timer = h("span", { class: "mute text-sm tabular-nums", "aria-hidden": "true" });
  const controls = h("div", { class: "flex flex-wrap items-center gap-2" });
  const timeHint = h("p", { class: "text-sm", style: "color:var(--warn)", "aria-live": "polite" });
  const endBtn = h("button", { type: "button", class: "btn-ghost", onClick: () => endInterview() }, t("End the interview"));
  const muteBtn = h("button", { type: "button", class: "btn-ghost", "aria-pressed": String(!opts.voiceOn), onClick: () => {
    opts.voiceOn = !opts.voiceOn; muteBtn.setAttribute("aria-pressed", String(!opts.voiceOn));
    muteBtn.textContent = opts.voiceOn ? t("🔊 Voice on") : t("🔇 Voice off");
    if (!opts.voiceOn) synth?.cancel();
  } }, opts.voiceOn ? t("🔊 Voice on") : t("🔇 Voice off"));
  root.replaceChildren(h("div", { class: "mock-room grid gap-3" },
    h("div", { class: "flex flex-wrap items-center gap-2" }, progress, timer, h("span", { class: "ml-auto flex flex-wrap gap-2" }, muteBtn, endBtn)),
    h("div", { class: "mock-stage" }, them, meTile),
    extra.note ? h("details", { class: "text-sm rounded-lg p-3", style: "background:var(--soft)", open: true },
      h("summary", { class: "cursor-pointer font-medium" }, t("What to improve this time")), h("p", { class: "mt-2 whitespace-pre-wrap" }, extra.note)) : null,
    status, caption, answerArea, controls, timeHint));
  $("#h-mock").scrollIntoView({ block: "start" });

  S = { p, opts, questions, offer, stream, mic, them, meTile, status, caption, answerArea, controls, progress, timer, timeHint, pitch: !!extra.pitch,
    items: [], ended: false, pending: null, listener: null, tick: null, ai: opts.ai, voice: opts.answer === "voice",
    id: Date.now(), notes: [], target: extra.target || "", card: extra.card || "", retry: extra.retry || null, qa: null, cv: extra.cv || "",
    answering: false, face: null, recorder: null };
  const run = S;
  // Nadhem in 3D (interviewer3d.js): the still picture stays until the model is ready, and when it cannot run.
  const model = INTERVIEWERS[interviewerOf(opts.who)].model;
  if (model) {
    const stage = h("div", { class: "mock-3d", "aria-hidden": "true" });
    them.prepend(stage);
    import("./interviewer3d.js").then((m) => m.mount3d(stage, model, L)).then((face) => {
      if (!face) { stage.remove(); return; }
      if (S !== run || run.ended) { face.stop(); return; }
      run.face3d = face;
      them.classList.add("mock-them-3d");
    }).catch(() => stage.remove());
  }
  if (video && !extra.retry) loadFaceModel().then((ok) => { if (ok && S === run && !run.ended) run.face = watchFace(video, () => run.answering); });
  if (opts.record && !extra.retry) {
    run.recorder = startRecording(stream);
    if (!run.recorder) toast(t("Nothing to record: turn on the microphone (spoken answers) or the camera."));
  }
  conduct().catch((err) => { console.error(err); toast(t("Something went wrong.")); stopRoom(); renderMock(); });
}

function setState(st, text = "") {
  if (!S) return;
  S.them.dataset.state = st;
  S.status.textContent = text;
}

function stopRoom() {
  if (!S) return;
  S.ended = true;
  S.face?.stop();
  S.face3d?.stop();
  S.recorder?.stop();
  clearInterval(S.tick);
  synth?.cancel();
  S.listener?.stop();
  S.mic?.close();
  S.stream?.getTracks().forEach((tr) => tr.stop());
  S.pending?.(null);
  S = null;
}

// Lip sync (2026-12-03, owner: "Mehdi is moving his mouth not in sync with the talk"): the mouth used to blink at a fixed
// pace from the moment the text was given to the browser, before the voice was heard and through the pauses. Now it
// moves only while a sentence is heard (the utterance's start / end events), opening once per syllable of the word being
// said: word events (onboundary) when the voice gives them, otherwise the syllables of the sentence at the voice's pace.
// syllables(word) is pure (tested). No voice, or reduced motion: the mouth stays closed.
export const syllables = (word) => Math.max(1, (String(word).toLowerCase().match(/[aeiouyàâäéèêëîïôöûùüœæ]+/g) || []).length
  - (/[^aeiouy]e$/i.test(word) && String(word).length > 3 ? 1 : 0));
const SYLLABLE_MS = 200, OPEN_MS = 115;
const stillFace = () => matchMedia?.("(prefers-reduced-motion: reduce)").matches;
function lips(run, text) {
  let timers = [];
  const mouth = (open) => { if (S === run) run.them.dataset.mouth = open ? "open" : ""; };
  const clear = () => { timers.forEach(clearTimeout); timers = []; };
  const flap = (word, at) => {
    for (let i = 0; i < syllables(word); i++, at += SYLLABLE_MS) timers.push(setTimeout(() => mouth(true), at), setTimeout(() => mouth(false), at + OPEN_MS));
    return at;
  };
  return {
    start() { // the voice is heard: the sentence's rhythm, replaced by word events if the voice sends them
      if (run.face3d) { run.face3d.start(text); return; } // Nadhem in 3D: mouth shapes per word (interviewer3d.js)
      if (stillFace()) return;
      let at = 0;
      for (const w of text.split(/\s+/).filter(Boolean)) at = flap(w, at) + (/[.!?…]$/.test(w) ? 320 : /[,;:]$/.test(w) ? 200 : 30);
    },
    word(i, len) {
      if (run.face3d) { run.face3d.word(i, len); return; }
      if (stillFace()) return;
      clear(); // word events replace the sentence's rhythm
      flap(text.slice(i, len ? i + len : undefined).match(/^\S+/)?.[0] || "a", 0);
    },
    end() { clear(); mouth(false); run.face3d?.end(); },
  };
}

// The interviewer speaks (caption always; voice when on and a local voice exists). Long texts are said sentence by
// sentence (some browsers stop a long utterance after ~15 s).
// keepCaption: a short aside ("Mm-hmm.") that leaves the question on screen.
function speak(text, { keepCaption = false } = {}) {
  if (!S || !text) return Promise.resolve();
  const run = S;
  setState("speaking", t("{name} is speaking…", { name: S.opts.who }));
  if (!keepCaption) S.caption.textContent = text;
  const voice = S.opts.voiceOn && synth ? pickVoice(S.opts.who, S.opts.naturalVoice && !run.installedOnly) : null;
  if (!voice) return new Promise((ok) => setTimeout(ok, 600)).then(() => { if (S === run) setState("idle"); });
  synth.cancel();
  const parts = text.match(/[^.!?…]+[.!?…]*\s*/g) || [text];
  return new Promise((resolve) => {
    let left = parts.length, done = false;
    // Also when the voice never says it has finished (some online voices): the guard closes the 3D mouth too.
    const end = () => { if (done) return; done = true; clearTimeout(guard); run.face3d?.end(); if (S === run) { run.them.dataset.mouth = ""; setState("idle"); } resolve(); };
    const guard = setTimeout(end, 4000 + text.split(/\s+/).length * 600);
    for (const part of parts) {
      const u = new SpeechSynthesisUtterance(part.trim()), mouth = lips(run, part.trim());
      u.voice = voice; u.lang = voice.lang; u.rate = 1;
      u.pitch = voice.localService && isMale(S.opts.who) && !MALE.test(voice.name) ? 0.8 : 1;
      u.onstart = () => mouth.start();
      u.onboundary = (e) => { if (e.name !== "sentence") mouth.word(e.charIndex, e.charLength); };
      u.onend = () => { mouth.end(); if (--left <= 0) end(); };
      u.onerror = (e) => {
        mouth.end();
        // An online voice that fails (offline, service down): the rest of the interview uses an installed voice.
        if (!voice.localService && !done && !["interrupted", "canceled"].includes(e.error)) {
          done = true; clearTimeout(guard); run.installedOnly = true; synth.cancel();
          if (S === run) speak(text).then(resolve); else resolve();
          return;
        }
        if (--left <= 0) end();
      };
      synth.speak(u);
    }
    run.cancelSpeech = end;
  });
}

// While the AI prepares its reply: when it takes more than 0.7 s, the interviewer says a short "Mm-hmm." (a real
// interviewer does not stay silent), then the reply. Voice on only; the aside never repeats twice in a row.
const fillers = (style) => (style === "challenging" ? [t("Mm."), t("Okay."), t("Right.")] : [t("Mm-hmm."), t("I see."), t("Okay."), t("Right.")]);
async function withBackchannel(run, call) {
  let aside = null;
  const timer = setTimeout(() => {
    if (S !== run || run.ended || !run.opts.voiceOn || !synth || !pickVoice(run.opts.who, run.opts.naturalVoice && !run.installedOnly)) return;
    const list = fillers(run.opts.style).filter((x) => x !== run.lastFiller);
    run.lastFiller = list[Math.floor(Math.random() * list.length)];
    aside = speak(run.lastFiller, { keepCaption: true }).then(() => { if (S === run && !run.ended) setState("thinking", t("{name} is thinking…", { name: run.opts.who })); });
  }, 700);
  try { return await call; } finally { clearTimeout(timer); if (aside) await aside; }
}

// The answer's clock. limit (pitch): a countdown, "10 seconds left", "Time's up". Otherwise the time spent; a spoken answer
// gets "time to wrap up" at WRAP_UP and "finish now" at FINISH (typed answers: a word count hint in typeAnswer).
const clock = (x) => `${Math.floor(x / 60)}:${String(x % 60).padStart(2, "0")}`;
function startTimer(limit = 0) {
  clearInterval(S.tick);
  const run = S, t0 = Date.now();
  const show = () => {
    if (S !== run) return;
    const s = Math.floor((Date.now() - t0) / 1000);
    if (limit) {
      const left = limit - s;
      run.timer.textContent = clock(Math.max(0, left));
      run.timer.style.color = left <= 10 ? "var(--warn)" : "";
      run.timeHint.textContent = !run.answering ? "" : left <= 0 ? t("Time's up: finish your sentence.")
        : left <= 10 ? t("10 seconds left: end on what you want next.") : "";
      return;
    }
    run.timer.textContent = clock(s);
    const spoken = run.answering && !!run.listener;
    run.timer.style.color = spoken && s >= WRAP_UP ? "var(--warn)" : "";
    if (spoken || !run.answering) run.timeHint.textContent = !spoken ? "" : s >= FINISH ? t("3 minutes: finish now, long answers lose the recruiter.")
      : s >= WRAP_UP ? t("2 minutes: time to wrap up with the result.") : "";
  };
  show();
  run.tick = setInterval(show, 500);
}

// One answer: by voice (with "Type instead") or typed. Resolves to { text, seconds, pauses, voice } or null (ended).
// The first time, the speech engine (about 100 MB) finishes downloading before the first question, with its progress:
// listening starts once speech can be turned into text, so the words show while the learner speaks. The learner can
// type instead of waiting; if the engine cannot start, the answers are typed.
async function prepareSpeech(run) {
  const show = (v) => {
    if (S === run && run.voice && !engineReady()) setState("thinking", t("Preparing speech recognition on your device… {pct}% (about 100 MB, only the first time)", { pct: Math.round(v * 100) }));
  };
  show(0);
  const off = onEngineProgress(show);
  let skip;
  const skipped = new Promise((resolve) => { skip = resolve; });
  run.controls.replaceChildren(h("button", { type: "button", class: "btn-ghost", onClick: () => { run.voice = false; skip(); } }, t("Type my answers instead")));
  await Promise.race([skipped, loadEngine().catch((err) => {
    if (S !== run) return;
    run.voice = false;
    run.notes.push("voice-failed");
    toast(t("Speech recognition could not start in this browser ({msg}). Type your answers instead.", { msg: String(err?.message || err).slice(0, 120) }));
  })]);
  off();
  if (S === run) run.controls.replaceChildren();
}

// extra.skipLabel: the skip button's text ("I have no questions" at the end).
function getAnswer(byVoice, extra = {}) {
  return new Promise((resolve) => {
    const run = S;
    const done = (v) => { run.answering = false; resolve(v); }; // body language is measured while answering only
    run.answering = true;
    S.pending = done;
    run.timeHint.textContent = "";
    startTimer(extra.limit || 0);
    if (byVoice && S.mic) listenAnswer(run, done, extra);
    else typeAnswer(run, done, extra);
  });
}

function typeAnswer(run, resolve, extra = {}) {
  setState("listening", t("Type your answer, then send it."));
  const box = h("textarea", { class: "input w-full", rows: 6, maxlength: MAX_ANSWER, id: "mockAnswer", "aria-label": t("Your answer") });
  const t0 = Date.now();
  const send = () => {
    const text = box.value.trim();
    if (!text) { box.focus(); return; }
    run.answerArea.replaceChildren();
    resolve({ text, seconds: (Date.now() - t0) / 1000, pauses: 0, voice: false });
  };
  box.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } });
  // The typed equivalent of the answer timer: about 140 words a minute spoken.
  const most = extra.limit ? Math.round((extra.limit / 60) * 140) : TYPED_WORDS;
  box.addEventListener("input", () => {
    const n = (box.value.match(/[\p{L}\p{N}'’-]+/gu) || []).length;
    if (!extra.limit) run.timeHint.textContent = n > most ? t("About {n} words: time to wrap up with the result.", { n }) : "";
    else if (n > most) run.timeHint.textContent = t("About {n} words: more than a minute spoken.", { n });
  });
  run.answerArea.replaceChildren(box);
  run.controls.replaceChildren(
    h("button", { type: "button", class: "btn", onClick: send }, t("Send my answer")),
    h("button", { type: "button", class: "btn-ghost", onClick: () => { run.answerArea.replaceChildren(); resolve({ text: "", seconds: 0, pauses: 0, voice: false, skipped: true }); } }, extra.skipLabel || t("Skip this question")),
    h("span", { class: "mute text-xs" }, t("Ctrl + Enter to send")));
  box.focus({ preventScroll: true });
}

function listenAnswer(run, resolve, extra = {}) {
  const live = h("p", { class: "mock-live", "aria-live": "off" });
  const hint = h("p", { class: "mute text-xs", "aria-live": "polite" });
  const meter = h("span", { class: "mock-meter", "aria-hidden": "true" }, h("span"));
  const track = run.stream?.getAudioTracks()[0];
  const name = track?.label || t("your microphone");
  const level = run.meTile; // its ring follows the microphone level (--level, css/input.css), like the meter
  run.answerArea.replaceChildren(live, h("div", { class: "flex flex-wrap items-center gap-2 mute text-xs" }, meter, h("span", {}, t("Microphone: {name}", { name }))), hint);
  setState("listening", engineReady() ? t("Listening… answer when you are ready.")
    : t("Listening… The speech engine is still loading: your answer will be transcribed as soon as it is ready."));
  let finished = false, frames = 0;
  // No sound at all from the microphone (muted by the system, or another device chosen): say so.
  const silentCheck = setTimeout(() => {
    if (finished || S !== run || run.listener !== listener || frames > 0 && !track?.muted) return;
    hint.textContent = t("No sound comes from {name}. Choose another microphone in the browser (the microphone icon in the address bar) or in your computer's sound settings, or type your answer.", { name });
  }, 5000);
  const listener = run.mic.listen({
    lang: L, autoStop: run.opts.handsFree,
    onLevel: (v) => { frames++; level.style.setProperty("--level", v.toFixed(2)); meter.style.setProperty("--level", v.toFixed(2)); },
    onHeard: () => { if (S === run && !finished) { run.status.textContent = run.opts.handsFree ? t("I'm hearing you… pause a few seconds when you have finished.") : t("I'm hearing you… press Done answering when you have finished."); } },
    onText: (text) => { live.textContent = text; },
    onPause: (ms) => { hint.textContent = ms == null ? "" : t("Finishing in {s} s… keep talking to go on.", { s: Math.ceil(ms / 1000) }); },
    onNoSpeech: (quiet) => {
      hint.textContent = quiet ? t("I can hear you only faintly: speak a little closer to the microphone, then press Done answering.")
        : t("I can't hear you yet. Check that the right microphone is on, or type your answer.");
    },
    onStop: () => { clearTimeout(silentCheck); if (S === run && !finished) setState("thinking", t("Transcribing your answer…")); },
  });
  run.listener = listener;
  // The pitch's minute: the answer stops 3 s after it, so the last sentence can end.
  const limitStop = extra.limit ? setTimeout(() => { if (!finished && run.listener === listener) listener.stop(); }, (extra.limit + 3) * 1000) : null;
  const doneBtn = h("button", { type: "button", class: "btn", onClick: () => listener.stop() }, t("Done answering"));
  run.controls.replaceChildren(doneBtn,
    h("button", { type: "button", class: "btn-ghost", onClick: () => { finished = true; listener.stop(); live.textContent = ""; listenAnswer(run, resolve, extra); } }, t("Start the answer again")),
    h("button", { type: "button", class: "btn-ghost", onClick: () => { finished = true; listener.stop(); typeAnswer(run, resolve, extra); } }, t("Type instead")),
    extra.skipLabel ? h("button", { type: "button", class: "btn-ghost", onClick: () => { finished = true; listener.stop(); run.answerArea.replaceChildren();
      resolve({ text: "", seconds: 0, pauses: 0, voice: true, skipped: true }); } }, extra.skipLabel) : ""); // "" not null: replaceChildren would print "null"
  listener.done.then((r) => {
    clearTimeout(silentCheck);
    clearTimeout(limitStop);
    level.style.setProperty("--level", "0");
    if (finished || S !== run || run.ended) return;
    run.listener = null;
    if (r.error && !r.text) {
      run.notes.push("voice-failed");
      toast(t("Your answer could not be turned into text on this device. Type it instead."));
      run.voice = false;
      typeAnswer(run, resolve, extra);
      return;
    }
    if (!r.text) {
      setState("idle");
      hint.textContent = t("I didn't catch anything. Try again, or type your answer.");
      run.controls.replaceChildren(
        h("button", { type: "button", class: "btn", onClick: () => listenAnswer(run, resolve, extra) }, t("Answer again")),
        h("button", { type: "button", class: "btn-ghost", onClick: () => typeAnswer(run, resolve, extra) }, t("Type instead")));
      return;
    }
    run.answerArea.replaceChildren();
    resolve({ text: r.text.slice(0, MAX_ANSWER), seconds: Math.round(r.seconds), pauses: r.pauses, voice: true });
  });
}

// The interview: greeting, each question with the AI's follow-ups, closing words, then the report.
async function conduct() {
  const run = S, { opts, p } = S;
  if (run.retry) return conductRetry(run);
  if (run.pitch) return conductPitch(run);
  const n = S.questions.length;
  const level = { junior: t("junior"), mid: t("mid-level"), senior: t("senior") }[opts.level];
  if (S.ai) {
    setState("thinking", t("{name} is joining…", { name: opts.who }));
    try {
      const r = await ai({ step: "start", ...aiCtx(run), questions: S.questions.map((q) => q.text), ...(run.cv ? { cv: run.cv } : {}) });
      if (run.cv) run.notes.push("cv");
      run.cv = ""; // sent once, for the questions; not kept
      if (S !== run) return;
      (r.questions || []).forEach((q, i) => { if (S.questions[i] && q.changed && !S.questions[i].task) { S.questions[i] = { ...S.questions[i], text: q.text, model: "", tips: [], changed: true }; } });
    } catch (err) {
      if (S !== run) return;
      S.ai = false;
      S.notes.push("ai-off");
      toast(aiError(err));
    }
  }
  const v = { level, role: p.name, n };
  const intro = [t("Hi, I'm {name}. Thanks for your time today.", { name: opts.who }),
    opts.focus === "behavioral" ? t("This is a first HR interview for a {level} {role} position, with {n} questions.", v)
      : opts.focus === "technical" ? t("This is a technical interview for a {level} {role} position, with {n} questions.", v)
      : t("This is an interview with the hiring manager for a {level} {role} position, with {n} questions.", v),
    S.ai ? t("I may ask you to go deeper on some answers.") : "",
    opts.style === "challenging" ? t("I'll challenge your answers, as a demanding recruiter would.") : "",
    t("Answer as you would in a real interview. Let's start.")].filter(Boolean).join(" ");
  await speak(intro);
  if (S === run && S.voice && !engineReady()) await prepareSpeech(run);
  let ack = "";
  for (let i = 0; i < n; i++) {
    if (!S || S !== run || S.ended) return;
    const q = S.questions[i];
    S.progress.textContent = t("Question {i} of {n}", { i: i + 1, n });
    const item = { id: q.id, kind: q.kind, course: q.course || null, question: q.text, model: q.model, tips: q.tips, why: q.why, example: q.example || "", changed: !!q.changed,
      exchange: [{ who: "interviewer", text: q.text }], answers: [] };
    S.items.push(item); // kept even if the interview ends during this question
    run.recorder?.mark(t("Question {i}", { i: i + 1 }));
    const lead = i === n - 1 && n > 1 ? t("Last question.") : "";
    if (q.task) {
      await speak([ack, lead, t("Let's do a short exercise. The task is on your screen: take a few minutes, run and check your answer, then tell me when you're done.")].filter(Boolean).join(" "));
      if (S !== run || run.ended) return;
      const done = await liveTask(run, q);
      if (!done || S !== run || run.ended) return;
      const parts = q.id.split(":");
      item.task = { course: q.course?.id || parts[1], index: Number(parts[2]), code: taskCode(q.task), solved: done.solved, attempt: done.attempt, seconds: Math.round(done.seconds), answer: q.task.answer };
      const label = { sql: "SQL", python: "Python", excel: "Excel" }[item.task.code];
      item.exchange.push({ who: "candidate", code: item.task.code, attempt: done.attempt,
        text: done.attempt ? `[${label} ${done.solved ? "passes the check" : "does not pass the check yet"}, ${Math.round(done.seconds / 60)} min]\n${done.attempt}` : "" });
      if (!done.attempt) { item.answers.push({ text: "", seconds: 0, pauses: 0, voice: false, skipped: true }); ack = acks(opts.style)[i % 4]; continue; }
      const walk = done.solved ? t("Nice, it passes. Walk me through your solution: how did you approach it?")
        : t("Thanks. It doesn't pass the check yet: walk me through your approach, and what you would try next.");
      item.exchange.push({ who: "interviewer", text: walk });
      await speak(walk);
    } else await speak([ack, lead, q.text].filter(Boolean).join(" "));
    // The exercise already used two lines of the exchange (the code, "walk me through"): one follow-up at most, so the
    // exchange stays within the function's limit (9 lines).
    let followupsLeft = q.task ? 1 : MAX_FOLLOWUPS, turns = q.task ? 1 : 0;
    ack = "";
    for (;;) {
      if (S !== run || run.ended) return;
      const ans = await getAnswer(S.voice);
      if (!ans || S !== run || run.ended) return;
      item.exchange.push({ who: "candidate", text: ans.skipped ? "" : ans.text });
      item.answers.push(ans);
      if (ans.skipped || !S.ai) break;
      setState("thinking", t("{name} is thinking…", { name: opts.who }));
      S.controls.replaceChildren();
      let r;
      try {
        r = await withBackchannel(run, ai({ step: "turn", ...aiCtx(run), questions: S.questions.map((x) => x.text), index: i, exchange: item.exchange, followupsLeft }));
      } catch (err) {
        if (S !== run) return;
        if (["signed_out", "limit", "not_configured", "unreachable"].includes(err.code)) { S.ai = false; S.notes.push("ai-off"); toast(aiError(err)); }
        r = { action: "next", say: "" };
      }
      if (S !== run || run.ended) return;
      turns++;
      if ((r.action === "followup" && followupsLeft > 0 || r.action === "clarify") && r.say && turns < MAX_TURNS) {
        if (r.action === "followup") followupsLeft--;
        item.exchange.push({ who: "interviewer", text: r.say });
        await speak(r.say);
        continue;
      }
      ack = r.say || "";
      break;
    }
    if (!ack) ack = acks(opts.style)[i % 4];
  }
  if (S !== run) return;
  const asked = await candidateQuestions(run, ack);
  if (S !== run || run.ended) return;
  await speak(asked ? t("Thank you for your questions. That's the end of the interview. I'm preparing your feedback.")
    : t("That's the end of the interview. Thank you! I'm preparing your feedback."));
  finish(run);
}

// The live exercise of a technical interview: the task and the course's runner in the room. Resolves to
// { attempt, solved, seconds } on "I'm done" (attempt "" when skipped), or null when the interview ends meanwhile.
function liveTask(run, q) {
  return new Promise((resolve) => {
    let solved = false;
    const t0 = Date.now();
    run.pending = () => resolve(null); // the room's end resolves it
    setState("listening", t("Your exercise: run and check it, then press “I'm done”."));
    startTimer(0);
    const slot = h("div", { class: "grid gap-2" }, h("p", { class: "mute text-sm" }, t("Loading the exercise…")));
    run.answerArea.replaceChildren(h("div", { class: "panel !shadow-none grid gap-3", "data-mock-task": taskCode(q.task) },
      h("p", { class: "text-xs mute" }, "🧪 ", t("Live exercise"), q.course?.name ? ` · ${q.course.name}` : ""),
      h("p", { class: "font-medium whitespace-pre-wrap" }, q.text), slot));
    import("./practice.js").then(({ taskRunner }) => {
      if (S !== run || run.ended) return;
      slot.replaceChildren(taskRunner(q.task, () => { solved = true; }));
      slot.querySelector("textarea, input")?.focus({ preventScroll: true });
    }).catch(() => slot.replaceChildren(h("p", { class: "text-sm", style: "color:var(--bad)" }, t("This exercise could not load. Check your connection, or skip it."))));
    const end = (skip) => {
      const attempt = skip ? "" : String(slot.querySelector("textarea, input")?.value || "").trim().slice(0, MAX_ANSWER);
      if (!skip && !attempt) { slot.querySelector("textarea, input")?.focus(); return; }
      run.pending = null;
      run.answerArea.replaceChildren(); run.controls.replaceChildren();
      resolve({ attempt, solved: !skip && solved, seconds: (Date.now() - t0) / 1000 });
    };
    run.controls.replaceChildren(
      h("button", { type: "button", class: "btn", onClick: () => end(false) }, t("I'm done")),
      h("button", { type: "button", class: "btn-ghost", onClick: () => end(true) }, t("Skip the exercise")));
  });
}

// "Do you have any questions for us?": up to 3 questions. The AI answers in role (step "qa"); in practice mode the
// interviewer takes note. Returns whether the learner asked something.
async function candidateQuestions(run, ack) {
  const qa = [{ who: "interviewer", text: t("Before we finish: do you have any questions for us?") }];
  run.qa = qa;
  run.progress.textContent = t("Your questions");
  run.recorder?.mark(t("Your questions"));
  await speak([ack, qa[0].text].filter(Boolean).join(" "));
  let asked = false;
  for (let i = 0; i < 3; i++) {
    if (S !== run || run.ended) return asked;
    const ans = await getAnswer(run.voice, { skipLabel: i ? t("No more questions") : t("I have no questions") });
    if (!ans || S !== run || run.ended) return asked;
    const words = String(ans.text || "").trim().split(/\s+/).filter(Boolean).length;
    if (ans.skipped || !ans.text || (NO_QUESTION.test(ans.text) && words <= 6 && !ans.text.includes("?"))) {
      if (!asked) qa.push({ who: "candidate", text: "" });
      break;
    }
    asked = true;
    qa.push({ who: "candidate", text: ans.text.slice(0, MAX_ANSWER) });
    let say = "", end = false;
    if (run.ai) {
      setState("thinking", t("{name} is thinking…", { name: run.opts.who }));
      run.controls.replaceChildren();
      try {
        const r = await withBackchannel(run, ai({ step: "qa", ...aiCtx(run), questions: run.questions.map((x) => x.text), exchange: qa }));
        if (S !== run || run.ended) return asked;
        end = r?.action === "end";
        say = String(r?.say || "");
      } catch (err) {
        if (S !== run) return asked;
        if (["signed_out", "limit", "not_configured", "unreachable"].includes(err.code)) { run.ai = false; run.notes.push("ai-off"); toast(aiError(err)); }
      }
    }
    if (!say) say = i < 2 ? t("Good question, noted. Do you have another one?") : t("Good question, noted.");
    qa.push({ who: "interviewer", text: say });
    await speak(say);
    if (end) break;
  }
  return asked;
}

// "⏱️ 60-second pitch": "Tell me about yourself" alone, a 60 s countdown, no follow-ups, then the report.
async function conductPitch(run) {
  const q = run.questions[0];
  run.progress.textContent = t("60-second pitch");
  await speak(t("Let's practise your pitch: tell me about yourself in one minute. Who you are today, what you have done, and what you want next. Your minute starts when I stop talking."));
  if (S === run && run.voice && !engineReady()) await prepareSpeech(run);
  if (S !== run || run.ended) return;
  const item = { id: q.id, kind: q.kind, course: null, question: q.text, model: q.model, tips: q.tips, why: q.why, example: q.example || "", changed: false,
    exchange: [{ who: "interviewer", text: q.text }], answers: [] };
  run.items.push(item);
  run.recorder?.mark(t("Your pitch"));
  await speak(t("Go ahead: tell me about yourself."));
  const ans = await getAnswer(run.voice, { limit: PITCH });
  if (!ans || S !== run || run.ended) return;
  item.exchange.push({ who: "candidate", text: ans.skipped ? "" : ans.text });
  item.answers.push(ans);
  await speak(run.opts.style === "challenging" ? t("Okay. Let's see how that went.") : t("Thank you. Let's see how that went."));
  finish(run);
}

// "↻ Try this question again": one question, no follow-ups, then back to the report with the new answer.
async function conductRetry(run) {
  const q = run.questions[0];
  const pitch = run.retry.rec.mode === "pitch";
  run.progress.textContent = pitch ? t("60-second pitch") : t("Second try");
  await speak(t("Let's try this question again."));
  if (S === run && run.voice && !engineReady()) await prepareSpeech(run);
  if (S !== run || run.ended) return;
  await speak(q.text);
  const ans = await getAnswer(run.voice, pitch ? { limit: PITCH } : {});
  if (!ans || S !== run || run.ended) return;
  await speak(run.opts.style === "challenging" ? t("Okay. Let's see how that went.") : t("Thank you. Let's see how that went."));
  finishRetry(run, ans);
}

function endInterview() {
  if (!S) return;
  const run = S;
  run.ended = true;
  run.cancelSpeech?.();
  synth?.cancel();
  if (run.listener) { const l = run.listener; run.listener = null; l.stop(); }
  run.pending?.(null);
  finish(run);
}

// Saves the interview, closes the room and shows the report (the AI report is fetched there; quiet: page left, no report).
function finish(run, quiet = false) {
  if (run.retry) { finishRetry(run, null, quiet); return; }
  if (run.finished) return;
  run.finished = true;
  const body = run.face?.stop() || null;
  const recording = run.recorder?.stop() || null;
  run.face = null; run.recorder = null;
  const items = run.items.filter((it) => it.answers.some((a) => a.text) || it.task?.attempt);
  const all = items.flatMap((it) => it.answers.filter((a) => a.text));
  const rec = { id: run.id, at: new Date().toISOString(), pathId: run.p.id, pathName: run.p.name, who: run.opts.who, level: run.opts.level,
    focus: run.opts.focus, style: run.opts.style, target: run.target || "", card: run.card || "", qa: run.qa?.length > 1 ? run.qa : null, mode: run.pitch ? "pitch" : "",
    ai: run.ai, voice: all.some((a) => a.voice), offer: !!run.offer, offerText: run.ai ? String(run.offer || "") : "", notes: run.notes,
    body: body?.frames ? body : null,
    items: items.map(({ answers, ...it }) => ({ ...it, answers: answers.map(({ text, seconds, pauses, voice }) => ({ text, seconds, pauses, voice })) })),
    report: null };
  const p = run.p;
  S = run; stopRoom();
  const root = $("#mockBody");
  if (recording && items.length) saving.set(rec.id, recording.then((r) => r && saveRecording(rec.id, r)));
  if (quiet) { if (items.length) saveRecord(rec); return; }
  if (!items.length) { toast(t("No answers yet: nothing to review.")); renderSetup(root, p); return; }
  saveRecord(rec);
  renderReport(root, rec, rec.ai);
}

// The end of a retry: the new answer is kept on the question (item.retries, newest 3) and the report opens on it, where
// the AI scores it (ai), compared with the first answer. Ended without an answer: back to the report.
function finishRetry(run, ans, quiet = false) {
  if (run.finished) return;
  run.finished = true;
  const { rec, index } = run.retry;
  S = run; stopRoom();
  const item = rec.items[index];
  let attempt = null;
  if (ans?.text) {
    attempt = { at: new Date().toISOString(), answer: { text: ans.text, seconds: ans.seconds, pauses: ans.pauses, voice: !!ans.voice },
      ai: !!run.ai, score: null };
    item.retries = [...(item.retries || []), attempt].slice(-3);
    saveRecord(rec);
  }
  if (!quiet) renderReport($("#mockBody"), rec, false, { focus: index, scoreAttempt: attempt?.ai ? attempt : null });
}

/* ---------- Anna's call → report ---------- */
// The live call's transcript as report items (pure, exported for the smoke test): consecutive pieces of one speaker are
// joined; each turn of Anna with a question starts an item (her lines without a question, acknowledgements and the
// spoken feedback, are left out; a question asked again before any answer keeps its latest wording); the learner's turns
// are its answers. At most 8 items (the report's limit): the two shortest neighbours are merged, the second question
// becoming a follow-up. Lines: [{ who: "interviewer" | "candidate", text, seconds? }].
export function groupLive(lines, max = 8) {
  const turns = [];
  for (const l of lines) {
    const text = String(l.text || "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    const last = turns[turns.length - 1];
    if (last && last.who === l.who) { last.text += ` ${text}`; last.seconds += l.seconds || 0; }
    else turns.push({ who: l.who === "interviewer" ? "interviewer" : "candidate", text, seconds: l.seconds || 0 });
  }
  const clip = (x, n) => (x.length > n ? x.slice(-n).replace(/^\S*\s/, "") : x);
  let items = [], cur = null;
  for (const tn of turns) {
    if (tn.who === "interviewer") {
      if (!/[?？؟]/.test(tn.text)) continue;
      const q = clip(tn.text, 600);
      if (cur && !cur.answers.length) { cur.question = q; cur.exchange[0].text = q; continue; }
      items.push(cur = { question: q, exchange: [{ who: "interviewer", text: q }], answers: [] });
    } else if (cur) {
      const text = tn.text.slice(0, 4400);
      // Anna's lines without a question are left out, so two answers can follow each other: one exchange line.
      const prev = cur.exchange[cur.exchange.length - 1];
      if (prev.who === "candidate") prev.text = `${prev.text} ${text}`.slice(0, 4400);
      else cur.exchange.push({ who: "candidate", text });
      cur.answers.push({ text, seconds: tn.seconds, voice: true });
    }
  }
  items = items.filter((it) => it.answers.length);
  const size = (it) => it.answers.reduce((n, a) => n + a.text.length, 0);
  while (items.length > max) {
    let best = 0;
    for (let i = 1; i < items.length - 1; i++) if (size(items[i]) + size(items[i + 1]) < size(items[best]) + size(items[best + 1])) best = i;
    const [a, b] = [items[best], items[best + 1]];
    const exchange = [...a.exchange, { who: "interviewer", text: b.question }, ...b.exchange.slice(1)];
    items.splice(best, 2, { question: a.question, exchange, answers: [...a.answers, ...b.answers] });
  }
  for (const it of items) it.exchange = fitExchange(it.exchange);
  return items;
}
// The report takes 9 lines after the question, 4,500 characters each: older lines are joined into one (also applied
// when the AI report is asked again, so an interview saved before this fix can still be reviewed).
export function fitExchange(exchange) {
  const ex = exchange.map((e) => ({ ...e, text: String(e.text || "").slice(0, 4400) }));
  while (ex.length > 10) {
    const [x, y] = ex.splice(1, 2);
    ex.splice(1, 0, { who: "candidate", text: `${x.text} / ${y.text}`.slice(0, 4400) });
  }
  return ex;
}

// Anna's call ended after the learner answered: saved like the other interviews (this browser) and shown as the report;
// the AI review is written at once when the AI notice was accepted before, otherwise on "Get the AI review".
function liveReport(root, p, opts, lines, reason) {
  const items = groupLive(lines).map((it, i) => ({ id: `live:${i}`, kind: "live", model: "", tips: [], why: "", course: null, example: "", ...it }));
  if (!items.length) { toast(t("No answers yet: nothing to review.")); renderSetup(root, p); return; }
  const rec = { id: `live-${Date.now()}`, at: new Date().toISOString(), pathId: p.id, pathName: p.name, who: is3d(opts.who) ? opts.who : "Anna", level: opts.level,
    focus: opts.focus, style: opts.style, target: "", qa: null, mode: "live", ai: true, voice: true, offer: false, offerText: "", notes: [],
    body: null, items, report: null };
  saveRecord(rec);
  if (reason) toast(reason);
  renderReport(root, rec, ls.get(NOTICE_KEY) === "1");
}

/* ---------- report ---------- */
const saving = new Map(); // interview id -> the recording being saved (the report waits for it)
let replayUrl = null;
// Body language lines of the report: [title, tip].
function bodyText(c) {
  const ok = c.level === "ok";
  switch (c.id) {
    case "face": return [t("Face in the picture: {n}% of the time", { n: c.value }), ok ? t("You stayed in the picture.") : t("Sit so your whole face stays in the picture, at eye level.")];
    case "eye": return [t("Looking at the camera: {n}% of the time", { n: c.value }), ok ? t("Good eye contact.") : t("Look at the camera lens, not at your own picture, when you make a key point.")];
    case "smile": return [t("Smiling: {n}% of the time", { n: c.value }), ok ? t("A warm, open face.") : t("Smile when you greet and when you talk about what you enjoy: it reads as confidence.")];
    case "steady": return [ok ? t("Head movement: calm") : t("Head movement: frequent"), ok ? t("You looked calm and steady.") : t("Keep your head still when you speak; sit back and rest your hands.")];
    case "framing": return [t("Face centred: {n}% of the time", { n: c.value }), ok ? t("Well framed.") : t("Centre your face, about a third of the picture's width, with a little space above your head.")];
    default: return [c.id, ""];
  }
}
const CRITERIA = [["structure"], ["relevance"], ["evidence"], ["clarity"]];
const criterionLabel = (k) => ({ structure: t("Structure"), relevance: t("Relevance"), evidence: t("Evidence"), clarity: t("Clarity") })[k];
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const answerScore = (a) => avg(CRITERIA.map(([k]) => Number(a[k]) || 1));
const overallScore = (rep) => Math.round((avg(rep.answers.map(answerScore)) / 5) * 100);

function deliveryOf(rec) {
  return delivery(rec.items.map((it) => {
    const as = it.answers.filter((a) => a.text);
    return { text: as.map((a) => a.text).join(" "), seconds: as.reduce((s, a) => s + (a.seconds || 0), 0), pauses: as.reduce((s, a) => s + (a.pauses || 0), 0), voice: as.some((a) => a.voice) };
  }), L);
}
// For the AI report: the delivery measures in a line of English (the report is written in the interface language).
function deliveryLine(d) {
  return [d.voice ? `Answered by voice; pace ${d.wpm} words a minute (comfortable: ${PACE.low}-${PACE.high}); ${d.pauses} long pauses (1.5 s or more) inside answers.` : "Answered in writing.",
    `Filler words: ${d.fillers.per100} per 100 words${d.voice ? " (speech-to-text drops some, so a minimum)" : ""}.`,
    `Hedging phrases: ${d.hedges.n}. "I" ${d.i} times, "we" ${d.we} times.`,
    `${d.withNumbers} of ${d.answered} answers include a number or result.`,
    d.voice ? `Average answer: ${d.avgSeconds} seconds.` : `Average answer: ${d.avgWords} words.`].join(" ");
}

function checkText(c, d) {
  switch (c.id) {
    case "pace": return [t("Pace: {n} words a minute", { n: c.value }), c.level === "ok" ? t("Comfortable to follow.")
      : c.value < PACE.low ? t("A little slow: shorter sentences and fewer pauses keep the recruiter with you.") : t("Fast: slow down and pause after key points.")];
    case "pauses": return [t("Long pauses mid-answer: {n} ({m} a minute)", { n: c.value[0], m: c.value[1] }), c.level === "ok"
      ? t("A steady flow: pausing to think is fine when it does not cut your sentences.")
      : t("Long silences inside an answer sound like hesitation: take your pause before you start, then speak in full sentences.")];
    case "fillers": return [t("Filler words: {n} per 100 words", { n: c.value }), (c.level === "ok" ? t("Good control.") : t("Replace them with a short silence: it sounds more confident."))
      + (d.fillers.top.length ? " " + t("Most used: {list}.", { list: d.fillers.top.map(([w, n]) => `“${w}” ×${n}`).join(", ") }) : "")
      + (d.voice ? " " + t("Speech-to-text drops some hesitations, so this is a minimum.") : "")];
    case "hedges": return [tn(c.value, "Hedging: {n} phrase like “I think” or “maybe”", "Hedging: {n} phrases like “I think” or “maybe”"),
      c.level === "ok" ? t("You sound sure of what you say.") : t("Say what you know plainly; keep “I think” for real opinions.")];
    case "ownership": return [t("“I”: {i} times · “we”: {we} times", { i: c.value[0], we: c.value[1] }),
      c.level === "ok" ? t("You make clear what you did yourself.") : t("Say what YOU did: the recruiter hires you, not your team.")];
    case "numbers": return [t("{a} of {b} answers include a number or a result", { a: c.value[0], b: c.value[1] }),
      c.level === "ok" ? t("Concrete results make answers memorable.") : t("Add a figure: time saved, users, volume, %, deadline.")];
    case "length": return [d.voice ? t("Average answer: {n} s", { n: c.value }) : t("Average answer: {n} words", { n: c.value }),
      c.level === "ok" ? t("A good length.") : d.voice ? t("Aim for 45 seconds to 2 minutes per answer.") : t("Aim for about 80 to 250 words per answer.")];
    default: return [c.id, ""];
  }
}

// The STAR parts the AI found in an answer ("" = missing), cleaned; null when the report has none.
const starOf = (x) => (x && typeof x === "object" ? { applies: x.applies !== false,
  ...Object.fromEntries(["situation", "task", "action", "result"].map((k) => [k, String(x[k] || "").trim().slice(0, 200)])) } : null);
const STAR = () => [["situation", t("Situation")], ["task", t("Task")], ["action", t("Action")], ["result", t("Result")]];
const criterionTip = (k) => ({ structure: t("Tell it in order: the situation, your task, what you did, the result."),
  relevance: t("Answer the question asked first, then add context."), evidence: t("Give one concrete example with a number or a result."),
  clarity: t("Shorter sentences, one idea each; stop when you have answered.") })[k];
const courseOf = (it) => it.course || (/^(tech|ex):([^:]+):/.test(it.id || "") ? { id: it.id.split(":")[1], name: "" } : null);
const typeLabel = (focus) => ({ behavioral: t("HR screening"), technical: t("Technical interview"), mixed: t("Hiring manager") })[focus] || t("Hiring manager");
const styleLabel = (style) => (style === "challenging" ? t("🧐 Challenging") : t("😊 Friendly"));
const candidateText = (it) => it.exchange.filter((e) => e.who === "candidate" && e.text).map((e) => e.text).join("\n");

function transcriptText(rec) {
  const name = rec.who;
  const lines = [t("Mock interview · {path}", { path: rec.pathName }), new Date(rec.at).toLocaleString(LOCALE),
    [rec.focus ? typeLabel(rec.focus) : "", rec.target ? t("Practising for: {job}", { job: rec.target }) : ""].filter(Boolean).join(" · "), ""];
  rec.items.forEach((it, i) => {
    lines.push(t("Question {i}", { i: i + 1 }));
    for (const e of it.exchange) lines.push(`${e.who === "candidate" ? t("You") : name}: ${e.text || "-"}`);
    const a = rec.report?.answers?.[i];
    if (a) lines.push("", `${t("Feedback")}: ${a.feedback}`, "", `${t("A stronger answer")}: ${a.better}`);
    else if (it.model) lines.push("", `${t("Model answer")}: ${it.model}`);
    (it.retries || []).forEach((r, k) => {
      lines.push("", `${k ? t("Try {n}", { n: k + 2 }) : t("Second try")}: ${r.answer.text}`);
      if (r.score) lines.push(`${t("Feedback")}: ${r.score.feedback}`);
    });
    lines.push("");
  });
  if (rec.qa) {
    lines.push(t("Your questions for the recruiter"));
    for (const e of rec.qa) lines.push(`${e.who === "candidate" ? t("You") : name}: ${e.text || "-"}`);
    if (rec.report?.qa?.feedback) lines.push("", `${t("Feedback")}: ${rec.report.qa.feedback}`);
    lines.push("");
  }
  if (rec.report) lines.push(t("Verdict"), rec.report.overall.verdict, "", ...rec.report.overall.improve.map((x) => `- ${x}`));
  return lines.join("\n");
}

// view: { focus: question index to show (after a retry), scoreAttempt: the new attempt to have scored by the AI }
function renderReport(root, rec, fetchAi = false, view = {}) {
  const d = deliveryOf(rec);
  const aiBox = h("div", { class: "grid gap-3", "aria-live": "polite" });
  const body = h("div", { class: "grid gap-4" });
  const scoring = new Set(), scoreErrors = new Map();

  function draw() {
    const rep = rec.report;
    body.replaceChildren(...[
      reviewPanel(),
      reviewLater(),
      pitchPanel(),
      h("div", { class: "panel grid gap-2" },
        h("h2", { class: "!mb-1" }, t("How you came across")),
        h("ul", { class: "grid gap-2" }, d.checks.map((c) => {
          const [title, tip] = checkText(c, d);
          return h("li", { class: "flex gap-2 text-sm" },
            h("span", { "aria-hidden": "true", style: `color:var(--${c.level === "ok" ? "ok" : "warn"})` }, c.level === "ok" ? "●" : "▲"),
            h("span", {}, h("b", {}, title), h("span", { class: "sr-only" }, c.level === "ok" ? t(" (good)") : t(" (to improve)")), " · ", h("span", { class: "mute" }, tip)));
        }))),
      bodyPanel(),
      ...rec.items.map((it, i) => questionCard(rec, it, i)),
      rec.qa ? qaPanel() : null].filter(Boolean));
  }

  // Weak answers come back in "Review today" (roadmap mock #15, srs.js): every AI-scored answer at WEAK_SCORE or below
  // becomes a card (the question; its feedback and the stronger answer on the back). Idempotent: drawing the report
  // again adds nothing, a retired card stays retired.
  function reviewLater() {
    const rep = rec.report;
    if (!rep?.answers?.length || !rec.id) return null;
    const weak = rep.answers.map((a, i) => ({ a, i, it: rec.items[i] })).filter(({ a, it }) => it && a.better && answerScore(a) <= WEAK_SCORE);
    if (!weak.length) return null;
    addMockCards(weak.map(({ a, i, it }) => ({ key: `${rec.id}:${i}`, q: it.question, note: a.feedback, better: a.better,
      score: Math.round(answerScore(a) * 10) / 10, path: rec.pathName })));
    const n = weak.filter(({ i }) => mockCard(`${rec.id}:${i}`)).length;
    if (!n) return null; // all learnt (retired)
    return h("p", { class: "panel !py-3 text-sm flex flex-wrap items-center gap-2", id: "mockReviewLater" },
      h("span", { "aria-hidden": "true" }, "🔁"),
      h("span", {}, tn(n, "Your weakest answer comes back in Review today, with its stronger version, so it sticks before your next interview.",
        "Your {n} weakest answers come back in Review today, with their stronger versions, so they stick before your next interview.")),
      h("a", { href: "#/review/mock", class: "underline", style: "color:var(--accent-ink)" }, t("Review them →")));
  }

  // "Your pitch" (60-second pitch): the time used, spoken or estimated from the words typed (about 130 a minute).
  function pitchPanel() {
    if (rec.mode !== "pitch") return null;
    const a = rec.items[0]?.answers.find((x) => x.text);
    if (!a) return null;
    const words = (a.text.match(/[\p{L}\p{N}'’-]+/gu) || []).length;
    const secs = a.voice && a.seconds ? Math.round(a.seconds) : Math.round((words / 130) * 60);
    const verdict = secs < 40 ? t("Too short: use the whole minute to show who you are and what you want.")
      : secs <= 70 ? t("Right on time.") : t("Over the minute: cut the oldest details and end on what you want next.");
    return h("div", { class: "panel grid gap-2", id: "mockPitch" },
      h("h2", { class: "!mb-1" }, t("Your pitch")),
      h("p", { class: "text-sm" }, h("b", {}, a.voice ? t("{s} s spoken", { s: secs }) : t("{n} words, about {s} s spoken", { n: words, s: secs })), " · ", verdict),
      h("p", { class: "mute text-sm" }, t("A strong pitch: who you are today (role, skills), one or two results from your past, and why this job is your next step.")));
  }

  // "How you looked on camera" (camera on, enough frames): the body language checks, measured on the device.
  function bodyPanel() {
    const checks = bodyChecks(rec.body);
    if (!checks) return null;
    return h("div", { class: "panel grid gap-2", id: "mockBodyLang" },
      h("h2", { class: "!mb-1" }, t("How you looked on camera")),
      h("ul", { class: "grid gap-2" }, checks.map((c) => {
        const [title, tip] = bodyText(c);
        return h("li", { class: "flex gap-2 text-sm" },
          h("span", { "aria-hidden": "true", style: `color:var(--${c.level === "ok" ? "ok" : "warn"})` }, c.level === "ok" ? "●" : "▲"),
          h("span", {}, h("b", {}, title), h("span", { class: "sr-only" }, c.level === "ok" ? t(" (good)") : t(" (to improve)")), " · ", h("span", { class: "mute" }, tip)));
      })),
      h("p", { class: "mute text-xs" }, t("Rough measures from one camera, made on your device while you answered; no picture was kept or sent.")));
  }

  // "Watch your interview again": the recording of this interview, if any (it may still be saving).
  function replayBox() {
    const box = h("div", { class: "panel grid gap-3", id: "mockReplay", hidden: true });
    Promise.resolve(saving.get(rec.id)).catch(() => {}).then(() => loadRecording(rec.id)).then((r) => {
      if (!r?.blob || !box.isConnected) return;
      if (replayUrl) URL.revokeObjectURL(replayUrl);
      replayUrl = URL.createObjectURL(r.blob);
      const media = h(r.video ? "video" : "audio", { controls: true, preload: "metadata", class: "w-full rounded-lg", src: replayUrl });
      box.hidden = false;
      box.replaceChildren(
        h("h2", { class: "!mb-0" }, t("Watch your interview again")),
        media,
        r.chapters?.length ? h("div", { class: "flex flex-wrap gap-2" }, r.chapters.map((c) => h("button", { type: "button", class: "btn-ghost !py-1 text-sm",
          onClick: () => { media.currentTime = c.at; media.play().catch(() => {}); } }, c.label))) : "", // not null: replaceChildren prints it
        h("p", { class: "mute text-xs flex flex-wrap items-center gap-2" },
          t("Only your side is recorded (the interviewer's voice is not). Kept in this browser only."),
          h("button", { type: "button", class: "underline", onClick: async () => { await deleteRecording(rec.id); box.remove(); } }, t("Delete the recording"))));
    });
    return box;
  }

  // "Your review": what went well, the points to work on and the weak spots. From the AI's report when there is one
  // (with the lowest questions, the weakest criterion, the STAR parts most often missing and the delivery problems);
  // otherwise from the delivery measures, with the AI review on request for signed-in users.
  function reviewPanel() {
    const rep = rec.report;
    const okChecks = d.checks.filter((c) => c.level === "ok"), warnChecks = d.checks.filter((c) => c.level !== "ok");
    const body = bodyChecks(rec.body) || [];
    const good = rep ? rep.overall.strengths : [...okChecks.map((c) => checkText(c, d)[0]), ...body.filter((c) => c.level === "ok").map((c) => bodyText(c)[0])];
    const work = rep ? rep.overall.improve : [...warnChecks.map((c) => checkText(c, d)[1]), ...body.filter((c) => c.level !== "ok").map((c) => bodyText(c)[1])];
    const col = (icon, title, list, empty) => h("div", { class: "grid gap-1 content-start" },
      h("h3", { class: "font-semibold" }, h("span", { "aria-hidden": "true" }, `${icon} `), title),
      list.length ? h("ul", { class: "list-disc pl-5 text-sm grid gap-1" }, list.map((x) => h("li", {}, x))) : h("p", { class: "mute text-sm" }, empty));
    return h("section", { class: "panel grid gap-4", id: "mockReview", "aria-labelledby": "mockReviewTitle" },
      h("h2", { class: "!mb-0", id: "mockReviewTitle" }, t("Your review")),
      rep ? h("div", { class: "flex flex-wrap items-center gap-4" },
        h("div", { class: "mock-score", style: `--score:${overallScore(rep)}` }, h("b", {}, String(overallScore(rep))), h("span", { class: "mute text-xs" }, "/100")),
        h("p", { class: "flex-1 min-w-[14rem]" }, rep.overall.verdict))
        : h("div", { class: "grid gap-2" },
          h("p", { class: "mute text-sm" }, t("This review comes from how you answered: length, numbers, filler words, hedging. The AI review also judges what you said: a score per question, the STAR structure and a stronger version of each answer.")),
          state.user ? h("button", { type: "button", class: "btn justify-self-start", onClick: askReview }, t("Get the AI review"))
            : h("button", { type: "button", class: "btn-ghost justify-self-start", onClick: () => $("#authOpen")?.click() }, t("Sign in for the AI review"))),
      h("div", { class: "grid gap-4 md:grid-cols-3" },
        col("✅", t("What went well"), good, t("Keep practising: the next interview will show your strengths.")),
        col("🎯", t("Points to work on"), work, t("Nothing stands out in how you answered.")),
        col("⚠️", t("Weak spots"), weakSpots(rep, warnChecks), t("No weak spot stands out. Try a higher level or the challenging interviewer."))),
      rep ? h("p", { class: "mute text-xs" }, t("Written by AI from your answers: it can be wrong. Use it as a coach's opinion, not a verdict.")) : null);
  }

  // Weak spots: the lowest questions (a button to go to each), the weakest criterion, the STAR parts most often missing,
  // and the delivery problems (AI report; in practice mode they are already the points to work on).
  function weakSpots(rep, warnChecks) {
    const out = [];
    if (rep) {
      rep.answers.map((a, i) => [answerScore(a), i]).filter(([sc]) => sc < 3).sort((x, y) => x[0] - y[0]).slice(0, 3).forEach(([sc, i]) => {
        out.push(h("span", {}, h("button", { type: "button", class: "underline", onClick: () => {
          const card = document.getElementById(`mockQ${i}`); card?.scrollIntoView({ block: "start" }); card?.querySelector("h3")?.focus({ preventScroll: true });
        } }, t("Question {i}: {n}/5", { i: i + 1, n: sc.toFixed(1) })), ` · ${rec.items[i].question.slice(0, 80)}`));
      });
      const avgs = CRITERIA.map(([k]) => [k, avg(rep.answers.map((a) => Number(a[k]) || 1))]).sort((x, y) => x[1] - y[1]);
      if (avgs[0][1] < 3.5) out.push(`${criterionLabel(avgs[0][0])}: ${avgs[0][1].toFixed(1)}/5 · ${criterionTip(avgs[0][0])}`);
      const stories = rep.answers.map((a, i) => [a.star, rec.items[i]]).filter(([st, it]) => st && (it.kind === "behavioral" || st.applies)).map(([st]) => st);
      for (const [k, label] of STAR()) {
        const missing = stories.filter((st) => !st[k]).length;
        if (stories.length && missing * 2 >= stories.length) out.push(t("{part} missing in {a} of {b} stories", { part: label, a: missing, b: stories.length }));
      }
      out.push(...warnChecks.map((c) => checkText(c, d)[0]));
      out.push(...(bodyChecks(rec.body) || []).filter((c) => c.level !== "ok").map((c) => bodyText(c)[0]));
    }
    return out;
  }

  // The AI review of a practice interview (signed in): the notice first, once.
  function askReview() {
    if (ls.get(NOTICE_KEY) === "1") { fetchReport(); return; }
    aiBox.replaceChildren(h("div", { class: "rounded-lg p-3 text-sm grid gap-2", style: "background:var(--bg);border:1px solid var(--accent)" },
      h("p", {}, t("Your answers as text and the questions will be sent to Claude, Anthropic's AI, to write your review. HelloKhedma does not store them.")),
      h("div", { class: "flex flex-wrap gap-2" },
        h("button", { type: "button", class: "btn", onClick: () => { ls.set(NOTICE_KEY, "1"); fetchReport(); } }, t("I understand, review")),
        h("button", { type: "button", class: "btn-ghost", onClick: () => aiBox.replaceChildren() }, t("Cancel")))));
  }

  // STAR parts of a behavioural answer: what the AI found, the missing parts in the warning colour.
  function starRow(it, star) {
    if (!star || !(it.kind === "behavioral" || star.applies)) return null;
    return h("div", { class: "grid gap-1", "data-star": "" },
      h("p", { class: "text-xs font-medium" }, t("STAR structure")),
      h("ul", { class: "grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs" }, STAR().map(([k, label]) => {
        const v = star[k];
        return h("li", { class: "rounded-lg p-2", style: `border:1px solid var(--${v ? "line" : "warn"})` },
          h("b", { style: `color:var(--${v ? "ok" : "warn"})` }, v ? "✓ " : "✗ ", label),
          h("p", { class: v ? "mute mt-1" : "mt-1" }, v || t("Missing")));
      })));
  }

  // A technical question from a course: a weak or unscored answer links to that course.
  function courseLink(it, a) {
    const c = courseOf(it);
    if (!c || (a && answerScore(a) >= 3.5)) return null;
    return h("p", { class: "text-sm" }, "📘 ", h("a", { href: `#/course/${c.id}`, class: "underline", style: "color:var(--accent-ink)" },
      c.name ? t("Revise this topic: {course}", { course: c.name }) : t("Revise this topic in its course")));
  }

  // "Your questions for the recruiter": the exchange, the AI's opinion and questions to ask (or good questions from
  // Interview prep in practice mode).
  function qaPanel() {
    const rq = rec.report?.qa;
    const asked = rec.qa.some((e) => e.who === "candidate" && e.text);
    const list = rq?.suggestions?.length ? rq.suggestions : (content?.common?.ask || []).slice(0, 4);
    return h("article", { class: "panel grid gap-3", id: "mockQa" },
      h("h3", { class: "font-semibold" }, t("Your questions for the recruiter")),
      asked ? h("div", { class: "grid gap-1 text-sm" }, rec.qa.slice(1).filter((e) => e.text).map((e) => h("p", { class: e.who === "candidate" ? "mock-you" : "mute" },
        h("b", {}, e.who === "candidate" ? t("You") : rec.who), ": ", e.text)))
        : h("p", { class: "text-sm" }, t("You had no questions. Recruiters notice it: prepare two or three about the role, the team or the next steps.")),
      rq?.feedback ? h("p", { class: "text-sm" }, rq.feedback)
        : h("p", { class: "mute text-sm" }, t("Two or three thoughtful questions show real interest. Avoid salary and holidays in a first interview, and anything the offer already answers.")),
      list.length ? h("div", {}, h("p", { class: "text-sm font-medium mb-1" }, rq?.suggestions?.length ? t("Questions you could ask") : t("Good questions to ask")),
        h("ul", { class: "list-disc pl-5 text-sm grid gap-1" }, list.map((x) => h("li", {}, x)))) : null);
  }

  // The latest retry of a question: the new answer, and its scores next to the previous ones (AI) or a comparison of
  // length, numbers and filler words with the first answer (practice).
  function attemptBlock(it, i) {
    const tries = it.retries, at = tries[tries.length - 1], n = tries.length;
    const before = n > 1 ? tries[n - 2].score : rec.report?.answers?.[i];
    const sc = at.score;
    let detail;
    if (sc) {
      detail = h("div", { class: "grid gap-2" },
        h("div", { class: "grid grid-cols-2 sm:grid-cols-4 gap-2" }, CRITERIA.map(([k]) => h("div", { class: "text-xs" },
          h("div", { class: "flex justify-between gap-1" }, h("span", {}, criterionLabel(k)), h("b", {}, before ? `${before[k]} → ${sc[k]}/5` : `${sc[k]}/5`)),
          h("div", { class: "mock-bar", role: "img", "aria-label": t("{label}: {n} out of 5", { label: criterionLabel(k), n: sc[k] }) }, h("span", { style: `width:${sc[k] * 20}%` }))))),
        h("p", { class: "text-sm" }, sc.feedback),
        starRow(it, sc.star),
        h("details", {}, h("summary", { class: "cursor-pointer text-sm font-medium" }, t("A stronger answer")),
          h("p", { class: "text-sm whitespace-pre-wrap rounded-lg p-3 mt-2", style: "background:var(--panel)" }, sc.better)));
    } else if (at.ai && state.user) {
      detail = scoring.has(at) ? h("p", { class: "mute text-sm" }, t("Scoring your new answer…"))
        : h("div", { class: "grid gap-1" },
          scoreErrors.has(at) ? h("p", { class: "text-sm", style: "color:var(--bad)" }, scoreErrors.get(at)) : null,
          h("button", { type: "button", class: "btn-ghost justify-self-start", onClick: () => scoreAttempt(it, i, at) }, t("Score my new answer")));
    } else {
      const first = delivery([{ text: candidateText(it) }], L), now = delivery([{ text: at.answer.text }], L);
      const yes = (x) => (x.withNumbers ? t("yes") : t("no"));
      detail = h("ul", { class: "text-sm grid gap-1" },
        h("li", {}, t("Length: {a} → {b} words", { a: first.words, b: now.words })),
        h("li", {}, t("A number or a result: {a} → {b}", { a: yes(first), b: yes(now) })),
        h("li", {}, t("Filler words: {a} → {b} per 100 words", { a: first.fillers.per100, b: now.fillers.per100 })));
    }
    return h("div", { class: "grid gap-2 rounded-lg p-3", style: "background:var(--soft)", "data-attempt": String(n) },
      h("h4", { class: "font-semibold text-sm" }, n > 1 ? t("Try {n}", { n: n + 1 }) : t("Second try")),
      h("p", { class: "text-sm mock-you" }, at.answer.text),
      detail);
  }

  async function scoreAttempt(it, i, at) {
    scoring.add(at); scoreErrors.delete(at); draw();
    const n = it.retries.indexOf(at), prev = n > 0 ? it.retries[n - 1] : null;
    try {
      const r = await ai({ step: "retry", interviewer: rec.who, role: rec.pathName, level: rec.level, offer: rec.offerText || "",
        type: TYPE_OF[rec.focus] || "manager", style: rec.style || "friendly", question: it.question,
        exchange: [{ who: "candidate", text: at.answer.text }],
        previous: prev ? { answer: prev.answer.text, feedback: prev.score?.feedback || "" }
          : { answer: candidateText(it), feedback: rec.report?.answers?.[i]?.feedback || "" } });
      const a = r?.answer;
      if (!a || typeof a !== "object") throw Object.assign(new Error(t("The AI report was incomplete.")), { code: "" });
      at.score = { ...Object.fromEntries(CRITERIA.map(([k]) => [k, Math.min(5, Math.max(1, Math.round(Number(a[k]) || 1)))])),
        feedback: String(a.feedback || ""), better: String(a.better || ""), star: starOf(a.star) };
      saveRecord(rec);
      if (answerScore(at.score) >= STRONG_SCORE) retireMockCard(`${rec.id}:${i}`); // learnt: out of Review today
    } catch (err) {
      scoreErrors.set(at, aiError(err));
    }
    scoring.delete(at);
    draw();
  }

  function questionCard(rec, it, i) {
    const a = rec.report?.answers?.[i];
    return h("article", { class: "panel grid gap-3", id: `mockQ${i}` },
      h("h3", { class: "font-semibold", tabindex: "-1" }, t("Question {i}", { i: i + 1 }), h("span", { class: "mute font-normal" }, ` · ${it.question}`)),
      h("div", { class: "grid gap-1 text-sm" }, it.exchange.slice(1).map((e) => (e.code ? taskBlock(it)
        : h("p", { class: e.who === "candidate" ? "mock-you" : "mute" }, h("b", {}, e.who === "candidate" ? t("You") : rec.who), ": ", e.text || t("(skipped)"))))),
      a ? h("div", { class: "grid gap-2" },
        h("div", { class: "grid grid-cols-2 sm:grid-cols-4 gap-2" }, CRITERIA.map(([k]) => h("div", { class: "text-xs" },
          h("div", { class: "flex justify-between" }, h("span", {}, criterionLabel(k)), h("b", {}, `${a[k]}/5`)),
          h("div", { class: "mock-bar", role: "img", "aria-label": t("{label}: {n} out of 5", { label: criterionLabel(k), n: a[k] }) }, h("span", { style: `width:${a[k] * 20}%` }))))),
        h("p", { class: "text-sm" }, a.feedback),
        starRow(it, a.star),
        h("details", {}, h("summary", { class: "cursor-pointer text-sm font-medium" }, t("A stronger answer")),
          h("p", { class: "text-sm whitespace-pre-wrap rounded-lg p-3 mt-2", style: "background:var(--soft)" }, a.better)))
        : it.model ? h("details", {}, h("summary", { class: "cursor-pointer text-sm font-medium" }, t("Model answer")),
          h("div", { class: "grid gap-2 mt-2 text-sm" },
            it.tips?.length ? h("ul", { class: "list-disc pl-5" }, it.tips.map((x) => h("li", {}, x))) : null,
            it.example === "data" ? h("p", { class: "mute text-xs italic" }, t("An example from a data role: keep its structure and tell your own story.")) : null,
            h("p", { class: "whitespace-pre-wrap rounded-lg p-3", style: "background:var(--soft)" }, it.model)))
          : null,
      courseLink(it, a),
      it.retries?.length ? attemptBlock(it, i) : null,
      it.task ? null : h("button", { type: "button", class: "btn-ghost justify-self-start", onClick: () => retryQuestion(rec, i) }, t("↻ Try this question again")));
  }

  // The live exercise in the report: the learner's code, whether it passed the check, the expected answer, the course.
  function taskBlock(it) {
    const k = it.task;
    if (!k?.attempt) return h("p", { class: "mute" }, t("Exercise skipped."));
    const pre = (code) => h("pre", { tabindex: "0", class: "codeblock !text-xs max-h-60 overflow-auto", dir: "ltr" }, h("code", {}, code));
    return h("div", { class: "grid gap-2 rounded-lg p-3", style: "background:var(--soft)", "data-mock-task-result": k.solved ? "ok" : "no" },
      h("p", { class: "flex flex-wrap items-center gap-2" }, h("b", {}, t("Your code")),
        h("span", { class: "font-medium", style: `color:var(--${k.solved ? "ok" : "warn"})` }, k.solved ? t("✓ Passes the check") : t("✗ Does not pass the check yet")),
        h("span", { class: "mute text-xs" }, t("{n} min", { n: Math.max(1, Math.round(k.seconds / 60)) }))),
      pre(k.attempt),
      k.answer ? h("details", {}, h("summary", { class: "cursor-pointer font-medium" }, t("Expected answer")), pre(k.answer)) : null,
      k.course ? h("a", { href: `#/course/${k.course}`, class: "underline justify-self-start", style: "color:var(--accent-ink)" }, t("Practise more exercises like this in the course")) : null);
  }

  async function fetchReport() {
    aiBox.replaceChildren(h("p", { class: "mute text-sm" }, t("{name} is writing your report… (about a minute)", { name: rec.who })));
    try {
      const r = await ai({ step: "report", interviewer: rec.who, role: rec.pathName, level: rec.level, offer: rec.offerText || "",
        type: TYPE_OF[rec.focus] || "manager", style: rec.style || "friendly",
        items: rec.items.map((it) => ({ question: it.question, exchange: fitExchange(it.exchange).slice(1) })),
        ...(rec.qa ? { closing: rec.qa } : {}), delivery: [deliveryLine(d), bodyLine(rec.body)].filter(Boolean).join(" ") });
      if (!Array.isArray(r?.answers) || r.answers.length !== rec.items.length) throw Object.assign(new Error(t("The AI report was incomplete.")), { code: "" });
      rec.report = { overall: { verdict: String(r.overall?.verdict || ""), strengths: (r.overall?.strengths || []).map(String), improve: (r.overall?.improve || []).map(String) },
        answers: r.answers.map((a) => ({ ...Object.fromEntries(CRITERIA.map(([k]) => [k, Math.min(5, Math.max(1, Math.round(Number(a[k]) || 1)))])),
          feedback: String(a.feedback || ""), better: String(a.better || ""), star: starOf(a.star) })),
        qa: r.questions_asked ? { asked: !!r.questions_asked.asked, feedback: String(r.questions_asked.feedback || ""),
          suggestions: (r.questions_asked.suggestions || []).map(String).slice(0, 4) } : null };
      saveRecord(rec);
      aiBox.replaceChildren();
      draw();
    } catch (err) {
      aiBox.replaceChildren(h("div", { class: "panel grid gap-2" },
        h("p", { class: "text-sm", style: "color:var(--bad)" }, aiError(err)),
        h("button", { type: "button", class: "btn-ghost justify-self-start", onClick: fetchReport }, t("Try the AI report again"))));
    }
  }

  const p = path();
  root.replaceChildren(h("div", { class: "grid gap-4" },
    h("div", { class: "flex flex-wrap items-center gap-2" },
      h("h2", { class: "!mb-0 serif text-2xl", id: "mockReportTitle", tabindex: "-1" }, t("Your interview report")),
      h("span", { class: "mute text-sm" }, `${new Date(rec.at).toLocaleDateString(LOCALE, { day: "numeric", month: "long" })} · ${rec.pathName}`)),
    h("div", { class: "flex flex-wrap gap-2 text-xs" },
      rec.mode === "live" ? h("span", { class: "chip" }, is3d(rec.who) ? t("🎙️ Live conversation (beta)") : t("🎥 Live video (beta)")) : null,
      rec.mode === "pitch" ? h("span", { class: "chip" }, t("60-second pitch")) : rec.focus ? h("span", { class: "chip" }, typeLabel(rec.focus)) : null,
      rec.style ? h("span", { class: "chip" }, styleLabel(rec.style)) : null,
      rec.target ? h("span", { class: "chip" }, `🎯 ${rec.target}`) : null),

    rec.notes?.includes("ai-off") ? h("p", { class: "mute text-sm" }, t("The AI interviewer stopped during this interview: the rest went on without it.")) : null,
    aiBox, body, replayBox(),
    h("div", { class: "flex flex-wrap gap-2" },
      h("button", { type: "button", class: "btn", onClick: () => { if (p) renderSetup(root, p); } }, t("New interview")),
      h("button", { type: "button", class: "btn-ghost", onClick: () => download(`interview-${rec.at.slice(0, 10)}.txt`, transcriptText(rec)) }, t("Download the transcript")),
      h("a", { href: "#/interview", class: "btn-ghost" }, t("Back to Interview prep")))));
  draw();
  const card = view.focus != null ? document.getElementById(`mockQ${view.focus}`) : null;
  if (card) { card.scrollIntoView({ block: "start" }); card.querySelector("h3")?.focus({ preventScroll: true }); }
  else $("#mockReportTitle").focus({ preventScroll: false });
  if (view.scoreAttempt) { const it = rec.items[view.focus]; if (it) scoreAttempt(it, view.focus, view.scoreAttempt); }
  if (fetchAi && !rec.report) fetchReport();
}

// "↻ Try this question again" (report): the same interviewer, level, type and style, today's answer settings; asked in
// the click (microphone). The room shows what to improve (the last feedback, or the model answer's tips).
function retryQuestion(rec, i) {
  const pr = prefs(), it = rec.items[i];
  const opts = { ...pr, who: INTERVIEWERS[interviewerOf(rec.who)].live ? "Sarah" : interviewerOf(rec.who), level: rec.level, focus: rec.focus || pr.focus, style: rec.style || pr.style,
    ai: !!(rec.ai && state.user), answer: voiceSupported() && pr.answer === "voice" ? "voice" : "type" };
  const last = it.retries?.[it.retries.length - 1];
  const note = last?.score?.feedback || rec.report?.answers?.[i]?.feedback || (it.tips || []).join("\n");
  const got = acquire(opts);
  Promise.all([got.media, got.mic]).then(([stream, m]) => {
    openRoom({ id: rec.pathId, name: rec.pathName }, opts, [{ id: it.id, kind: it.kind, text: it.question, model: it.model, tips: it.tips, why: it.why, example: it.example || "" }],
      rec.offerText || "", stream, m, { retry: { rec, index: i }, note, target: rec.target });
  }).catch((err) => { release(got); toast(mediaError(err)); });
}
