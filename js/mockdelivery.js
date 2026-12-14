// Delivery measures of the mock interview report (js/mock.js), computed in the browser from the answers' text (typed or
// transcribed on the device by js/speech.js) and, for voice answers, their timing. No DOM, nothing sent anywhere.
//   delivery(answers, lang) -> { voice, words, wpm, fillers: { n, per100, top: [[word, n]] }, hedges: { n, top }, i, we,
//                                withNumbers, answered, avgSeconds, avgWords, pauses, tone, short, long,
//                                checks: [{ id, level, value }] }
//   answers: [{ text, seconds?, pauses?, voice?, tone? | tones? }]  (seconds: first to last word, voice answers only;
//   tone: { spread, frames, db } from js/voicetone.js, tones: several of them when an item had follow-up answers)
//   tone (result): { spread, db } over the voice answers (weighted by pitched blocks), or null
//   checks: one line per measure for the report, level "ok" | "warn"; ids: pace, pauses (voice: long silences of 1.5 s or
//   more inside answers, measured from the audio, so hesitations count even when speech-to-text drops "euh"), pitch
//   (voice, MIN_FRAMES pitched blocks at least: value = semitones, warn under MONOTONE_ST = a flat voice), volume (voice:
//   value = dBFS, warn under QUIET_DB = the voice reached the microphone softly), fillers, hedges, ownership, numbers, length
// Fillers are a minimum for voice answers: speech-to-text tends to drop "euh" / "um" (the report says so).
const FILLERS = {
  en: ["um", "uh", "er", "erm", "hmm", "you know", "i mean", "basically", "actually", "literally", "kind of", "sort of", ", like,"],
  fr: ["euh", "heu", "hum", "bah", "ben", "du coup", "en fait", "genre", "voilà", "tu vois", "en gros", "disons", "bref", ", quoi"],
};
const HEDGES = {
  en: ["i think", "maybe", "i guess", "probably", "i'm not sure", "i am not sure", "a little bit", "i believe", "kind of", "sort of"],
  fr: ["je pense", "peut-être", "un peu", "je crois", "je ne sais pas", "j'ai l'impression", "plus ou moins", "normalement", "a priori"],
};
const I_WORDS = { en: /\b(i|i'm|i've|i'd|i'll|my|me|myself)\b/g, fr: /(\bje\b|\bj'|\bmoi\b|\bmon\b|\bma\b|\bmes\b)/g };
const WE_WORDS = { en: /\b(we|we're|we've|we'd|our|us|ourselves)\b/g, fr: /\b(nous|on|notre|nos)\b/g };
const NUMBER = /\d|%|\b(percent|per cent|pour cent|million|thousand|hundred|mille|cent|dozen|douzaine|half|moitié|twice|double|triple)\b/i;
import { MONOTONE_ST, QUIET_DB, MIN_FRAMES } from "./voicetone.js";

export const PACE = { low: 100, high: 170 }; // words a minute, a comfortable interview pace

const norm = (s) => ` ${String(s || "").toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ")} `;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// A phrase starting with a comma (", like,") is matched as written; other phrases as whole words.
const countOf = (text, phrase) => (text.match(phrase.startsWith(",") ? new RegExp(esc(phrase), "g")
  : new RegExp(`(?<![\\p{L}'])${esc(phrase)}(?![\\p{L}'])`, "gu")) || []).length;
const wordsIn = (s) => (String(s || "").match(/[\p{L}\p{N}'’-]+/gu) || []).length;

function tally(texts, list) {
  const counts = list.map((w) => [w.replace(/^, |,$/g, ""), texts.reduce((n, t) => n + countOf(t, w), 0)]).filter(([, n]) => n);
  return { n: counts.reduce((a, [, n]) => a + n, 0), top: counts.sort((a, b) => b[1] - a[1]).slice(0, 3) };
}

const pausesOf = (list) => list.reduce((n, a) => n + (a.pauses || 0), 0);

// The voice answers' tone measures put together: pitch spread weighted by pitched blocks, loudness by blocks.
function toneOf(list) {
  const all = list.flatMap((a) => a.tones || (a.tone ? [a.tone] : [])).filter((x) => x && Number.isFinite(x.db));
  if (!all.length) return null;
  const pitched = all.filter((x) => Number.isFinite(x.spread) && x.frames > 0), frames = pitched.reduce((n, x) => n + x.frames, 0);
  const weight = all.reduce((n, x) => n + (x.frames || 0) + 1, 0);
  return { spread: frames ? Math.round((pitched.reduce((n, x) => n + x.spread * x.frames, 0) / frames) * 10) / 10 : null, frames,
    db: Math.round(all.reduce((n, x) => n + x.db * ((x.frames || 0) + 1), 0) / weight) };
}

export function delivery(answers, lang = "en") {
  const L = lang === "fr" ? "fr" : "en";
  const given = answers.filter((a) => String(a.text || "").trim());
  const texts = given.map((a) => norm(a.text));
  const words = given.reduce((n, a) => n + wordsIn(a.text), 0);
  const voiced = given.filter((a) => a.voice && a.seconds >= 5);
  const voice = voiced.length > 0;
  const voiceWords = voiced.reduce((n, a) => n + wordsIn(a.text), 0), voiceSeconds = voiced.reduce((n, a) => n + a.seconds, 0);
  const wpm = voice ? Math.round(voiceWords / (voiceSeconds / 60)) : null;
  const fillers = tally(texts, FILLERS[L]), hedges = tally(texts, HEDGES[L]);
  const i = texts.reduce((n, t) => n + (t.match(I_WORDS[L]) || []).length, 0);
  const we = texts.reduce((n, t) => n + (t.match(WE_WORDS[L]) || []).length, 0);
  const withNumbers = given.filter((a) => NUMBER.test(a.text)).length;
  const avgWords = given.length ? Math.round(words / given.length) : 0;
  const avgSeconds = voice ? Math.round(voiceSeconds / voiced.length) : null;
  const short = given.filter((a) => (a.voice && a.seconds ? a.seconds < 20 : wordsIn(a.text) < 40)).length;
  const long = given.filter((a) => (a.voice && a.seconds ? a.seconds > 150 : wordsIn(a.text) > 320)).length;
  const pauses = voiced.reduce((n, a) => n + (a.pauses || 0), 0);
  const tone = voice ? toneOf(voiced) : null;
  const per100 = words ? Math.round((fillers.n / words) * 1000) / 10 : 0;

  const checks = [];
  if (voice) checks.push({ id: "pace", level: wpm >= PACE.low && wpm <= PACE.high ? "ok" : "warn", value: wpm });
  if (voice) {
    const perMin = Math.round((pausesOf(voiced) / (voiceSeconds / 60)) * 10) / 10;
    checks.push({ id: "pauses", level: perMin <= 2 ? "ok" : "warn", value: [pausesOf(voiced), perMin] });
  }
  if (tone?.spread != null && tone.frames >= MIN_FRAMES) checks.push({ id: "pitch", level: tone.spread >= MONOTONE_ST ? "ok" : "warn", value: tone.spread });
  if (tone) checks.push({ id: "volume", level: tone.db >= QUIET_DB ? "ok" : "warn", value: tone.db });
  checks.push({ id: "fillers", level: per100 <= 3 ? "ok" : "warn", value: per100 });
  checks.push({ id: "hedges", level: hedges.n <= Math.max(2, given.length) ? "ok" : "warn", value: hedges.n });
  checks.push({ id: "ownership", level: we > i ? "warn" : "ok", value: [i, we] });
  checks.push({ id: "numbers", level: given.length && withNumbers / given.length >= 0.4 ? "ok" : "warn", value: [withNumbers, given.length] });
  checks.push({ id: "length", level: short + long === 0 ? "ok" : "warn", value: voice ? avgSeconds : avgWords });
  return { voice, words, wpm, fillers: { ...fillers, per100 }, hedges, i, we, withNumbers, answered: given.length,
    avgSeconds, avgWords, pauses, tone: tone && { spread: tone.frames >= MIN_FRAMES ? tone.spread : null, db: tone.db }, short, long, checks };
}
