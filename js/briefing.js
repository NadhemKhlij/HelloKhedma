// The narrated interview briefing (#/briefing/<card id>, owner 2026-12-13: "a video with everything necessary to prepare
// the interview, with situation examples and interview questions and answers"). Played in the page like a video: a
// presenter (Nadhem or Amal in 3D, js/interviewer3d.js, or Sarah's drawn portrait; mock.js INTERVIEWERS) speaks each
// scene with the browser's voice (mock.js chooseVoice, the same natural voices as the mock interview), with a slide, captions,
// chapters, ⏮ ⏯ ⏭ and "Your turn" pauses: the question is asked, the learner answers aloud, then hears an example answer.
// Chapters: the role (AI intro, else the prep plan's brief), example situations told as STAR stories (AI), the likely
// questions with example answers (AI; without it the path's questions and their model answers), before you go (the
// questions picked to ask, the day-before list).
// Script: scriptOf() (pure, tested) → scenes [{ chapter, title, points[], say, turn? }]. The AI script comes from
// explain-mistake mode "briefing" (signed in, same notice as the prep plan "hk.prepOk": job title, company, offer text,
// the plan's AI brief and questions; never the CV, nothing stored), BRIEFING_DAILY_LIMIT (default 5), usage
// "interview_briefing"; kept in "hk.prep" (rec.briefing, synced by learnsync.js). Voice settings "hk.briefing.prefs".
// Nothing is recorded; no microphone. Without a voice (or voice off) each scene stays on screen for its reading time.
import { $, h, ls, toast } from "./lib.js";
import { t, lang } from "./i18n.js";
import { state } from "./state.js";
import { prepOf, savePrep, offerText, MIN_OFFER, dayChecklist } from "./prepsteps.js";
import { pathBehavioral } from "./catalog.js";
import { extractSkills } from "./ats.js";

const L = lang === "fr" ? "fr" : "en", PREFS = "hk.briefing.prefs", NOTICE_KEY = "hk.prepOk";
const PRESENTERS = ["Nadhem", "Amal", "Sarah"];
const WPM = 150; // reading pace without a voice
const prefs = () => { try { return { who: "Nadhem", voiceOn: true, ...JSON.parse(ls.get(PREFS) || "{}") }; } catch { return { who: "Nadhem", voiceOn: true }; } };
const savePrefs = (p) => ls.set(PREFS, JSON.stringify(p));
const words = (s) => String(s || "").trim().split(/\s+/).filter(Boolean).length;
export const minutesOf = (scenes) => Math.max(1, Math.round(scenes.reduce((n, s) => n + words(s.say) + (s.turn ? 150 : 0), 0) / WPM));

/* ---------- the script ---------- */
const CHAPTERS = () => ({ role: t("The role"), situations: t("Example situations"), questions: t("Questions and answers"), close: t("Before you go") });
// scriptOf({ card, rec, questions, ask }) → scenes. questions: the job's questions with model answers (prep.js jobQuestions,
// used when there is no AI script); ask: questions the learner can ask them.
export function scriptOf({ card, rec = {}, questions = [], ask = [] }) {
  const b = rec.briefing, job = [card.title, card.company].filter(Boolean).join(" · ");
  const scenes = [];
  const brief = rec.ai?.brief;
  scenes.push({ chapter: "role", title: job,
    points: b ? [] : [brief?.team, ...(brief?.priorities || [])].filter(Boolean).slice(0, 4),
    say: b?.intro || [t("Your interview for {title}{at}. In the next minutes: the role, the likely questions with example answers, and what to do before you go.",
      { title: card.title, at: card.company ? t(" at {company}", { company: card.company }) : "" }),
    brief?.team, brief?.priorities?.length ? t("What they need first: {list}.", { list: brief.priorities.join("; ") }) : ""].filter(Boolean).join(" ") });
  for (const s of b?.situations || []) {
    scenes.push({ chapter: "situations", title: s.title,
      points: [t("Situation: {x}", { x: s.situation }), t("Task: {x}", { x: s.task }), t("Action: {x}", { x: s.action }), t("Result: {x}", { x: s.result })],
      say: [t("An example situation: {title}.", { title: s.title }), s.situation, s.task, s.action, s.result, s.lesson].filter(Boolean).join(" "),
      note: s.lesson });
  }
  const qa = b?.answers?.length ? b.answers.map((x) => ({ q: x.q, answer: x.answer, adapt: x.adapt }))
    : questions.filter((x) => x.model).slice(0, 5).map((x) => ({ q: x.q, answer: x.model, adapt: (x.tips || [])[0] || "" }));
  qa.forEach((x, i) => {
    scenes.push({ chapter: "questions", title: t("Question {n} of {total}", { n: i + 1, total: qa.length }), points: [x.q], say: x.q, turn: true });
    scenes.push({ chapter: "questions", title: t("An example answer"), points: [x.answer, x.adapt ? t("Make it yours: {x}", { x: x.adapt }) : ""].filter(Boolean),
      say: [t("Here is an example answer."), x.answer, x.adapt ? t("To make it yours: {x}", { x: x.adapt }) : ""].filter(Boolean).join(" "), example: true });
  });
  const picked = (rec.picked || []).map((i) => ask[i]).filter(Boolean);
  const toAsk = (picked.length ? picked : ask).slice(0, 3);
  const day = dayChecklist(rec.format).length;
  scenes.push({ chapter: "close", title: t("Before you go"), points: toAsk,
    say: b?.close || [toAsk.length ? t("At the end, ask them one or two questions, for example: {q}", { q: toAsk.slice(0, 2).join(" ") }) : "",
      t("The day before, go through the {n} checks of your plan and read your cheat sheet once more. You are ready: good luck!", { n: day })].filter(Boolean).join(" ") });
  return scenes;
}

/* ---------- the voice ---------- */
const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
let M = null; // mock.js (voices and presenters), loaded with the page
let P = null; // the player while it is on screen

// Says one scene. Resolves when it was said (or its reading time passed, with no voice); a newer call cancels it.
function say(text) {
  const run = P, token = ++run.token;
  run.stage.dataset.state = "speaking";
  const done = () => { if (P === run && run.token === token) { run.stage.dataset.state = "idle"; run.face3d?.end(); } };
  const voice = run.prefs.voiceOn && synth && M ? M.chooseVoice(synth.getVoices(), run.prefs.who, L, true) || M.chooseVoice(synth.getVoices(), run.prefs.who, L, false) : null;
  if (!voice) return new Promise((ok) => { run.timer = setTimeout(() => { done(); ok(run.token === token); }, Math.max(2500, words(text) * 60000 / WPM)); });
  synth.cancel();
  const parts = text.match(/[^.!?…]+[.!?…]*\s*/g) || [text];
  return new Promise((ok) => {
    let left = parts.length, over = false;
    const end = (said) => { if (over) return; over = true; clearTimeout(guard); done(); ok(said && run.token === token); };
    const guard = setTimeout(() => end(true), 5000 + words(text) * 700);
    for (const part of parts) {
      const u = new SpeechSynthesisUtterance(part.trim());
      u.voice = voice; u.lang = voice.lang; u.rate = 1;
      u.pitch = voice.localService && M.isMale(run.prefs.who) && !/male|homme|daniel|thomas|henri|andrew|guy|paul/i.test(voice.name) ? 0.8 : 1;
      u.onstart = () => run.face3d?.start(part.trim());
      u.onboundary = (e) => { if (e.name !== "sentence") run.face3d?.word(e.charIndex, e.charLength); };
      u.onend = () => { run.face3d?.end(); if (--left <= 0) end(true); };
      u.onerror = (e) => { run.face3d?.end(); if (["interrupted", "canceled"].includes(e.error)) end(false); else if (--left <= 0) end(true); };
      synth.speak(u);
    }
  });
}
function hush() {
  if (!P) return;
  P.token++;
  clearTimeout(P.timer);
  synth?.cancel();
  P.face3d?.end();
  P.stage.dataset.state = "idle";
}

/* ---------- page ---------- */
export async function renderBriefing(id) {
  stopBriefing();
  const root = $("#briefingBody");
  const card = state.cards.find((c) => c.id === id);
  $("#briefingBack").href = `#/prep/${id}`;
  if (!card && !state.cardsLoaded) { root.replaceChildren(h("p", { class: "mute" }, t("Loading…"))); return; }
  if (!card) {
    root.replaceChildren(h("div", { class: "panel grid gap-2" },
      h("p", {}, t("This application is not in your tracker (it may be in your account: sign in, or it was deleted).")),
      h("a", { href: "#/applications", class: "btn justify-self-start" }, t("My applications"))));
    return;
  }
  root.replaceChildren(h("p", { class: "mute" }, t("Loading…")));
  const pathId = card.path_id || state.pathId;
  const [prep, mock] = await Promise.all([import("./prep.js"), import("./mock.js")]);
  M = mock;
  let c;
  try { c = await prep.contentOf(pathId); } catch { c = { common: {}, own: { role: [] }, tech: [] }; }
  setup(root, card, pathId, c, prep);
}

// The start screen: presenter, voice, the AI script (signed in) and the chapters.
function setup(root, card, pathId, c, prep) {
  const rec = prepOf(card.id), offer = offerText(card, rec), signedIn = !!state.user, p = prefs();
  const offerSkills = extractSkills(`${card.title}\n${offer}`).map((s) => s.name);
  const questions = prep.jobQuestions({ ai: rec.ai, role: c.own.role || [], tech: c.tech, behavioral: pathBehavioral(c.common, c.own, pathId), offerSkills });
  const ask = [...(rec.ai?.ask || []), ...(c.common.ask || [])].slice(0, 8);
  const scenes = scriptOf({ card, rec, questions, ask });
  const pathName = state.paths.find((x) => x.id === pathId)?.name || "";
  const again = () => setup(root, card, pathId, c, prep);

  const status = h("p", { class: "text-sm", role: "status" });
  const msg = h("div", { class: "grid gap-2" });
  const make = async (btn) => {
    if (ls.get(NOTICE_KEY) !== "1") {
      msg.replaceChildren(h("div", { class: "rounded-lg p-3 text-sm grid gap-2", style: "background:var(--bg);border:1px solid var(--accent)" },
        h("p", {}, t("The job title, the company and the offer's text will be sent to Claude, Anthropic's AI, for this request only. Your CV is not sent, and HelloKhedma does not store anything on the server.")),
        h("div", { class: "flex flex-wrap gap-2" },
          h("button", { type: "button", class: "btn", onClick: () => { ls.set(NOTICE_KEY, "1"); msg.replaceChildren(); make(btn); } }, t("I understand, continue")),
          h("button", { type: "button", class: "btn-ghost", onClick: () => msg.replaceChildren() }, t("Cancel")))));
      return;
    }
    btn.disabled = true; status.style.color = ""; status.textContent = t("The AI is writing your briefing (about 30 seconds)…");
    const brief = rec.ai?.brief;
    try {
      const r = await prep.ai({ role: pathName, title: card.title, company: card.company || "", offer: offer.slice(0, 6000),
        brief: brief ? [brief.team, ...(brief.priorities || []), ...(brief.values || [])].filter(Boolean).join("\n").slice(0, 2000) : "",
        questions: questions.slice(0, 8).map((q) => q.q).join("\n").slice(0, 2000) }, "briefing");
      savePrep(card.id, { briefing: { intro: r.intro || "", situations: r.situations || [], answers: r.answers || [], close: r.close || "", at: Date.now() } });
      toast(t("Your briefing is ready."));
      again();
    } catch (e) { btn.disabled = false; status.style.color = "var(--bad)"; status.textContent = prep.aiError(e); }
  };
  const aiBox = h("div", { class: "grid gap-2 rounded-lg p-3", style: "background:var(--soft)", id: "briefingAi" });
  if (rec.briefing) aiBox.append(h("p", { class: "text-sm" }, t("🤖 Written by the AI for this offer: example situations and example answers to adapt with your own facts.")),
    signedIn && offer.length >= MIN_OFFER ? h("button", { type: "button", class: "btn-ghost justify-self-start !py-1 text-sm", onClick: (e) => make(e.currentTarget) }, t("Write it again")) : null, msg, status);
  else if (!signedIn) aiBox.append(h("p", { class: "text-sm" }, t("🤖 Signed in, the AI writes this briefing for the offer: example situations from this job and example answers to its likely questions. Without it, the briefing uses your path's questions.")),
    h("button", { type: "button", class: "btn-ghost justify-self-start", onClick: () => $("#authOpen")?.click() }, t("Sign in")));
  else if (offer.length < MIN_OFFER) aiBox.append(h("p", { class: "text-sm mute" }, t("🤖 Add the offer's text in your preparation plan (step 2): the AI then writes this briefing for the job."),
    " ", h("a", { href: `#/prep/${card.id}`, class: "underline" }, t("Open my plan"))));
  else aiBox.append(h("p", { class: "text-sm" }, t("The AI writes this briefing for the offer: example situations from this job and example answers to its likely questions.")),
    h("button", { type: "button", class: "btn justify-self-start", id: "briefingMake", onClick: (e) => make(e.currentTarget) }, t("🤖 Write my briefing with the AI")), msg, status);

  const whoSel = h("select", { id: "briefingWho", class: "input", onChange: (e) => savePrefs({ ...prefs(), who: e.target.value }) },
    ...PRESENTERS.map((n) => h("option", { value: n, selected: M.interviewerOf(p.who) === n }, n)));
  const voiceBox = h("input", { type: "checkbox", id: "briefingVoice", checked: p.voiceOn, onChange: (e) => savePrefs({ ...prefs(), voiceOn: e.target.checked }) });
  const chapters = Object.entries(CHAPTERS()).map(([k, label]) => [k, label, scenes.filter((s) => s.chapter === k).length]).filter(([, , n]) => n);
  root.replaceChildren(
    h("div", { class: "panel grid gap-3" },
      h("p", { class: "text-lg font-semibold" }, [card.title, card.company].filter(Boolean).join(" · ")),
      h("p", { class: "mute text-sm" }, t("About {m} min · {n} scenes · it stops at each question so you can answer aloud.", { m: minutesOf(scenes), n: scenes.length })),
      h("ol", { class: "grid gap-1 text-sm list-decimal pl-5" }, ...chapters.map(([, label, n]) => h("li", {}, label, h("span", { class: "mute" }, ` · ${n}`)))),
      aiBox,
      h("div", { class: "flex flex-wrap items-end gap-3" },
        h("label", { for: "briefingWho", class: "grid gap-1 text-sm" }, t("Presented by"), whoSel),
        h("label", { class: "flex items-center gap-2 text-sm" }, voiceBox, t("Voice on"))),
      h("button", { type: "button", class: "btn mock-cta", id: "briefingStart", onClick: () => play(root, card, scenes, again) }, t("▶ Watch my briefing"))));
}

// The player.
function play(root, card, scenes, back) {
  const p = prefs(), who = M.interviewerOf(p.who), f = M.INTERVIEWERS[who];
  const portrait = f.still ? h("span", { class: "mock-portrait", "aria-hidden": "true" }, h("img", { src: f.still, alt: "", class: "mock-face" }))
    : h("span", { class: "mock-portrait", "aria-hidden": "true" }, h("img", { src: `icons/interviewers/${f.pic}.svg`, alt: "", class: "mock-face" }));
  const stage = h("div", { class: "mock-tile mock-them briefing-them", "data-state": "idle" }, portrait,
    h("span", { class: "mock-name" }, who, h("span", { class: "mute" }, ` · ${t("Your coach")}`)));
  const chapter = h("span", { class: "eyebrow", id: "briefingChapter" });
  const title = h("h2", { class: "serif text-xl !mb-0", id: "briefingTitle" });
  const points = h("ul", { class: "grid gap-2 text-sm", id: "briefingPoints" });
  const caption = h("p", { class: "text-sm mute", id: "briefingCaption", "aria-live": "polite" });
  const turn = h("div", { class: "grid gap-2 rounded-lg p-3", style: "background:var(--soft);border:1px solid var(--accent)", id: "briefingTurn", hidden: true },
    h("p", { class: "font-semibold" }, t("🎙️ Your turn: answer aloud, as in the interview.")),
    h("p", { class: "text-sm mute" }, t("Take a minute. Then continue to hear an example answer.")),
    h("button", { type: "button", class: "btn justify-self-start", id: "briefingContinue", onClick: () => go(P.i + 1) }, t("Continue →")));
  const slide = h("div", { class: "panel grid gap-3 content-start" }, chapter, title, points, turn);
  const count = h("span", { class: "mute text-sm", id: "briefingCount" });
  const bar = h("div", { class: "prep-bar", role: "progressbar", "aria-label": t("Briefing"), "aria-valuemin": 0, "aria-valuemax": scenes.length }, h("span"));
  const btn = (label, aria, fn, id) => h("button", { type: "button", class: "btn-ghost", "aria-label": aria, title: aria, id, onClick: fn }, label);
  const playBtn = btn("⏸", t("Pause"), () => (P.playing ? pause() : resume()), "briefingPlay");
  const voiceBtn = btn(p.voiceOn ? "🔊" : "🔇", p.voiceOn ? t("Voice off") : t("Voice on"), () => {
    P.prefs.voiceOn = !P.prefs.voiceOn; savePrefs(P.prefs);
    voiceBtn.textContent = P.prefs.voiceOn ? "🔊" : "🔇";
    voiceBtn.setAttribute("aria-label", P.prefs.voiceOn ? t("Voice off") : t("Voice on")); voiceBtn.title = voiceBtn.getAttribute("aria-label");
    if (P.playing) go(P.i);
  }, "briefingVoiceBtn");
  const chapterNav = h("div", { class: "flex flex-wrap gap-2", role: "group", "aria-label": t("Chapters") },
    ...Object.entries(CHAPTERS()).filter(([k]) => scenes.some((s) => s.chapter === k)).map(([k, label]) =>
      h("button", { type: "button", class: "chip", "data-chapter": k, onClick: () => go(scenes.findIndex((s) => s.chapter === k)) }, label)));
  const end = h("div", { class: "panel grid gap-2", id: "briefingEnd", hidden: true },
    h("p", { class: "font-semibold" }, t("That's the briefing. Next: rehearse in a mock interview, or prepare your answers in your plan.")),
    h("div", { class: "flex flex-wrap gap-2" },
      h("a", { href: `#/prep/${card.id}`, class: "btn" }, t("Back to my plan")),
      h("button", { type: "button", class: "btn-ghost", onClick: () => go(0) }, t("↻ Watch again"))));
  root.replaceChildren(h("div", { class: "grid gap-3" },
    h("div", { class: "briefing-room" }, stage, slide),
    caption,
    h("div", { class: "flex flex-wrap items-center gap-2" },
      btn("⏮", t("Previous"), () => go(Math.max(0, P.i - 1)), "briefingPrev"), playBtn,
      btn("⏭", t("Next"), () => go(P.i + 1), "briefingNext"), voiceBtn, count,
      h("button", { type: "button", class: "btn-ghost ml-auto", onClick: () => { stopBriefing(); back(); } }, t("Stop"))),
    bar, chapterNav, end));
  P = { scenes, i: 0, playing: true, token: 0, stage, prefs: p, timer: 0 };
  const run = P;
  if (f.model) {
    const box = h("div", { class: "mock-3d", "aria-hidden": "true" });
    stage.prepend(box);
    import("./interviewer3d.js").then((m) => m.mount3d(box, f.model, L)).then((face) => {
      if (!face) { box.remove(); return; }
      if (P !== run) { face.stop(); return; }
      run.face3d = face; stage.classList.add("mock-them-3d");
    }).catch(() => box.remove());
  }
  const show = (i) => {
    const s = scenes[i];
    chapter.textContent = CHAPTERS()[s.chapter];
    title.textContent = s.title;
    points.replaceChildren(...s.points.map((x) => h("li", { class: s.example ? "whitespace-pre-line" : "" }, x)));
    if (s.note) points.append(h("li", { class: "mute" }, t("What it shows: {x}", { x: s.note })));
    caption.textContent = s.say;
    turn.hidden = true;
    count.textContent = t("{n} / {total}", { n: i + 1, total: scenes.length });
    bar.setAttribute("aria-valuenow", String(i + 1));
    bar.firstChild.style.width = `${Math.round(((i + 1) / scenes.length) * 100)}%`;
    for (const b of chapterNav.children) b.setAttribute("aria-current", b.dataset.chapter === s.chapter ? "true" : "false");
  };
  const go = async (i) => {
    if (P !== run) return;
    hush();
    if (i >= scenes.length) { run.i = scenes.length - 1; pause(); end.hidden = false; end.scrollIntoView({ block: "nearest" }); return; }
    end.hidden = true;
    run.i = i; show(i);
    if (!run.playing) return;
    const said = await say(scenes[i].say);
    if (!said || P !== run || run.i !== i || !run.playing) return;
    if (scenes[i].turn) { turn.hidden = false; $("#briefingContinue")?.focus({ preventScroll: true }); return; }
    go(i + 1);
  };
  const pause = () => { run.playing = false; hush(); playBtn.textContent = "▶"; playBtn.setAttribute("aria-label", t("Play")); playBtn.title = t("Play"); };
  const resume = () => { run.playing = true; playBtn.textContent = "⏸"; playBtn.setAttribute("aria-label", t("Pause")); playBtn.title = t("Pause"); go(run.i); };
  run.go = go;
  go(0);
}

// Leaving the page (router.js) or Stop: silence and free the 3D face.
export function stopBriefing() {
  if (!P) return;
  hush();
  P.face3d?.stop();
  P = null;
}
