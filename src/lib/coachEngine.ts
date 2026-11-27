import {
  buildMessages,
  parseFeedback,
  responseSchema,
  RUBRICS,
  type CoachFeedback,
  type CoachInput,
} from "./coach";
import { Observable, type ModelStatus } from "./transcriber";

export type CoachSize = "fast" | "better";

export const COACH_MODELS: Record<CoachSize, { label: string; size: string; f16: string; f32: string }> = {
  fast: {
    label: "Faster",
    size: "about 1 GB",
    f16: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
    f32: "Qwen2.5-1.5B-Instruct-q4f32_1-MLC",
  },
  better: {
    label: "Sharper feedback",
    size: "about 2 GB",
    f16: "Llama-3.2-3B-Instruct-q4f16_1-MLC",
    f32: "Llama-3.2-3B-Instruct-q4f32_1-MLC",
  },
};

export type GpuSupport = { ok: true; f16: boolean } | { ok: false; reason: string };

interface GpuAdapterLike {
  features: { has(name: string): boolean };
}

/** The AI interviewer needs WebGPU (recent Chrome or Edge on a laptop or desktop). */
export async function checkGpu(): Promise<GpuSupport> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<GpuAdapterLike | null> } }).gpu;
  if (!gpu) return { ok: false, reason: "This browser doesn't support WebGPU. Try a recent Chrome or Edge." };
  try {
    const adapter = await gpu.requestAdapter();
    if (!adapter) return { ok: false, reason: "No compatible graphics chip was found." };
    return { ok: true, f16: adapter.features.has("shader-f16") };
  } catch {
    return { ok: false, reason: "WebGPU is turned off in this browser." };
  }
}

export interface Coach {
  load(size: CoachSize): void;
  review(input: CoachInput): Promise<CoachFeedback>;
  subscribe(listener: (status: ModelStatus) => void): () => void;
  status(): ModelStatus;
}

interface Engine {
  chat: {
    completions: {
      create(request: Record<string, unknown>): Promise<{ choices: { message: { content: string | null } }[] }>;
    };
  };
}

class WebLLMCoach extends Observable implements Coach {
  private engine: Promise<Engine> | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  load(size: CoachSize) {
    if (this.engine) return;
    this.set({ state: "loading", fraction: 0 });
    this.engine = (async () => {
      const gpu = await checkGpu();
      if (!gpu.ok) throw new Error(gpu.reason);
      const model = gpu.f16 ? COACH_MODELS[size].f16 : COACH_MODELS[size].f32;
      const { CreateWebWorkerMLCEngine } = await import("@mlc-ai/web-llm");
      const worker = new Worker(new URL("../workers/coach.worker.ts", import.meta.url), { type: "module" });
      const engine = await CreateWebWorkerMLCEngine(worker, model, {
        initProgressCallback: (report) => {
          if (this.current.state !== "ready") this.set({ state: "loading", fraction: report.progress });
        },
      });
      this.set({ state: "ready" });
      return engine as unknown as Engine;
    })();
    this.engine.catch((error: unknown) => {
      this.engine = null;
      this.set({ state: "error", message: error instanceof Error ? error.message : String(error) });
    });
  }

  review(input: CoachInput): Promise<CoachFeedback> {
    if (!this.engine) return Promise.reject(new Error("The AI interviewer is off."));
    const engine = this.engine;
    // One request at a time: the model can't run two answers at once.
    const run = this.queue.then(async () => {
      const reply = await (await engine).chat.completions.create({
        messages: buildMessages(input),
        temperature: 0.3,
        max_tokens: 500,
        response_format: { type: "json_object", schema: JSON.stringify(responseSchema(input.track)) },
      });
      return parseFeedback(reply.choices[0]?.message.content ?? "", input);
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}

/** Test build only: a canned model reply that still goes through parseFeedback. */
class MockCoach extends Observable implements Coach {
  load() {
    if (this.current.state === "idle") this.set({ state: "ready" });
  }

  async review(input: CoachInput): Promise<CoachFeedback> {
    await new Promise((r) => setTimeout(r, 300));
    // Quotes come from the mock transcript; the second rubric part is "missing".
    const quotes = [
      "in my second year I led a team project",
      "",
      "I split the work into smaller tasks",
      "we shipped on time and got an A",
    ];
    const parts = Object.fromEntries(
      RUBRICS[input.track].map((p, i) => [p.key, { present: quotes[i] !== "", quote: quotes[i] }]),
    );
    const reply = JSON.stringify({
      ...parts,
      strength: "You gave a concrete project and a clear outcome.",
      improvements: ["Say what your own responsibility was before describing the actions."],
      follow_up: "How did you decide how to split the work between teammates",
    });
    return parseFeedback(reply, input);
  }
}

let shared: Coach | null = null;

export function getCoach(): Coach {
  shared ??= import.meta.env.VITE_COACH === "mock" ? new MockCoach() : new WebLLMCoach();
  return shared;
}
