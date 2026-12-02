// Voice answers of the mock interview (#/mock, js/mock.js): the microphone is read in the browser (AudioWorklet,
// js/speechworklet.js), pauses are detected from the loudness, and each piece of speech is turned into text on the
// device by Whisper (js/speechworker.js, engine and model served by this site from js/vendor/whisper/). The audio is
// never uploaded or kept: only the text goes back to the page.
// - voiceSupported()        -> the browser can do it (microphone, AudioWorklet, module workers)
// - loadEngine()            -> Promise, loads the speech model once (about 100 MB the first time, then cached by the
//                              browser); engineReady() says whether it is loaded
// - openMic(stream | Promise<stream>) -> { listen(opts), close() }: call it in the click that starts the interview, with
//                              getUserMedia()'s promise (iPhone only lets an AudioContext start from a tap), then
//                              listen() for each answer; close() does not stop the stream's tracks (the page does)
//   listen({ lang, autoStop, onLevel, onText, onPause, onNoSpeech }) -> { stop(), done }
//     lang "fr" | "en"; autoStop: stop after AUTO_STOP_MS of silence once the person has spoken (hands-free);
//     onLevel(0..1) for the meter; onText(text so far) as pieces are transcribed while the person speaks (so the wait
//     at the end is only the last piece); onPause(ms left before the auto-stop | null); onNoSpeech() once when nothing
//     is heard for NO_SPEECH_MS. done / stop() resolve to { text, seconds, speakingSeconds, pauses, error? }:
//     seconds = from the first word to the last, pauses = silences of LONG_PAUSE_MS or more inside the answer.
// Nothing of the microphone is ever played: the tap goes to the output through a gain of 0 (js/mock.js gives the camera
// tile the video tracks only).
// Whisper tends to drop hesitations ("euh", "um"), so filler counts made from its text are a minimum (said in the report).
const TARGET_RATE = 16000;
const SEG_PAUSE_MS = 700, SEG_MIN_VOICED_MS = 1200, SEG_MAX_MS = 25000, PRE_ROLL_MS = 400;
export const AUTO_STOP_MS = 3500, LONG_PAUSE_MS = 1500, NO_SPEECH_MS = 12000, MAX_ANSWER_MS = 4 * 60_000;
const LOAD_MS = 15 * 60_000, RUN_MS = 120_000;
// What Whisper writes on near-silence (subtitle credits, "thank you") is dropped.
const HALLUCINATION = /sous-titr|amara\.org|merci d'avoir regard|thanks? (you )?for watching|subtitles? by|^\W*(merci|thank you)\W*$/i;

let worker = null, ready = null, loaded = false, seq = 0, queue = Promise.resolve();
const pending = new Map();

export const voiceSupported = () => !!(navigator.mediaDevices?.getUserMedia && window.AudioWorkletNode && window.Worker
  && (window.AudioContext || window.webkitAudioContext));
export const engineReady = () => loaded;

function startWorker() {
  worker = new Worker(new URL("./speechworker.js", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }) => { const p = pending.get(data?.id); if (p) { pending.delete(data.id); p(data); } };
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

  function listen({ lang = "en", autoStop = true, onLevel, onText, onPause, onNoSpeech } = {}) {
    current?.stop();
    const node = new AudioWorkletNode(ctx, "hk-mic-tap");
    source.connect(node);
    // Connected to the output so every browser keeps it running, through a gain of 0: the microphone never reaches the
    // speakers, whatever a browser does with a worklet that writes nothing.
    const silent = ctx.createGain();
    silent.gain.value = 0;
    node.connect(silent).connect(ctx.destination);
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    let floor = null, elapsed = 0, started = false, firstAt = 0, lastAt = 0, silence = 0, pauses = 0, hinted = false;
    let chunks = [], segMs = 0, segVoiced = 0, finished = false, failed = null;
    const texts = [], jobs = [];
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

    const end = async () => {
      if (finished) return done;
      finished = true;
      node.port.onmessage = null;
      try { source.disconnect(node); node.disconnect(); silent.disconnect(); } catch { /* already disconnected */ }
      flush();
      onPause?.(null);
      await Promise.all(jobs);
      const text = texts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
      finish({ text, seconds: started ? Math.max(1, (lastAt - firstAt) / 1000) : 0, speakingSeconds: started ? (lastAt - firstAt) / 1000 : 0,
        pauses, ...(failed && !text ? { error: failed } : {}) });
      if (current?.done === done) current = null;
      return done;
    };

    node.port.onmessage = ({ data }) => {
      if (finished) return;
      const ms = data.samples.length / ctx.sampleRate * 1000, rms = data.rms;
      elapsed += ms;
      // Background noise level, learned from the quiet frames; speech is clearly above it.
      if (floor === null) floor = rms;
      else floor = rms < floor * 2 ? floor * 0.95 + rms * 0.05 : floor * 0.999 + rms * 0.001;
      const speech = rms > Math.max(0.012, floor * 2.5);
      onLevel?.(Math.min(1, rms * 8));
      chunks.push(data.samples); segMs += ms;
      if (speech) {
        if (!started) { started = true; firstAt = elapsed - ms; }
        if (silence >= LONG_PAUSE_MS) pauses++;
        silence = 0; lastAt = elapsed; segVoiced += ms;
        onPause?.(null);
      } else {
        silence += ms;
        if (!started) { // keep only a short lead-in before the first word
          while (chunks.length > 1 && segMs - chunks[0].length / ctx.sampleRate * 1000 > PRE_ROLL_MS) {
            segMs -= chunks.shift().length / ctx.sampleRate * 1000;
          }
          if (!hinted && elapsed > NO_SPEECH_MS) { hinted = true; onNoSpeech?.(); }
        } else if (autoStop && silence > 1200) onPause?.(Math.max(0, AUTO_STOP_MS - silence));
      }
      if ((silence >= SEG_PAUSE_MS && segVoiced >= SEG_MIN_VOICED_MS) || segMs >= SEG_MAX_MS) flush();
      if ((autoStop && started && silence >= AUTO_STOP_MS) || elapsed >= MAX_ANSWER_MS) end();
    };
    current = { stop: end, done };
    return current;
  }

  return {
    listen,
    close() {
      current?.stop();
      try { source.disconnect(); } catch { /* already */ }
      ctx.close().catch(() => {});
    },
  };
}
