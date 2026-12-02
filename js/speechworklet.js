// Audio worklet of the mock interview (js/speech.js): passes the microphone's samples to the page in blocks of 2048
// (about 40 ms), with their loudness (RMS), so the page can detect pauses and cut the answer into pieces. Nothing is
// sent anywhere: the samples stay in the browser.
class MicTap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; }
  process(inputs) {
    const ch = inputs[0]?.[0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        this.buf[this.n++] = ch[i];
        if (this.n === this.buf.length) {
          let sum = 0;
          for (let j = 0; j < this.n; j++) sum += this.buf[j] * this.buf[j];
          this.port.postMessage({ samples: this.buf, rms: Math.sqrt(sum / this.n) }, [this.buf.buffer]);
          this.buf = new Float32Array(2048);
          this.n = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor("hk-mic-tap", MicTap);
