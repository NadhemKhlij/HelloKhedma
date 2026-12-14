// Voice answers of the mock interview (#/mock, js/mock.js): the microphone is read in the browser (AudioWorklet,
// js/speechworklet.js), pauses are detected from the loudness, and each piece of speech is turned into text on the
// device by Whisper (js/speechworker.js, engine and model served by this site from js/vendor/whisper/). The audio is
// never uploaded or kept: only the text goes back to the page.
// - voiceSupported()        -> the browser can do it (microphone, AudioWorklet, module workers)
// - loadEngine()            -> Promise, loads the speech model once (about 100 MB the first time, then cached by the
//                              browser); engineReady() says whether it is loaded; onEngineProgress(fn(0..1)) -> unsubscribe,
//                              the download progress while it loads
// - openMic(stream | Promise<stream>) -> { listen(opts), monitor(opts), close() }: call it in the click that starts the
//                              interview (or the microphone check), with getUserMedia()'s promise (iPhone only lets an
//                              AudioContext start from a tap), then listen() for each answer; close() does not stop the
//                              stream's tracks (the page does)
//   listen({ lang, autoStop, onLevel, onHeard, onText, onPause, onNoSpeech }) -> { stop(), done }
//     lang "fr" | "en"; autoStop: stop after AUTO_STOP_MS of silence once the person has spoken (hands-free);
//     onLevel(0..1, a loudness scale that shows quiet microphones too) for the meter; onHeard() once, at the first words;
//     onText(text so far) as pieces are transcribed while the person speaks (so the wait at the end is only the last
//     piece); onPause(ms left before the auto-stop | null); onNoSpeech(quiet) once when no words are heard for
//     NO_SPEECH_MS (quiet = something was heard, but softly); onStop() when listening ends (by hand or after the pause),
//     before the last piece is transcribed. done / stop() resolve to { text, seconds, speakingSeconds,
//     pauses, tone, error? }: seconds = from the first word to the last, pauses = silences of LONG_PAUSE_MS or more inside the
//     answer, tone = how much the pitch moved and how loud the voice was (js/voicetone.js, from the speech blocks; null
//     when too little was voiced). A quiet voice that never reached the speech level is still transcribed when the person stops by hand.
//   monitor({ onLevel, onHeard }) -> { stop() }: the microphone check (level and "heard"), nothing transcribed.
// Speech = louder than both a small fixed level and 2.5 x the background noise learned from the quiet moments
// (nextFloor, isSpeech: pure, exported for the smoke test).
// Nothing of the microphone is ever played: the tap goes to the output through a gain of 0 (js/mock.js gives the camera
// tile the video tracks only).
// Whisper tends to drop hesitations ("euh", "um"), so filler counts made from its text are a minimum (said in the report).
import { toneTracker } from "./voicetone.js";

const TARGET_RATE = 16000;
const SEG_PAUSE_MS = 700, SEG_MIN_VOICED_MS = 1200, SEG_MAX_MS = 25000, PRE_ROLL_MS = 400, QUIET_KEEP_MS = 30_000;
const SPEECH_MIN = 0.006, SOFT_MIN = 0.0025, HEARD_MS = 250;
export const AUTO_STOP_MS = 3500, LONG_PAUSE_MS = 1500, NO_SPEECH_MS = 12000, MAX_ANSWER_MS = 4 * 60_000;
const LOAD_MS = 15 * 60_000, RUN_MS = 120_000;
// What Whisper writes on near-silence (subtitle credits, "thank you") is dropped.
const HALLUCINATION = /sous-titr|amara\.org|merci d'avoir regard|thanks? (you )?for watching|subtitles? by|^\W*(merci|thank you)\W*$/i;

let worker = null, ready = null, loaded = false, seq = 0, queue = Promise.resolve(), progress = null;
const pending = new Map(), progressFns = new Set();

export const voiceSupported = () => !!(navigator.mediaDevices?.getUserMedia && window.AudioWorkletNode && window.Worker
  && (window.AudioContext || window.webkitAudioContext));
export const engineReady = () => loaded;
export function onEngineProgress(fn) {
  progressFns.add(fn);
  if (progress != null) fn(progress);
  return () => progressFns.delete(fn);
}
const setProgress = (v) => { progress = v; progressFns.forEach((fn) => fn(v)); };

function startWorker() {
  worker = new Worker(new URL("./speechworker.js", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }) => {
    if (data?.progress != null) { setProgress(data.progress); return; }
    const p = pending.get(data?.id); if (p) { pending.delete(data.id); p(data); }
  };
  worker.onerror = () => { for (const p of pending.values()) p({ error: "load" }); pending.clear(); };
}
function send(msg, ms) {
  const id = ++seq;
  return new Promise((resolve) => {
    const timer = setTimeout(() => { pending.delete(id); resolve({ error: "timeout" }); }, ms);
    pending.set(id, (d) => { clearTimeout(timer); resolve(d); });
    worker.postMessage({ id, ...msg }, msg.audio ? [msg.audio.buffer] : []);
  });
}

export function loadEngine() {
  if (ready) return ready;
  if (!worker) startWorker();
  ready = send({ type: "load" }, LOAD_MS).then((d) => {
    if (d.error) { worker?.terminate(); worker = null; ready = null; throw new Error(d.error); }
    loaded = true;
    setProgress(1);
    return true;
  });
  return ready;
}

// One piece at a time: the worker runs one transcription after the other.
function transcribe(audio, lang) {
  const job = queue.then(() => loadEngine()).then(() => send({ type: "transcribe", audio, lang: lang === "fr" ? "french" : "english" }, RUN_MS));
  queue = job.catch(() => {});
  return job.then((d) => {
    if (d.error) throw new Error(d.error);
    const text = String(d.text || "").trim();
    return HALLUCINATION.test(text) ? "" : text;
  });
}

// Linear resampling to 16 kHz mono (enough for speech).
function resample(chunks, rate) {
  const total = chunks.reduce((n, c) => n + c.length, 0), input = new Float32Array(total);
  let at = 0;
  for (const c of chunks) { input.set(c, at); at += c.length; }
  if (rate === TARGET_RATE) return input;
  const out = new Float32Array(Math.floor(total * TARGET_RATE / rate)), step = rate / TARGET_RATE;
  for (let i = 0; i < out.length; i++) {
    const x = i * step, i0 = Math.floor(x), f = x - i0;
    out[i] = (input[i0] ?? 0) * (1 - f) + (input[i0 + 1] ?? input[i0] ?? 0) * f;
  }
  return out;
}

// Loudness on a decibel scale for the meters: -60 dB (silence) -> 0, -10 dB (loud) -> 1, so a quiet microphone shows too.
const levelOf = (rms) => Math.max(0, Math.min(1, (20 * Math.log10(rms + 1e-6) + 60) / 50));
// Background noise, learned from the quiet frames: it falls fast to the quiet moments (so a person already talking when
// the microphone opens is not taken for background noise for long), follows small changes, and rises slowly.
export const nextFloor = (floor, rms) => floor === null ? rms : rms < floor ? floor * 0.7 + rms * 0.3
  : rms < floor * 2 ? floor * 0.95 + rms * 0.05 : floor * 0.999 + rms * 0.001;
export const isSpeech = (rms, floor) => rms > Math.max(SPEECH_MIN, floor * 2.5);
const isSoft = (rms, floor) => rms > Math.max(SOFT_MIN, floor * 1.8);

export async function openMic(streamOrPromise) {
  // The context is created before the first await, so still inside the tap (iPhone), even while the permission asks.
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  const resumed = ctx.state === "suspended" ? ctx.resume().catch(() => {}) : null;
  let stream;
  try { stream = await streamOrPromise; } catch (err) { ctx.close().catch(() => {}); throw err; }
  await resumed;
  await ctx.audioWorklet.addModule(new URL("./speechworklet.js", import.meta.url));
  const source = ctx.createMediaStreamSource(stream);
  let current = null;

  // The microphone tap (js/speechworklet.js). Connected to the output so every browser keeps it running, through a gain
  // of 0: the microphone never reaches the speakers, whatever a browser does with a worklet that writes nothing.
  function tap(onFrame) {
    const node = new AudioWorkletNode(ctx, "hk-mic-tap");
    const silent = ctx.createGain();
    silent.gain.value = 0;
    source.connect(node);
    node.connect(silent).connect(ctx.destination);
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    node.port.onmessage = ({ data }) => onFrame(data);
    return () => {
      node.port.onmessage = null;
      try { source.disconnect(node); node.disconnect(); silent.disconnect(); } catch { /* already disconnected */ }
    };
  }

  function monitor({ onLevel, onHeard } = {}) {
    current?.stop();
    let floor = null, voiced = 0, heard = false, stopped = false;
    const untap = tap((data) => {
      if (stopped) return;
      const rms = data.rms, ms = data.samples.length / ctx.sampleRate * 1000;
      floor = nextFloor(floor, rms);
      onLevel?.(levelOf(rms));
      voiced = isSpeech(rms, floor) ? voiced + ms : Math.max(0, voiced - ms / 2);
      if (!heard && voiced >= HEARD_MS) { heard = true; onHeard?.(); }
    });
    const stop = () => {
      if (stopped) return;
      stopped = true;
      untap();
      if (current?.stop === stop) current = null;
    };
    current = { stop, done: Promise.resolve() };
    return { stop };
  }

  function listen({ lang = "en", autoStop = true, onLevel, onHeard, onText, onPause, onNoSpeech, onStop } = {}) {
    current?.stop();
    let floor = null, elapsed = 0, started = false, firstAt = 0, lastAt = 0, silence = 0, pauses = 0, hinted = false, soft = 0;
    let chunks = [], segMs = 0, segVoiced = 0, finished = false, failed = null;
    const texts = [], jobs = [], tone = toneTracker();
    let finish;
    const done = new Promise((resolve) => { finish = resolve; });

    const flush = () => {
      if (segVoiced >= 300 && chunks.length) {
        const i = texts.length;
        texts.push("");
        jobs.push(transcribe(resample(chunks, ctx.sampleRate), lang)
          .then((text) => { texts[i] = text; onText?.(texts.filter(Boolean).join(" ")); })
          .catch((err) => { failed = err.message || "failed"; }));
      }
      chunks = []; segMs = 0; segVoiced = 0;
    };

    const end = async (byHand = false) => {
      if (finished) return done;
      finished = true;
      untap();
      onStop?.();
      // Stopped by hand after speaking too softly for the speech level: the kept audio is transcribed all the same.
      if (byHand && !started && soft >= 600 && chunks.length) {
        started = true; firstAt = Math.max(0, elapsed - segMs); lastAt = elapsed; segVoiced = soft;
      }
      flush();
      onPause?.(null);
      await Promise.all(jobs);
      const text = texts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
      finish({ text, seconds: started ? Math.max(1, (lastAt - firstAt) / 1000) : 0, speakingSeconds: started ? (lastAt - firstAt) / 1000 : 0,
        pauses, tone: started ? tone.result() : null, ...(failed && !text ? { error: failed } : {}) });
      if (current?.done === done) current = null;
      return done;
    };

    const untap = tap((data) => {
      if (finished) return;
      const ms = data.samples.length / ctx.sampleRate * 1000, rms = data.rms;
      elapsed += ms;
      floor = nextFloor(floor, rms);
      const speech = isSpeech(rms, floor);
      onLevel?.(levelOf(rms));
      chunks.push(data.samples); segMs += ms;
      if (speech) {
        if (!started) {
          started = true; firstAt = elapsed - ms;
          // Only a short lead-in before the first word (the quiet audio kept until now is not needed).
          while (chunks.length > 1 && segMs - chunks[0].length / ctx.sampleRate * 1000 > PRE_ROLL_MS) {
            segMs -= chunks.shift().length / ctx.sampleRate * 1000;
          }
          onHeard?.();
        }
        if (silence >= LONG_PAUSE_MS) pauses++;
        tone.add(data.samples, ctx.sampleRate, rms);
        silence = 0; lastAt = elapsed; segVoiced += ms;
        onPause?.(null);
      } else {
        silence += ms;
        if (!started) { // before the first word: up to QUIET_KEEP_MS kept, for a voice too soft for the speech level
          if (isSoft(rms, floor)) soft += ms;
          while (chunks.length > 1 && segMs - chunks[0].length / ctx.sampleRate * 1000 > QUIET_KEEP_MS) {
            segMs -= chunks.shift().length / ctx.sampleRate * 1000;
          }
          if (!hinted && elapsed > NO_SPEECH_MS) { hinted = true; onNoSpeech?.(soft >= 600); }
        } else if (autoStop && silence > 1200) onPause?.(Math.max(0, AUTO_STOP_MS - silence));
      }
      if (started && ((silence >= SEG_PAUSE_MS && segVoiced >= SEG_MIN_VOICED_MS) || segMs >= SEG_MAX_MS)) flush();
      if ((autoStop && started && silence >= AUTO_STOP_MS) || elapsed >= MAX_ANSWER_MS) end();
    });
    current = { stop: () => end(true), done };
    return current;
  }

  return {
    listen,
    monitor,
    close() {
      current?.stop();
      try { source.disconnect(); } catch { /* already */ }
      ctx.close().catch(() => {});
    },
  };
}
