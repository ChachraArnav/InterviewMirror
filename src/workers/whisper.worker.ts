/// <reference lib="webworker" />
/**
 * Speech-to-text in a background thread, so the interview screen never freezes.
 *
 * Whisper base.en (8-bit, about 80 MB) is downloaded from Hugging Face once,
 * cached by the browser, and run with WebAssembly on the visitor's own device.
 * Audio is passed in as samples and never leaves this thread.
 */
import { env, pipeline } from "@huggingface/transformers";

import type { WorkerRequest, WorkerResponse } from "../lib/transcriber";

export const MODEL = "Xenova/whisper-base.en";

env.allowLocalModels = false;
// Leave cores free for the camera, the page and the AI interviewer, so the
// interview doesn't stutter while the last answer is being transcribed.
const onnx = (env.backends as { onnx?: { wasm?: { numThreads?: number } } }).onnx;
if (onnx?.wasm) onnx.wasm.numThreads = Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 4) / 2)));

type Transcribe = (
  audio: Float32Array,
  options: Record<string, unknown>,
) => Promise<{ text: string } | { text: string }[]>;

let loading: Promise<Transcribe> | null = null;

const post = (message: WorkerResponse) => self.postMessage(message);

function load(): Promise<Transcribe> {
  loading ??= (async () => {
    const files = new Map<string, { loaded: number; total: number }>();
    const asr = await pipeline("automatic-speech-recognition", MODEL, {
      dtype: "q8",
      device: "wasm",
      progress_callback: (info: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (info.status !== "progress" || !info.file) return;
        files.set(info.file, { loaded: info.loaded ?? 0, total: info.total ?? 0 });
        let loaded = 0;
        let total = 0;
        for (const f of files.values()) {
          loaded += f.loaded;
          total += f.total;
        }
        post({ type: "progress", loaded, total });
      },
    });
    post({ type: "ready" });
    return asr as unknown as Transcribe;
  })();
  loading.catch(() => {
    loading = null;
  });
  return loading;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  try {
    if (message.type === "load") {
      await load();
    } else if (message.type === "transcribe") {
      const asr = await load();
      const output = await asr(message.audio, { chunk_length_s: 30, stride_length_s: 5 });
      const text = Array.isArray(output) ? output.map((o) => o.text).join(" ") : output.text;
      post({ type: "result", id: message.id, text: text.trim() });
    }
  } catch (error) {
    post({
      type: "error",
      id: message.type === "transcribe" ? message.id : undefined,
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
