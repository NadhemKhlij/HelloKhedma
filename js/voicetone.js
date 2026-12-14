// Voice delivery from the audio of a spoken answer in the mock interview (ROADMAP mock interview #18): how much the pitch
// moves (a flat, monotone voice) and how loud the voice reached the microphone (too quiet). Computed in the page from
// the microphone blocks js/speech.js already reads for pauses; nothing is kept or sent, only the numbers below.
// No DOM, so the smoke tests run it on synthetic voices.
//   pitchOf(samples, rate) -> Hz | null: the voice's pitch in one block (about 40 ms), 75-400 Hz, null when the block
//     has no clear pitch (unvoiced sound, noise). Decimated to ~16 kHz, then YIN (de Cheveigné & Kawahara 2002) with a
//     0.15 threshold and parabolic interpolation.
//   toneTracker() -> { add(samples, rate, rms), result() }: add() each speech block of one answer; result() -> null when
//     too little was voiced, else { spread, frames, db }: spread = standard deviation of the pitch in semitones (octave
//     errors dropped: frames more than 10 semitones from the median), frames = pitched blocks, db = mean loudness of the
//     speech blocks in dBFS (the browser's automatic gain is on, so a low level means it could not bring the voice up).
//   MONOTONE_ST, QUIET_DB, MIN_FRAMES: thresholds used by js/mockdelivery.js.
// Measured in semitones, so a low and a high voice are judged alike. A lively speaking voice moves about 3 to 5
// semitones (standard deviation); below 2 it sounds flat.
export const MONOTONE_ST = 2, QUIET_DB = -38, MIN_FRAMES = 60;
const F_MIN = 75, F_MAX = 400, THRESHOLD = 0.15;

export function pitchOf(samples, rate) {
  const k = Math.max(1, Math.round(rate / 16000)), sr = rate / k, n = Math.floor(samples.length / k);
  if (n < 64) return null;
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < k; j++) s += samples[i * k + j]; x[i] = s / k; }
  const minLag = Math.floor(sr / F_MAX), maxLag = Math.ceil(sr / F_MIN), w = n - maxLag;
  if (w < maxLag) return null;
  const d = new Float32Array(maxLag + 2);
  for (let tau = 1; tau <= maxLag + 1; tau++) {
    let s = 0;
    for (let i = 0; i < w; i++) { const v = x[i] - x[i + tau]; s += v * v; }
    d[tau] = s;
  }
  // Cumulative mean normalised difference; the first dip under the threshold, then its local minimum.
  let run = 0, best = -1;
  const c = new Float32Array(maxLag + 2);
  c[0] = 1;
  for (let tau = 1; tau <= maxLag + 1; tau++) { run += d[tau]; c[tau] = run ? (d[tau] * tau) / run : 1; }
  for (let tau = minLag; tau <= maxLag; tau++) {
    if (c[tau] < THRESHOLD) {
      while (tau + 1 <= maxLag && c[tau + 1] < c[tau]) tau++;
      best = tau;
      break;
    }
  }
  if (best < 0) return null;
  const a = c[best - 1], b = c[best], e = c[best + 1], den = a - 2 * b + e;
  const lag = den > 0 ? best + (a - e) / (2 * den) : best;
  const f = sr / lag;
  return f >= F_MIN && f <= F_MAX ? f : null;
}

const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function toneTracker() {
  const st = [];
  let dbSum = 0, dbN = 0;
  return {
    add(samples, rate, rms) {
      if (rms > 0) { dbSum += 20 * Math.log10(rms); dbN++; }
      const f = pitchOf(samples, rate);
      if (f) st.push(12 * Math.log2(f / 100));
    },
    result() {
      if (dbN < 10) return null;
      const db = Math.round(dbSum / dbN);
      if (st.length < 10) return { spread: null, frames: st.length, db };
      const m = median(st), kept = st.filter((v) => Math.abs(v - m) <= 10);
      const mean = kept.reduce((s, v) => s + v, 0) / kept.length;
      const sd = Math.sqrt(kept.reduce((s, v) => s + (v - mean) ** 2, 0) / kept.length);
      return { spread: Math.round(sd * 10) / 10, frames: kept.length, db };
    },
  };
}
