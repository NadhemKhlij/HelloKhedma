// Audio for the live interviewers (#/mock, Anna and Nadhem; js/livecall.js), ported from Simli's Gemini starter
// (github.com/simliai/create-simli-app-gemini, app/utils/audio.ts, MIT). No DOM, nothing sent from here:
//   microphone (Float32, 44.1/48 kHz) → PCM16 16 kHz → Gemini Live     startMicCapture(stream, rate, ms, onChunk)
//   Gemini (base64 PCM16 24 kHz)      → played in the page (Nadhem)    new PcmPlayer().push(b64, mime) / reset() / close()
//   Gemini (base64 PCM16 24 kHz)      → PCM16 16 kHz → Simli           new GeminiToSimli().push(b64, mime) / flush() / reset()
// Simli takes raw PCM16 little-endian, 16 kHz, mono, no header. Gemini Live takes PCM16 16 kHz in and sends 24 kHz out.
export const PCM_16K = 16000;

export const base64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
export function bytesToBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
// "audio/pcm;rate=24000" → 24000 (Gemini's output is 24 kHz when the type doesn't say).
export function pcmRate(mime, fallback = 24000) {
  const m = /rate=(\d+)/i.exec(mime || "");
  const rate = m ? Number(m[1]) : fallback;
  return rate >= 8000 && rate <= 96000 ? rate : fallback;
}

// Streaming sample-rate converter for mono PCM16 (windowed sinc, low-pass when downsampling so 24 kHz doesn't alias
// at 16 kHz). Keeps state between chunks: no clicks at chunk borders. flush() at the end of a turn, reset() on barge-in.
const HALF = 16, PHASES = 256, TAPS = 2 * HALF;
export class Resampler {
  constructor(fromRate, toRate) {
    if (!(fromRate > 0 && toRate > 0)) throw new Error(`Invalid resampling rates ${fromRate} → ${toRate}`);
    this.fromRate = fromRate;
    this.toRate = toRate;
    this.step = fromRate / toRate;
    const cutoff = Math.min(1, toRate / fromRate) * 0.92;
    this.kernel = new Float32Array((PHASES + 1) * TAPS);
    for (let p = 0; p <= PHASES; p++) {
      let sum = 0;
      for (let j = 0; j < TAPS; j++) {
        const d = j - HALF + 1 - p / PHASES, x = Math.PI * cutoff * d, u = d / HALF;
        const w = Math.abs(u) <= 1 ? cutoff * (x === 0 ? 1 : Math.sin(x) / x)
          * (0.42 + 0.5 * Math.cos(Math.PI * u) + 0.08 * Math.cos(2 * Math.PI * u)) : 0;
        this.kernel[p * TAPS + j] = w;
        sum += w;
      }
      for (let j = 0; j < TAPS; j++) this.kernel[p * TAPS + j] /= sum;
    }
    this.buf = new Float32Array(4096);
    this.reset();
  }
  reset() { this.buf.fill(0, 0, HALF); this.len = HALF; this.pos = HALF; }
  process(input) {
    if (this.fromRate === this.toRate) return input.slice();
    this.append(input);
    return this.drain();
  }
  flush() {
    if (this.fromRate === this.toRate) return new Int16Array(0);
    this.append(new Int16Array(HALF));
    return this.drain();
  }
  append(input) {
    if (this.len + input.length > this.buf.length) {
      const bigger = new Float32Array(Math.max(this.buf.length * 2, this.len + input.length));
      bigger.set(this.buf.subarray(0, this.len));
      this.buf = bigger;
    }
    for (let i = 0; i < input.length; i++) this.buf[this.len + i] = input[i];
    this.len += input.length;
  }
  drain() {
    const { buf, kernel, step } = this;
    const out = new Int16Array(Math.max(0, Math.ceil((this.len - HALF - this.pos) / step) + 1));
    let n = 0, pos = this.pos;
    while (Math.floor(pos) + HALF < this.len) {
      const i0 = Math.floor(pos), row = Math.round((pos - i0) * PHASES) * TAPS, start = i0 - HALF + 1;
      let acc = 0;
      for (let j = 0; j < TAPS; j++) acc += buf[start + j] * kernel[row + j];
      out[n++] = acc > 32767 ? 32767 : acc < -32768 ? -32768 : Math.round(acc);
      pos += step;
    }
    const keepFrom = Math.max(0, Math.floor(pos) - HALF + 1);
    if (keepFrom > 0) { buf.copyWithin(0, keepFrom, this.len); this.len -= keepFrom; pos -= keepFrom; }
    this.pos = pos;
    return n === out.length ? out : out.slice(0, n);
  }
}

const asBytes = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
function concat(a, b) {
  if (!a.length) return b;
  if (!b.length) return a;
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

// Gemini's audio chunks → 16 kHz PCM16 bytes for simli.sendAudioData. One per conversation (keeps resampler state).
export class GeminiToSimli {
  constructor() { this.resampler = null; this.odd = null; }
  push(b64, mime) {
    const rate = pcmRate(mime);
    let out = new Uint8Array(0);
    if (this.resampler && this.resampler.fromRate !== rate) out = this.flush();
    this.resampler ??= new Resampler(rate, PCM_16K);
    let bytes = base64ToBytes(b64);
    if (this.odd !== null) {
      const joined = new Uint8Array(bytes.length + 1);
      joined[0] = this.odd;
      joined.set(bytes, 1);
      bytes = joined;
      this.odd = null;
    }
    if (bytes.length % 2) { this.odd = bytes[bytes.length - 1]; bytes = bytes.subarray(0, bytes.length - 1); }
    return concat(out, asBytes(this.resampler.process(new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2))));
  }
  flush() {
    this.odd = null;
    if (!this.resampler) return new Uint8Array(0);
    const tail = asBytes(this.resampler.flush());
    this.resampler.reset();
    return tail;
  }
  reset() { this.odd = null; this.resampler?.reset(); }
}

// AudioWorklet: microphone frames → PCM16 at the target rate, posted in fixed chunks (linear resampling when the
// browser refuses a 16 kHz context with a microphone source).
const WORKLET = `
class PcmCapture extends AudioWorkletProcessor {
  constructor(o) { super(); this.target = o.processorOptions.targetRate; this.step = sampleRate / this.target;
    this.pos = 0; this.prev = 0; this.buf = new Int16Array(o.processorOptions.chunkSamples); this.n = 0; }
  push(s) { s = Math.max(-1, Math.min(1, s)); this.buf[this.n++] = Math.round(s * 32767);
    if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice(0)); this.n = 0; } }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    if (this.step === 1) { for (let i = 0; i < ch.length; i++) this.push(ch[i]); return true; }
    while (this.pos < ch.length) { const i = Math.floor(this.pos), f = this.pos - i, a = i === 0 ? this.prev : ch[i - 1];
      this.push(a + (ch[i] - a) * f); this.pos += this.step; }
    this.pos -= ch.length; this.prev = ch[ch.length - 1];
    return true;
  }
}
registerProcessor("pcm-capture", PcmCapture);`;

// Streams an open microphone (opened with echo cancellation, so the avatar's voice isn't sent back) as PCM16 chunks.
// The caller owns the stream and stops its tracks. Returns { stop }.
export async function startMicCapture(stream, rate, chunkMs, onChunk) {
  let ctx = null;
  try {
    let source;
    try {
      ctx = new AudioContext({ sampleRate: rate });
      source = ctx.createMediaStreamSource(stream);
    } catch {
      void ctx?.close();
      ctx = new AudioContext();
      source = ctx.createMediaStreamSource(stream);
    }
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
    try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
    const node = new AudioWorkletNode(ctx, "pcm-capture", { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1,
      processorOptions: { targetRate: rate, chunkSamples: Math.round((rate * chunkMs) / 1000) } });
    node.port.onmessage = (e) => onChunk(e.data);
    source.connect(node);
    if (ctx.state === "suspended") await ctx.resume();
    const audio = ctx;
    return { stop() { node.port.onmessage = null; source.disconnect(); node.disconnect(); void audio.close().catch(() => {}); } };
  } catch (err) {
    void ctx?.close().catch(() => {});
    throw err;
  }
}

// Plays Gemini's voice (base64 PCM16, normally 24 kHz) in this page, gapless (Nadhem's live conversation, js/livecall.js:
// no Simli, his 3D face is drawn here). push() returns when that piece starts playing in performance.now() ms, so the
// mouth can follow; endsAt() is when everything queued has been heard; reset() on barge-in; close() at the end.
export class PcmPlayer {
  constructor(rate = 24000) {
    this.ctx = new AudioContext({ sampleRate: rate });
    this.rate = rate;
    this.next = 0;
    this.sources = new Set();
    this.odd = null;
  }
  resume() { return this.ctx.state === "suspended" ? this.ctx.resume() : Promise.resolve(); }
  push(b64, mime) {
    let bytes = base64ToBytes(b64);
    if (this.odd !== null) { const j = new Uint8Array(bytes.length + 1); j[0] = this.odd; j.set(bytes, 1); bytes = j; this.odd = null; }
    if (bytes.length % 2) { this.odd = bytes[bytes.length - 1]; bytes = bytes.subarray(0, bytes.length - 1); }
    const pcm = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2);
    if (!pcm.length) return this.wall(Math.max(this.next, this.ctx.currentTime));
    const buf = this.ctx.createBuffer(1, pcm.length, pcmRate(mime, this.rate));
    const ch = buf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 32768;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.ctx.destination);
    const start = Math.max(this.next, this.ctx.currentTime + 0.05);
    src.start(start);
    this.next = start + buf.duration;
    this.sources.add(src);
    src.onended = () => this.sources.delete(src);
    return this.wall(start);
  }
  wall(ctxTime) { return performance.now() + (ctxTime - this.ctx.currentTime) * 1000; }
  endsAt() { return this.wall(Math.max(this.next, this.ctx.currentTime)); }
  playing() { return this.next > this.ctx.currentTime; }
  reset() {
    for (const s of this.sources) { try { s.stop(); } catch { /* not started */ } }
    this.sources.clear();
    this.next = 0;
    this.odd = null;
  }
  close() { this.reset(); void this.ctx.close().catch(() => {}); }
}
