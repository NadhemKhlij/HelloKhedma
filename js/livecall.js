// The mock interview's live interviewers (#/mock, js/mock.js opens them; owner's choices 2026-12-04): a real-time spoken
// conversation with Google's Gemini Live (speech in, speech out). Signed-in users only, after a consent box each time
// (js/mock.js). Unlike the other modes, the learner's voice leaves the device: it streams live to Google.
//   - Anna, live video (beta): an AI-generated face by Simli (simli.com, paid per minute) speaks Gemini's voice; Simli
//     gets her voice and sends back the video with the lip-synced voice.
//   - Nadhem, live conversation (beta): his 3D face (js/interviewer3d.js, drawn in the browser) speaks Gemini's voice,
//     played here (js/liveaudio.js PcmPlayer); the mouth follows Gemini's transcript of his words from the time their
//     audio plays (interviewer3d say()). No Simli. No WebGL or reduced motion: his still picture, the voice goes on.
// HelloKhedma records and stores nothing of the call.
//   1. The live-interview function (daily limits LIVE_DAILY_LIMIT / LIVE_3D_DAILY_LIMIT, counts "mock_live") checks the
//      account and mints short-lived tokens: Gemini's single-use token, locked on the server to the prompt (with the
//      set-up page's path, level, type, style and language), model and voice; for Anna also Simli's session.
//   2. Anna: Simli starts first (js/vendor/simli/, scripts/copy-simli.mjs; loaded only here): start() resolves when she is
//      on screen. Nadhem: the 3D face loads while the call connects. 3. Then the Gemini Live WebSocket opens with the
//      token; the microphone streams PCM16 16 kHz to it (js/liveaudio.js) and the interviewer greets first.
//   4. Gemini's voice (PCM16 24 kHz): Anna → resampled to 16 kHz and sent to Simli (the learner hears Simli's in-sync
//      voice); Nadhem → played in the page. Barge-in clears what is not yet heard.
//   5. Captions: Gemini's transcripts of both sides (shown live, kept in memory for the end screen and "Download the
//      transcript"; never saved). 6. Time: the call stops after `seconds` (10 min, also capped by the token and Simli);
//      90 s before, "[time check]" asks for the feedback. End button, leaving the page, or a service ending the session
//      stops everything (microphone included).
// Ported from Simli's Gemini starter (github.com/simliai/create-simli-app-gemini, app/SimliGemini.tsx, MIT).
// openLive(root, { p, opts, stream, onDone, who = "Anna", still, model }) → { stop() }; `stream` is the microphone, opened in
// the click (echo cancellation on), stopped here; `still` the picture shown until the face is ready; `model` Nadhem's 3D
// model (mock.js INTERVIEWERS). onDone() runs when the learner leaves the end screen.
import { h, download } from "./lib.js";
import { t, lang } from "./i18n.js";
import { sb } from "./supabase.js";
import { GeminiToSimli, PcmPlayer, PCM_16K, bytesToBase64, startMicCapture } from "./liveaudio.js";

const GEMINI_WS = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";
const MIC_CHUNK_MS = 40, SETUP_TIMEOUT_MS = 15_000, TIME_CHECK_S = 90;
const utf8 = new TextDecoder();
const L = lang === "fr" ? "fr" : "en";
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;

const ERRORS = {
  signed_out: "Sign in to use the live interviewer.",
  limit: "Daily limit reached ({n} live interviews a day). Try again tomorrow, or choose Sarah or Nadhem.",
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

export function openLive(root, { p, opts, stream, onDone, who = "Anna", still = "icons/interviewers/anna.svg", model = null }) {
  const name = who, video3d = who !== "Anna"; // Anna: Simli's video; Nadhem: his 3D face in the page
  const stage = h("div", { class: "mock-3d", "aria-hidden": "true" });
  const video = video3d ? null : h("video", { autoplay: true, playsinline: true, class: "mock-live-video" });
  const audio = video3d ? null : h("audio", { autoplay: true });
  if (video) stage.append(video);
  const them = h("div", { class: "mock-tile mock-them mock-them-live", "data-state": "thinking" },
    h("span", { class: "mock-portrait", "aria-hidden": "true" }, h("img", { src: still, alt: "", class: "mock-face", decoding: "async" })),
    stage, audio,
    h("span", { class: "mock-name" }, name, h("span", { class: "mute" }, ` · ${t("AI-generated interviewer")}`)),
    h("span", { class: "mock-dots", "aria-hidden": "true" }, h("span"), h("span"), h("span")));
  const status = h("p", { class: "mock-status", role: "status" }, t("Connecting to {name}…", { name }));
  const caption = h("p", { class: "mock-caption", "aria-live": "polite" });
  const heard = h("p", { class: "mock-live", "aria-label": t("What {name} heard", { name }) });
  const timer = h("span", { class: "mute text-sm tabular-nums" });
  const endBtn = h("button", { type: "button", class: "btn-ghost", onClick: () => end() }, t("End the interview"));
  root.replaceChildren(h("div", { class: "mock-room grid gap-3" },
    h("div", { class: "flex flex-wrap items-center gap-2" },
      h("span", { class: "chip" }, video3d ? t("🎙️ Live conversation (beta)") : t("🎥 Live video (beta)")), h("span", { class: "chip" }, p.name), timer,
      h("span", { class: "ml-auto flex flex-wrap gap-2" }, endBtn)),
    h("div", { class: "mock-stage" }, them),
    status, caption, heard,
    h("p", { class: "mute text-xs" }, video3d
      ? t("{name} is an AI interviewer with a 3D face drawn in your browser. Your voice goes live to Google (Gemini); HelloKhedma records nothing. Talk normally: you can interrupt.", { name })
      : t("Anna is an AI-generated interviewer. Your voice goes live to Google (Gemini) and Anna's voice to Simli to make her video; HelloKhedma records nothing. Talk normally: you can interrupt her."))));

  let simli = null, ws = null, capture = null, out = null, player = null, face = null, tick = null, beat = null;
  let stopped = false, live = false, goAway = false, turnFrom = null;
  const lines = []; // [{ who: name | "You", text }]
  const started = Date.now();
  const say = (by, text) => {
    if (!text) return;
    const last = lines[lines.length - 1];
    if (last && last.who === by && !last.done) last.text += text;
    else lines.push({ who: by, text: text.trimStart() });
    if (by === name) caption.textContent = lines[lines.length - 1].text;
    else heard.textContent = lines[lines.length - 1].text;
  };
  const closeTurns = () => { for (const l of lines) l.done = true; };
  const setState = (st, text) => { them.dataset.state = st; if (text != null) status.textContent = text; };

  function cleanup() {
    stopped = true;
    clearInterval(tick);
    clearInterval(beat);
    capture?.stop(); capture = null;
    stream?.getTracks().forEach((tr) => tr.stop());
    const sock = ws; ws = null;
    if (sock && sock.readyState <= WebSocket.OPEN) sock.close(1000);
    const s = simli; simli = null;
    s?.stop?.().catch?.(() => {});
    player?.close(); player = null;
    face?.stop(); face = null;
    out = null;
    window.removeEventListener("pagehide", cleanup);
  }

  // The end screen: why it ended, the transcript (in memory only), back to the set-up page.
  function end(reason = "") {
    if (stopped) return;
    cleanup();
    const text = lines.filter((l) => l.text.trim()).map((l) => `${l.who === name ? name : t("You")}: ${l.text.trim()}`).join("\n\n");
    root.replaceChildren(h("div", { class: "panel grid gap-3", id: "mockLiveEnd" },
      h("h2", { class: "!mb-0" }, t("Interview with {name} ended", { name })),
      reason ? h("p", { class: "text-sm", style: "color:var(--warn)" }, reason) : null,
      h("p", { class: "mute text-sm" }, live
        ? t("The feedback was given aloud at the end. The transcript below is Gemini's, in this page only: download it to keep it.")
        : t("The call did not start.")),
      text ? h("details", { class: "text-sm rounded-lg p-3", style: "background:var(--soft)" },
        h("summary", { class: "cursor-pointer font-medium" }, t("Transcript")), h("p", { class: "mt-2 whitespace-pre-wrap" }, text)) : null,
      h("div", { class: "flex flex-wrap gap-2" },
        text ? h("button", { type: "button", class: "btn-ghost", onClick: () => download(`hellokhedma-${name.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.txt`, text) }, t("Download the transcript")) : null,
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
      if (c.outputTranscription?.text) { say(name, c.outputTranscription.text); face?.say(c.outputTranscription.text, turnFrom ?? performance.now()); }
      if (c.interrupted) { out?.reset(); simli?.ClearBuffer?.(); player?.reset(); face?.clear(); turnFrom = null; closeTurns(); }
      else if (c.turnComplete || c.generationComplete) {
        if (out) toSimli(out.flush());
        if (c.turnComplete) { closeTurns(); turnFrom = null; }
      }
    }
    if (msg.goAway) goAway = true;
  }

  async function startSimli(tk) {
    const { SimliClient, LogLevel } = await import("./vendor/simli/simli-client.mjs");
    if (stopped) return;
    const s = new SimliClient(tk.simli, video, audio, null, LogLevel.ERROR);
    s.on("error", (detail) => { if (simli === s) end(t("Anna's video stopped: {msg}", { msg: String(detail) })); });
    s.on("stop", () => { if (simli === s) end(t("Anna's video session ended.")); });
    s.on("speaking", () => { if (simli === s) setState("speaking", t("{name} is speaking…", { name })); });
    s.on("silent", () => { if (simli === s && live) setState("listening", t("Listening…")); });
    simli = s;
    await s.start();
    if (!stopped) them.classList.add("mock-them-3d"); // the video replaces the picture
    out = new GeminiToSimli();
  }

  // Nadhem: his 3D face (or his still picture) and the page's own audio player.
  function start3d() {
    player = new PcmPlayer(24000);
    player.resume().catch(() => {});
    if (model) {
      import("./interviewer3d.js").then((m) => m.mount3d(stage, model, L)).then((f) => {
        if (!f) { stage.remove(); return; }
        if (stopped) { f.stop(); return; }
        face = f;
        them.classList.add("mock-them-3d");
      }).catch(() => stage.remove());
    }
    let was = null;
    beat = setInterval(() => { // speaking while queued audio is still being heard
      if (!live || !player) return;
      const now = player.playing();
      if (now === was) return;
      was = now;
      if (now) setState("speaking", t("{name} is speaking…", { name }));
      else { setState("listening", t("Listening…")); if (face?.head) face.head.isSpeaking = false; }
    }, 200);
  }

  async function run() {
    window.addEventListener("pagehide", cleanup);
    try {
      if (video3d) start3d(); // inside the click's activation: the audio context may start
      const tk = await tokens({ who, lang: L, path: p.id, level: opts.level, focus: opts.focus, style: opts.style });
      if (stopped) return;
      const seconds = Number(tk.seconds) || 600;
      if (!video3d) { await startSimli(tk); if (stopped) return; } // Anna on screen before she says anything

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
      sock.send(JSON.stringify({ realtimeInput: { text: L === "fr" ? "Bonjour !" : "Hello!" } })); // the interviewer greets first, in the interface language
      live = true;
      setState("listening", t("{name} is starting…", { name }));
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
      end(ERRORS[err.code] ? t(ERRORS[err.code], { n: err.n || 2 }) : err?.message || String(err));
    }
  }
  run();
  return { stop: () => cleanup() };
}
