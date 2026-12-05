// The mock interview's 3D interviewer (#/mock, js/mock.js; owner's choice 2026-12-03: Nadhem, an avatar of HelloKhedma's
// founder made with Avaturn, prepared in the private repository 3D-AVATAR: mouth shapes built from its face shapes,
// compressed to 1.8 MB, resting head and eyes set there). TalkingHead (MIT) draws it with three.js (MIT), both served
// by the site (js/vendor/, scripts/copy-talkinghead.mjs; index.html maps "three"), loaded only when this interviewer is
// in the room. The browser's own voice still speaks: TalkingHead's English / French rules turn each word into mouth
// shapes (visemes), timed by the voice's word events when it sends them, otherwise by the syllables of the sentence
// (same timing as the drawn interviewers' mouth, mock.js lips()). Everything runs on the device; nothing is sent.
// Live conversation (js/livecall.js, 2026-12-04): Gemini Live speaks instead of the browser voice; say(text, from) queues
// the words of each streamed transcript piece one after the other, from the time its audio plays; clear() on barge-in
// and as soon as the audio stops playing (livecall.js), so the mouth never moves without sound.
// mount3d(el, model, lang) → a controller { start(text), word(charIndex, charLength), end(), say(text, from), clear(),
// stop() } or null when it
// cannot run (no WebGL, reduced motion, a load error, 25 s without the model): mock.js then keeps the still portrait.
const VISEMES = ["sil", "PP", "FF", "TH", "DD", "kk", "CH", "SS", "nn", "RR", "aa", "E", "I", "O", "U"].map((v) => `viseme_${v}`);
const MS_PER_SYLLABLE = 190;
export const syllables3d = (w) => Math.max(1, (String(w).toLowerCase().match(/[aeiouyàâäéèêëîïôöûùüœæ]+/g) || []).length
  - (/[^aeiouy]e$/i.test(w) && String(w).length > 3 ? 1 : 0));

const webgl = () => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; } };

export async function mount3d(el, model, lang = "en") {
  if (!webgl() || matchMedia?.("(prefers-reduced-motion: reduce)").matches) return null;
  let head;
  try {
    const { TalkingHead } = await import("./vendor/talkinghead/talkinghead.mjs");
    head = new TalkingHead(el, { ttsEndpoint: null, lipsyncModules: [lang], lipsyncLang: lang, cameraView: "upper",
      cameraRotateEnable: false, cameraPanEnable: false, cameraZoomEnable: false, modelFPS: 30, avatarMood: "neutral" });
    await Promise.race([
      head.showAvatar({ url: model.url, body: model.body, avatarMood: "neutral", lipsyncLang: lang, baseline: model.baseline }),
      new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 25_000)),
    ]);
    head.setView("upper");
  } catch (err) {
    console.warn("3D interviewer:", err?.message || err);
    try { head?.stop(); } catch { /* not started */ }
    el.replaceChildren();
    return null;
  }

  // Each viseme rises, holds and falls like in TalkingHead's own speakAudio; the values go to the avatar every frame
  // ("realtime", released when nothing is said).
  let events = [], frame = 0, stopped = false;
  const at = () => performance.now();
  function word(text, start) {
    const val = head.lipsyncWordsToVisemes(head.lipsyncPreProcessText(text, lang), lang);
    if (!val?.visemes?.length) return start;
    const n = val.visemes.length, total = val.times[n - 1] + val.durations[n - 1] || 1;
    const dur = Math.min(syllables3d(text) * MS_PER_SYLLABLE, n * 200);
    for (let j = 0; j < n; j++) {
      const t = start + (val.times[j] / total) * dur, d = (val.durations[j] / total) * dur, v = val.visemes[j];
      events.push({ k: `viseme_${v}`, a: t - Math.min(60, (2 * d) / 3), b: t + Math.min(25, d / 2), c: t + d + Math.min(60, d / 2),
        level: v === "PP" || v === "FF" ? 0.9 : 0.75 });
    }
    return start + dur;
  }
  function tick() {
    if (stopped) return;
    const now = at(), vals = {};
    events = events.filter((e) => e.c > now);
    for (const e of events) {
      const x = now < e.a ? 0 : now <= e.b ? (now - e.a) / Math.max(1, e.b - e.a) : 1 - (now - e.b) / Math.max(1, e.c - e.b);
      vals[e.k] = Math.max(vals[e.k] || 0, Math.max(0, x) * e.level);
    }
    for (const k of VISEMES) {
      const mt = head.mtAvatar?.[k];
      if (!mt) continue;
      const v = k in vals ? vals[k] : null;
      if (v === null && mt.realtime === null) continue;
      mt.realtime = v;
      mt.needsUpdate = true;
    }
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);

  let words = [], timedByWords = false, cursor = 0;
  const api = {
    head,
    // A sentence starts being heard: its rhythm from the syllables, until the voice sends word events.
    start(text) {
      words = [...String(text).matchAll(/\S+/g)];
      timedByWords = false;
      events = [];
      head.isSpeaking = true; // TalkingHead's speaking body language: head movement, eye contact
      let t = at();
      for (const m of words) t = word(m[0], t) + (/[.!?…]$/.test(m[0]) ? 320 : /[,;:]$/.test(m[0]) ? 200 : 40);
    },
    word(charIndex) {
      if (!timedByWords) { timedByWords = true; events = []; }
      const m = words.find((w) => w.index >= charIndex) || words[words.length - 1];
      if (!m) return;
      events = events.filter((e) => e.a < at()); // what is under way finishes
      word(m[0], at());
    },
    end() { events = []; head.isSpeaking = false; },
    // Live: words follow each other from `from` (performance.now() ms, when their audio plays) or the last queued word.
    say(text, from = at()) {
      let t = Math.max(from, cursor, at());
      for (const m of String(text).matchAll(/\S+/g)) t = word(m[0], t) + (/[.!?…]$/.test(m[0]) ? 320 : /[,;:]$/.test(m[0]) ? 200 : 40);
      cursor = t;
      head.isSpeaking = true;
    },
    clear() { events = []; cursor = 0; head.isSpeaking = false; },
    stop() {
      stopped = true;
      cancelAnimationFrame(frame);
      try { head.stop(); } catch { /* already stopped */ }
      el.replaceChildren();
    },
  };
  window.__face3d = api; // for the smoke test
  return api;
}
