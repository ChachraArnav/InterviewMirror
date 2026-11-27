/**
 * The app talks to speech-to-text through this small interface. The real
 * version runs Whisper in a Web Worker; the mock (build mode "e2e") returns a
 * fixed transcript so browser tests run without downloading a model.
 */

export type WorkerRequest =
  | { type: "load" }
  | { type: "transcribe"; id: number; audio: Float32Array };

export type WorkerResponse =
  | { type: "progress"; loaded: number; total: number }
  | { type: "ready" }
  | { type: "result"; id: number; text: string }
  | { type: "error"; id?: number; message: string };

export type ModelStatus =
  | { state: "idle" }
  | { state: "loading"; fraction: number | null }
  | { state: "ready" }
  | { state: "error"; message: string };

export interface Transcriber {
  load(): void;
  transcribe(audio: Float32Array): Promise<string>;
  subscribe(listener: (status: ModelStatus) => void): () => void;
  status(): ModelStatus;
}

export class Observable {
  private listeners = new Set<(status: ModelStatus) => void>();
  protected current: ModelStatus = { state: "idle" };

  subscribe(listener: (status: ModelStatus) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  status() {
    return this.current;
  }

  protected set(status: ModelStatus) {
    this.current = status;
    for (const listener of this.listeners) listener(status);
  }
}

class WorkerTranscriber extends Observable implements Transcriber {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, { resolve: (t: string) => void; reject: (e: Error) => void }>();

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL("../workers/whisper.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const message = event.data;
      if (message.type === "progress") {
        if (this.current.state !== "ready") {
          this.set({
            state: "loading",
            fraction: message.total > 0 ? message.loaded / message.total : null,
          });
        }
      } else if (message.type === "ready") {
        this.set({ state: "ready" });
      } else if (message.type === "result") {
        this.pending.get(message.id)?.resolve(message.text);
        this.pending.delete(message.id);
      } else if (message.type === "error") {
        if (message.id !== undefined) {
          this.pending.get(message.id)?.reject(new Error(message.message));
          this.pending.delete(message.id);
        } else {
          this.set({ state: "error", message: message.message });
        }
      }
    };
    this.worker = worker;
    return worker;
  }

  load() {
    if (this.current.state === "loading" || this.current.state === "ready") return;
    this.set({ state: "loading", fraction: null });
    this.ensureWorker().postMessage({ type: "load" } satisfies WorkerRequest);
  }

  transcribe(audio: Float32Array): Promise<string> {
    this.load();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ensureWorker().postMessage({ type: "transcribe", id, audio } satisfies WorkerRequest, [
        audio.buffer,
      ]);
    });
  }
}

export const MOCK_TRANSCRIPT =
  "So, um, in my second year I led a team project where we built a web app. " +
  "I set up the database and, like, wrote most of the API. " +
  "We had a deadline problem, you know, so I split the work into smaller tasks. " +
  "I think the result was good, we shipped on time and got an A.";

class MockTranscriber extends Observable implements Transcriber {
  load() {
    if (this.current.state !== "idle") return;
    this.set({ state: "loading", fraction: 0.5 });
    setTimeout(() => this.set({ state: "ready" }), 300);
  }

  async transcribe(): Promise<string> {
    this.load();
    await new Promise((r) => setTimeout(r, 400));
    return MOCK_TRANSCRIPT;
  }
}

let shared: Transcriber | null = null;

export function getTranscriber(): Transcriber {
  shared ??=
    import.meta.env.VITE_TRANSCRIBER === "mock" ? new MockTranscriber() : new WorkerTranscriber();
  return shared;
}
