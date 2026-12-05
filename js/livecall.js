// The mock interview's live video interviewer (#/mock, "Anna – live video (beta)", owner's choice 2026-12-04; js/mock.js
// opens it): a real-time spoken conversation with Anna, an AI-generated face by Simli (simli.com) speaking with the voice
// of Google's Gemini Live. Signed-in users only, after a consent box each time (js/mock.js). Unlike the other
// interviewers, the learner's voice leaves the device: it streams live to Google; Anna's voice goes to Simli, which sends
// back her video with the lip-synced voice. HelloKhedma records and stores nothing of the call.
//   1. The live-interview function (daily limit LIVE_DAILY_LIMIT, counts "mock_live") checks the account and mints two
//      short-lived tokens: Simli's session and Gemini's single-use token, locked on the server to Anna's prompt (with the
//      set-up page's path, level, type, style and language), model and voice.
//   2. Simli starts first (js/vendor/simli/, scripts/copy-simli.mjs; loaded only here): start() resolves when Anna is on
//      screen. 3. Then the Gemini Live WebSocket opens with the token; the microphone streams PCM16 16 kHz to it
//      (js/liveaudio.js) and Anna greets first. 4. Gemini's voice (PCM16 24 kHz) is resampled to 16 kHz and sent to
//      Simli, never played directly: the learner hears Simli's in-sync voice. Barge-in clears Simli's buffer.
//   5. Captions: Gemini's transcripts of both sides (shown live, kept in memory for the end screen and "Download the
//      transcript"; never saved). 6. Time: the call stops after `seconds` (10 min, also capped by Simli and the token);
//      90 s before, "[time check]" asks Anna to give her feedback. End button, leaving the page, or either service ending
//      the session stops everything (microphone included).
// Ported from Simli's Gemini starter (github.com/simliai/create-simli-app-gemini, app/SimliGemini.tsx, MIT).
//   7. The end (2026-12-04, owner: "no feedback after finishing"): when the learner answered, onReport(lines, reason)
//      hands the transcript to js/mock.js, which turns it into the usual written report (questions, answers, the AI
//      review on request); otherwise an end screen with the transcript.
//   8. Your words (2026-12-04, owner: "the transcript was full of errors"): Gemini's transcript of the learner is a
//      quick side transcription (weak on accents, French and tech words), and the written report and its AI review are
//      built on it. So the learner's microphone is also transcribed on the device by Whisper (js/speech.js, as for Sarah
//      and Nadhem; the audio does not leave the device for this): it listens while Anna is silent (Simli "silent" →
//      listen, "speaking" → stop), and each piece replaces Gemini's text of the lines said in that window. Gemini's
//      text stays where Whisper has nothing (engine still loading, the learner talking over Anna). The end waits for the
//      last pieces (WHISPER_WAIT_MS at most) before the report.
//   9. Nadhem, live conversation (beta, 2026-12-04, owner: "Simli is not free"): who = "Nadhem" runs the same call with
//      no Simli: his 3D face (js/interviewer3d.js, model from mock.js) is drawn in the page and Gemini's voice is played
//      here (js/liveaudio.js PcmPlayer); the mouth follows Gemini's transcript of his words from the time their audio
//      plays (interviewer3d say(); clear() on barge-in). Whisper's listening windows follow his playback instead of
//      Simli's speaking / silent events. No WebGL or reduced motion: his still picture, the voice goes on.
//  10. Coaching (Interview coach, #/coach, js/coach.js, 2026-12-05): coach = { question, draft } runs Nadhem's call as an
//      interview coach on that one question (live-interview mode "coach", its own daily limit); same call, coach's words.
//  11. Amal (2026-12-05): a second 3D interviewer and coach, run exactly like Nadhem (who = "Amal", her model from mock.js,
//      her own Gemini voice chosen by the server). Anything but "Anna" is a 3D face drawn in the page.
// openLive(root, { p, opts, stream, onDone, onReport, who = "Anna", still, model, coach }) → { stop() }; `stream` is the
// microphone, opened in the click (echo cancellation on), stopped here; `still` the picture until the face is ready. onDone() runs when the learner leaves the end screen; onReport(lines, reason) with
// lines = [{ who: "interviewer" | "candidate", text, seconds }].
import { h, download } from "./lib.js";
import { t, lang } from "./i18n.js";
import { sb } from "./supabase.js";
import { GeminiToSimli, PcmPlayer, PCM_16K, bytesToBase64, startMicCapture } from "./liveaudio.js";
import { voiceSupported, loadEngine, openMic } from "./speech.js";

const GEMINI_WS = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";
const MIC_CHUNK_MS = 40, SETUP_TIMEOUT_MS = 15_000, TIME_CHECK_S = 90, WHISPER_WAIT_MS = 20_000;
const utf8 = new TextDecoder();
const SITE_L = lang === "fr" ? "fr" : "en";
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;

const ERRORS = {
  signed_out: "Sign in to use the live interviewer.",
  limit: "Daily limit reached ({n} live interviews a day). Try again tomorrow, or choose Sarah, Nadhem or Amal without the live call.",
  not_configured: "The live interviewer is not set up yet.",
  unreachable: "The live interviewer can't be reached (no connection, or not set up yet).",
  simli: "Anna's video could not start. Try again in a minute.",
  gemini: "The interviewer's voice could not start. Try again in a minute.",
};

// Gemini closes the socket to report most problems; Google's reason text is shown as is.
function closeMessage(code, reason) {
  const r = String(reason || "").toLowerCase();
  if (/quota|resource.?exhausted|rate limit|too many|concurrent/.test(r) || code === 1011) {
    return t("The voice service is busy or its daily quota is used up. Try again later.");
  }
  if (code === 1006) return t("Lost the connection to the voice service (network, VPN or firewall?).");
  return t("The voice service ended the call (code {code}{why}).", { code, why: reason ? `: ${reason}` : "" });
}

async function tokens(body) {
  if (!sb) throw Object.assign(new Error("offline"), { code: "unreachable" });
  const { data, error } = await sb.functions.invoke("live-interview", { body });
  if (error) {
    let msg = error.message, code, n;
    try { const j = await error.context.json(); msg = j.error || msg; code = j.code; n = j.limit; } catch { /* keep the message */ }
    if (error.context?.status === 404) code = "not_configured";
    if (error.name === "FunctionsFetchError") code = "unreachable";
    throw Object.assign(new Error(msg), { code, n });
  }
  return data;
}

export function openLive(root, { p, opts, stream, onDone, onReport, who = "Anna", still = "icons/interviewers/anna.webp", model = null, coach = null }) {
  const L = opts?.ilang === "en" || opts?.ilang === "fr" ? opts.ilang : SITE_L; // the set-up page's interview language
  const NAME = coach && who === "Anna" ? "Nadhem" : who, video3d = NAME !== "Anna"; // Anna: Simli's video; Nadhem, Amal: a 3D face drawn in the page (steps 9, 11)
  const stage = h("div", { class: "mock-3d", "aria-hidden": "true" });
  const video = video3d ? null : h("video", { autoplay: true, playsinline: true, disablepictureinpicture: true, class: "mock-live-video" });
  if (video) stage.append(video);
  // "Show my camera" ticked: the learner's own picture in the corner of Anna's tile, like a video call. It stays on the
  // device: only the microphone is streamed. The tile gets the video tracks alone and is muted (no echo, as in mock.js).
  const camTracks = stream?.getVideoTracks() || [];
  const selfView = camTracks.length ? h("video", { autoplay: true, playsinline: true, class: "mock-video" }) : null;
  if (selfView) { selfView.muted = true; selfView.volume = 0; selfView.srcObject = new MediaStream(camTracks); }
  const audio = video3d ? null : h("audio", { autoplay: true });
  const them = h("div", { class: "mock-tile mock-them mock-them-live", "data-state": "thinking" },
    h("span", { class: "mock-portrait", "aria-hidden": "true" },
      h("img", { src: still, alt: "", class: "mock-face", decoding: "async" })),
    stage, audio,
    h("span", { class: "mock-name" }, NAME, h("span", { class: "mute" }, ` · ${coach ? t("AI interview coach") : t("AI-generated interviewer")}`)),
    h("span", { class: "mock-dots", "aria-hidden": "true" }, h("span"), h("span"), h("span")),
    selfView ? h("div", { class: "mock-tile mock-me" }, selfView, h("span", { class: "mock-name" }, t("You"))) : null);
  const status = h("p", { class: "mock-status", role: "status" }, t("Connecting to {name}…", { name: NAME }));
  const caption = h("p", { class: "mock-caption", "aria-live": "polite" });
  const heard = h("p", { class: "mock-live", "aria-label": t("What {name} heard", { name: NAME }) });
  const timer = h("span", { class: "mute text-sm tabular-nums" });
  const endBtn = h("button", { type: "button", class: "btn-ghost", onClick: () => end() }, coach ? t("End the session") : t("End the interview"));
  root.replaceChildren(h("div", { class: "mock-room grid gap-3" },
    h("div", { class: "flex flex-wrap items-center gap-2" },
      h("span", { class: "chip" }, coach ? t("🎙️ Live coaching (beta)") : video3d ? t("🎙️ Live conversation (beta)") : t("🎥 Live video (beta)")), h("span", { class: "chip" }, p.name), timer,
      h("span", { class: "ml-auto flex flex-wrap gap-2" }, endBtn)),
    h("div", { class: "mock-stage" }, them),
    status, caption, heard,
    h("p", { class: "mute text-xs" }, coach
      ? t("{name} is an AI interview coach with a 3D face drawn in your browser. Your voice goes live to Google (Gemini) with the question and your draft; HelloKhedma records nothing. Talk normally: you can interrupt.", { name: NAME })
      : video3d
      ? t("{name} is an AI interviewer with a 3D face drawn in your browser. Your voice goes live to Google (Gemini); HelloKhedma records nothing. Talk normally: you can interrupt.", { name: NAME })
      : t("Anna is an AI-generated interviewer. Your voice goes live to Google (Gemini) and Anna's voice to Simli to make her video; HelloKhedma records nothing. Talk normally: you can interrupt her."))));

  let simli = null, ws = null, capture = null, out = null, tick = null, stopped = false, live = false, goAway = false;
  let player = null, face = null, beat = null, turnFrom = null; // Nadhem (step 9)
  const lines = []; // [{ who: "Anna" | "You", text, t0, t1 (ms: first and last piece heard), done, win, whisper }]
  // Whisper on the learner's microphone (step 8): win = the listening window a line was said in.
  let mic = null, listening = null, win = 0;
  const pending = [];
  const startWindow = () => {
    if (!mic || listening || stopped) return;
    const w = ++win;
    const l = mic.listen({ lang: L, autoStop: false });
    listening = l;
    pending.push(l.done.then((r) => {
      const said = lines.filter((x) => x.who !== NAME && x.win === w);
      const text = (r?.text || "").trim();
      if (!said.length || !text) return;
      said[0].whisper = text; // the whole window's words on its first line, the others emptied
      for (const x of said.slice(1)) x.whisper = "";
    }).catch(() => {}));
  };
  const stopWindow = () => { const l = listening; listening = null; l?.stop(); };
  const started = Date.now();
  // Gemini sends both transcripts in pieces, and the two sides can overlap (the learner's words often arrive while
  // Anna starts answering): each piece goes on the open line of its own speaker, so turns are not cut into each other.
  const say = (who, text) => {
    if (!text) return;
    const now = Date.now();
    let open = null;
    for (let i = lines.length - 1; i >= 0 && !open; i--) if (lines[i].who === who && !lines[i].done) open = lines[i];
    if (open) { open.text += text; open.t1 = now; }
    else lines.push(open = { who, text: text.trimStart(), t0: now, t1: now, win: listening ? win : 0 });
    if (who === NAME) caption.textContent = open.text;
    else heard.textContent = open.text;
  };
  const closeTurns = () => { for (const l of lines) l.done = true; };
  const setState = (st, text) => { them.dataset.state = st; if (text != null) status.textContent = text; };

  function cleanup() {
    stopped = true;
    clearInterval(tick);
    clearInterval(beat);
    stopWindow();
    capture?.stop(); capture = null;
    stream?.getTracks().forEach((tr) => tr.stop());
    const sock = ws; ws = null;
    if (sock && sock.readyState <= WebSocket.OPEN) sock.close(1000);
    const s = simli; simli = null;
    s?.stop?.().catch?.(() => {});
    out = null;
    player?.close(); player = null;
    face?.stop(); face = null;
    window.removeEventListener("pagehide", cleanup);
    mic?.close(); mic = null;
  }

  // The end screen: why it ended, the transcript (in memory only), back to the set-up page.
  async function end(reason = "") {
    if (stopped) return;
    stopWindow();
    cleanup();
    // The last pieces Whisper is still transcribing, then its words in place of Gemini's (step 8).
    if (pending.length) {
      setState("thinking", t("Finishing the transcript…"));
      await Promise.race([Promise.all(pending), new Promise((r) => setTimeout(r, WHISPER_WAIT_MS))]);
      for (const l of lines) if (typeof l.whisper === "string") l.text = l.whisper;
    }
    // The call took place and the learner answered: the written report (js/mock.js), as for the other interviewers.
    const answered = lines.filter((l) => l.who !== NAME && l.text.trim()).map((l) => l.text).join(" ");
    if (live && onReport && answered.split(/\s+/).length >= 15) {
      onReport(lines.map((l) => ({ who: l.who === NAME ? "interviewer" : "candidate", text: l.text.trim(), seconds: Math.round((l.t1 - l.t0) / 1000) })), reason);
      return;
    }
    const text = lines.filter((l) => l.text.trim()).map((l) => `${l.who === NAME ? NAME : t("You")}: ${l.text.trim()}`).join("\n\n");
    root.replaceChildren(h("div", { class: "panel grid gap-3", id: "mockLiveEnd" },
      h("h2", { class: "!mb-0" }, coach ? t("Coaching session ended") : t("Interview with {name} ended", { name: NAME })),
      reason ? h("p", { class: "text-sm", style: "color:var(--warn)" }, reason) : null,
      h("p", { class: "mute text-sm" }, live
        ? t("The feedback was given aloud at the end. The transcript below stays in this page only: download it to keep it.")
        : t("The call did not start.")),
      text ? h("details", { class: "text-sm rounded-lg p-3", style: "background:var(--soft)" },
        h("summary", { class: "cursor-pointer font-medium" }, t("Transcript")), h("p", { class: "mt-2 whitespace-pre-wrap" }, text)) : null,
      h("div", { class: "flex flex-wrap gap-2" },
        text ? h("button", { type: "button", class: "btn-ghost", onClick: () => download(`hellokhedma-${NAME.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.txt`, text) }, t("Download the transcript")) : null,
        h("button", { type: "button", class: "btn", onClick: () => onDone?.() }, t("Back to the set-up")))));
  }

  const toSimli = (pcm) => {
    if (!pcm.length) return;
    try { simli?.sendAudioData(pcm); } catch (err) { console.warn("Simli dropped audio:", err); }
  };
  function onMessage(msg) {
    const c = msg.serverContent;
    if (c) {
      for (const part of c.modelTurn?.parts || []) {
        const b = part.inlineData;
        if (!b?.data || (b.mimeType && !b.mimeType.startsWith("audio/pcm"))) continue;
        if (player) { const from = player.push(b.data, b.mimeType); turnFrom ??= from; }
        else if (out) toSimli(out.push(b.data, b.mimeType));
      }
      if (c.inputTranscription?.text) say(t("You"), c.inputTranscription.text);
      if (c.outputTranscription?.text) { say(NAME, c.outputTranscription.text); face?.say(c.outputTranscription.text, turnFrom ?? performance.now()); }
      if (c.interrupted) { out?.reset(); simli?.ClearBuffer?.(); player?.reset(); face?.clear(); turnFrom = null; closeTurns(); }
      else if (c.turnComplete || c.generationComplete) { if (out) toSimli(out.flush()); if (c.turnComplete) { closeTurns(); turnFrom = null; } }
    }
    if (msg.goAway) goAway = true;
  }

  // Nadhem (step 9): his 3D face (or still picture) and the page's own audio player; speaking while his queued audio is
  // still being heard, and Whisper listens in between, as with Simli's speaking / silent events for Anna.
  function start3d() {
    player = new PcmPlayer(24000);
    player.resume().catch(() => {});
    if (model) {
      import("./interviewer3d.js").then((m) => m.mount3d(stage, model, L)).then((f) => {
        if (!f) { stage.remove(); return; }
        if (stopped) { f.stop(); return; }
        face = f;
        them.classList.add("mock-them-3d", "mock-them-office"); // his office behind him, as in the mock interview room
      }).catch(() => stage.remove());
    }
    let was = null;
    beat = setInterval(() => {
      if (!live || !player) return;
      const on = player.playing();
      if (on === was) return;
      was = on;
      if (on) { stopWindow(); setState("speaking", t("{name} is speaking…", { name: NAME })); }
      // The sound stopped: so does the mouth, even if words of Gemini's transcript are still queued (Amal's feedback,
      // 2026-12-05: the mouth went on after the voice; the transcript's timing is only an estimate of the audio's).
      else { startWindow(); setState("listening", t("Listening…")); face?.clear(); }
    }, 200);
  }

  async function startSimli(tk) {
      // Anna's face first: she must be on screen before she says anything.
      const { SimliClient, LogLevel } = await import("./vendor/simli/simli-client.mjs");
      if (stopped) return;
      const s = new SimliClient(tk.simli, video, audio, null, LogLevel.ERROR);
      s.on("error", (detail) => { if (simli === s) end(t("Anna's video stopped: {msg}", { msg: String(detail) })); });
      s.on("stop", () => { if (simli === s) end(t("Anna's video session ended.")); });
      s.on("speaking", () => { if (simli === s) { stopWindow(); setState("speaking", t("{name} is speaking…", { name: NAME })); } });
      s.on("silent", () => { if (simli === s && live) { startWindow(); setState("listening", t("Listening…")); } });
      simli = s;
      await s.start();
      if (stopped) return;
      them.classList.add("mock-them-3d"); // the video replaces the picture
      out = new GeminiToSimli();
  }

  async function run() {
    window.addEventListener("pagehide", cleanup);
    try {
      if (video3d) start3d(); // inside the click's activation: the audio context may start
      const tk = await tokens(coach
        ? { mode: "coach", who: NAME, lang: L, path: p.id, level: opts.level, question: coach.question, draft: coach.draft || "" }
        : { who, lang: L, path: p.id, level: opts.level, focus: opts.focus, style: opts.style });
      if (stopped) return;
      const seconds = Number(tk.seconds) || 600;
      if (!video3d) { await startSimli(tk); if (stopped) return; }

      // Gemini Live, with the single-use token (prompt, voice and model are locked in it).
      const sock = new WebSocket(`${GEMINI_WS}?access_token=${encodeURIComponent(tk.gemini)}`);
      sock.binaryType = "arraybuffer";
      ws = sock;
      let ready = false, done, failed;
      const setup = new Promise((res, rej) => { done = res; failed = rej; });
      sock.onopen = () => sock.send(JSON.stringify({ setup: { model: `models/${tk.model}` } }));
      sock.onmessage = (ev) => {
        if (ws !== sock) return;
        let msg;
        try { msg = JSON.parse(typeof ev.data === "string" ? ev.data : utf8.decode(ev.data)); } catch { return; }
        if (msg?.setupComplete && !ready) { ready = true; done(); }
        if (msg && typeof msg === "object") onMessage(msg);
      };
      sock.onclose = (ev) => {
        const why = goAway ? t("The call reached the voice service's time limit.") : ev.code === 1000 && !ev.reason ? "" : closeMessage(ev.code, ev.reason);
        if (!ready) { failed(new Error(why || closeMessage(ev.code, ev.reason))); return; }
        if (ws === sock) end(why);
      };
      const timeout = setTimeout(() => failed(new Error(t("The voice service did not answer in time."))), SETUP_TIMEOUT_MS);
      try { await setup; } finally { clearTimeout(timeout); }
      if (stopped) return;

      capture = await startMicCapture(stream, PCM_16K, MIC_CHUNK_MS, (pcm) => {
        if (ws !== sock || sock.readyState !== WebSocket.OPEN) return;
        sock.send(JSON.stringify({ realtimeInput: { audio: { data: bytesToBase64(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)), mimeType: `audio/pcm;rate=${PCM_16K}` } } }));
      });
      if (stopped) { capture.stop(); return; }
      // Whisper on the same microphone (step 8): its engine loads in the background (cached after the first time).
      if (voiceSupported()) {
        loadEngine().catch((err) => console.warn("Speech engine:", err?.message));
        mic = await openMic(stream).catch((err) => { console.warn("Whisper microphone:", err?.message); return null; });
      }
      sock.send(JSON.stringify({ realtimeInput: { text: L === "fr" ? "Bonjour !" : "Hello!" } })); // greets first, in the interview language
      live = true;
      setState("listening", t("{name} is starting…", { name: NAME }));
      let warned = false;
      const show = () => {
        const left = seconds - Math.round((Date.now() - started) / 1000);
        timer.textContent = t("{time} left", { time: mmss(left) });
        if (!warned && left <= TIME_CHECK_S && ws?.readyState === WebSocket.OPEN) { warned = true; ws.send(JSON.stringify({ realtimeInput: { text: "[time check]" } })); }
        if (left <= 0) end(t("Time is up: the live call lasts {n} minutes.", { n: Math.round(seconds / 60) }));
      };
      show();
      tick = setInterval(show, 1000);
    } catch (err) {
      if (stopped) return;
      console.error("Live interview:", err);
      const msgs = coach ? { ...ERRORS, limit: "Daily limit reached ({n} live coaching sessions a day). Try again tomorrow, or ask for written AI feedback." } : ERRORS;
      end(msgs[err.code] ? t(msgs[err.code], { n: err.n || 3 }) : err?.message || String(err));
    }
  }
  run();
  return { stop: () => cleanup() };
}
