/**
 * Raw microphone capture for analysis.
 *
 * Answers are analysed from the microphone's own samples, captured while you
 * speak, instead of decoding the compressed recording afterwards. Decoding a
 * MediaRecorder clip fails on some browser and driver combinations; this path
 * has no decoding step to fail.
 */

import { SAMPLE_RATE } from "./audio";

// A tiny AudioWorklet that forwards samples to the page while recording is on.
const WORKLET = `
class PcmTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.recording = false;
    this.port.onmessage = (e) => { this.recording = e.data === "start"; };
  }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (this.recording && channel) this.port.postMessage(channel.slice(0));
    return true;
  }
}
registerProcessor("pcm-tap", PcmTap);
`;

export interface PcmClip {
  samples: Float32Array;
  sampleRate: number;
}

export class PcmTap {
  private chunks: Float32Array[] = [];

  private constructor(
    private context: AudioContext,
    private node: AudioWorkletNode,
    private source: MediaStreamAudioSourceNode,
  ) {
    node.port.onmessage = (e: MessageEvent<Float32Array>) => this.chunks.push(e.data);
  }

  static async create(stream: MediaStream): Promise<PcmTap> {
    const context = new AudioContext();
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
    try {
      await context.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    const source = context.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(context, "pcm-tap");
    // The worklet only runs while connected to the output, so route it through silence.
    const mute = context.createGain();
    mute.gain.value = 0;
    source.connect(node).connect(mute).connect(context.destination);
    return new PcmTap(context, node, source);
  }

  /** Call from a click or key press so the browser lets audio start. */
  async begin() {
    this.chunks = [];
    if (this.context.state !== "running") await this.context.resume();
    this.node.port.postMessage("start");
  }

  end(): PcmClip {
    this.node.port.postMessage("stop");
    const length = this.chunks.reduce((n, c) => n + c.length, 0);
    const samples = new Float32Array(length);
    let offset = 0;
    for (const chunk of this.chunks) {
      samples.set(chunk, offset);
      offset += chunk.length;
    }
    this.chunks = [];
    return { samples, sampleRate: this.context.sampleRate };
  }

  close() {
    this.source.disconnect();
    this.node.disconnect();
    void this.context.close();
  }
}

/** Resample to Whisper's 16 kHz with the browser's own (filtered) resampler. */
export async function toWhisperRate({ samples, sampleRate }: PcmClip): Promise<Float32Array> {
  if (samples.length === 0) return samples;
  if (sampleRate === SAMPLE_RATE) return samples;
  const length = Math.ceil((samples.length * SAMPLE_RATE) / sampleRate);
  const offline = new OfflineAudioContext(1, length, SAMPLE_RATE);
  const buffer = offline.createBuffer(1, samples.length, sampleRate);
  buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
  const source = offline.createBufferSource();
  source.buffer = buffer;
  source.connect(offline.destination);
  source.start();
  return (await offline.startRendering()).getChannelData(0);
}

export const NO_AUDIO_MESSAGE =
  "No sound reached the app from your microphone. Click the camera icon in Chrome's address bar to check which microphone it's using, and make sure Windows allows microphone access (Settings › Privacy › Microphone).";
