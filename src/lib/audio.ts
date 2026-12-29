/**
 * Browser AudioWorklet pipeline for VidyaSetu AI:
 * - Teacher capture: 16 kHz, 16-bit LE mono PCM, 100 ms (1,600 samples / 3,200 bytes) frames
 * - Learner playback: Jitter-managed Web Audio PCM queue supporting 16 kHz (ta) & 24 kHz (hi/en)
 *
 * The AudioWorkletProcessor is served as a static same-origin asset at
 * /audio/pcm16-capture-processor.js so strict CSP (script-src 'self') is preserved.
 */
const WORKLET_MODULE_URL = "/audio/pcm16-capture-processor.js";

export interface MicCaptureController {
  stop: () => void;
  setMuted: (muted: boolean) => void;
}

export async function startTeacherMicCapture(
  onChunk: (pcm16k: ArrayBuffer, level: number) => void,
  onError: (msg: string) => void
): Promise<MicCaptureController> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone capture is not supported in this browser.");
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Microphone permission denied.";
    onError(message);
    throw new Error(message);
  }

  const audioCtx = new AudioContext({ sampleRate: 16000 });
  if (audioCtx.state === "suspended") {
    try {
      await audioCtx.resume();
    } catch {
      // will fail cleanly below if blocked
    }
  }
  try {
    await audioCtx.audioWorklet.addModule(WORKLET_MODULE_URL);
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop());
    void audioCtx.close();
    const message = err instanceof Error ? err.message : "Audio capture setup failed.";
    onError(message);
    throw new Error(message);
  }

  const source = audioCtx.createMediaStreamSource(stream);
  const workletNode = new AudioWorkletNode(audioCtx, "pcm16-capture-processor");

  let muted = false;
  workletNode.port.onmessage = (event) => {
    if (muted) return;
    const data = event.data as { pcm: ArrayBuffer; level: number };
    onChunk(data.pcm, data.level);
  };

  source.connect(workletNode);
  // Keep processing graph alive without feeding mic back to teacher speakers
  const silentGain = audioCtx.createGain();
  silentGain.gain.value = 0;
  workletNode.connect(silentGain);
  silentGain.connect(audioCtx.destination);

  return {
    setMuted: (m: boolean) => {
      muted = m;
    },
    stop: () => {
      workletNode.port.onmessage = null;
      workletNode.disconnect();
      silentGain.disconnect();
      source.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      void audioCtx.close();
    },
  };
}

export class PcmPlaybackQueue {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private nextTime = 0;
  private muted = false;
  private volume = 0.9;

  async unlock(): Promise<boolean> {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.muted ? 0 : this.volume;
      this.gainNode.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      await this.ctx.resume();
    }
    return this.ctx.state === "running";
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.gainNode && this.ctx && !this.muted) {
      this.gainNode.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  enqueue(rawBytes: ArrayBuffer | Uint8Array, sampleRate: number): void {
    if (!this.ctx || !this.gainNode || this.muted) return;
    if (this.ctx.state === "suspended") return;

    const u8 = rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes);
    if (u8.byteLength < 2) return;

    const alignedLen = u8.byteLength - (u8.byteLength % 2);
    const view = new DataView(u8.buffer, u8.byteOffset, alignedLen);
    const sampleCount = alignedLen / 2;
    const buffer = this.ctx.createBuffer(1, sampleCount, sampleRate);
    const channel = buffer.getChannelData(0);

    for (let i = 0; i < sampleCount; i++) {
      channel[i] = view.getInt16(i * 2, true) / 32768;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.gainNode);

    const now = this.ctx.currentTime;
    // Reset queue if fallen too far behind or too far ahead (bounded jitter buffer ~0.12s - 2.0s)
    if (this.nextTime < now + 0.04 || this.nextTime > now + 2.0) {
      this.nextTime = now + 0.12;
    }
    src.start(this.nextTime);
    this.nextTime += buffer.duration;
  }

  close(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.gainNode = null;
      this.nextTime = 0;
    }
  }
}
