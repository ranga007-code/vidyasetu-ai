/**
 * Same-origin AudioWorkletProcessor for VidyaSetu AI teacher microphone capture.
 * Served statically at /audio/pcm16-capture-processor.js so strict CSP (script-src 'self')
 * stays intact without blob: or unsafe-eval allowances.
 *
 * Output: 16 kHz, 16-bit LE mono PCM, 100 ms (1,600 samples / 3,200 bytes) frames.
 */
class Pcm16CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.chunkSamples = 1600; // 100 ms at 16 kHz = 3,200 bytes PCM16 LE
    this.buffer = [];
    this.ratio = sampleRate / this.targetRate;
    this.cursor = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) return true;
    const channel = input[0];

    // Linear downsampling to 16 kHz mono
    while (this.cursor < channel.length) {
      const idx = Math.floor(this.cursor);
      const frac = this.cursor - idx;
      const s0 = channel[idx];
      const s1 = idx + 1 < channel.length ? channel[idx + 1] : s0;
      const sample = s0 + (s1 - s0) * frac;
      // Soft clip & convert float32 [-1, 1] -> int16
      const clamped = Math.max(-1, Math.min(1, sample));
      this.buffer.push(clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff);
      this.cursor += this.ratio;
    }
    this.cursor -= channel.length;

    while (this.buffer.length >= this.chunkSamples) {
      const slice = this.buffer.splice(0, this.chunkSamples);
      const out = new Int16Array(this.chunkSamples);
      let energy = 0;
      for (let i = 0; i < this.chunkSamples; i++) {
        out[i] = Math.round(slice[i]);
        energy += Math.abs(out[i]) / 32768;
      }
      const avgLevel = energy / this.chunkSamples;
      this.port.postMessage({ pcm: out.buffer, level: avgLevel }, [out.buffer]);
    }
    return true;
  }
}

registerProcessor("pcm16-capture-processor", Pcm16CaptureProcessor);
