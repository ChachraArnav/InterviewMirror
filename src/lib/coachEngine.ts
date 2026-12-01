import {
  buildFollowUpMessages,
  buildJobMessages,
  cleanFollowUp,
  buildMessages,
  earlyFollowUp,
  jobSchema,
  parseFeedback,
  parseJobPlan,
  responseSchema,
  rubricFor,
  type CoachFeedback,
  type CoachInput,
  type JobInput,
  type JobPlan,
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
  const gpu = (
    navigator as Navigator & {
      gpu?: { requestAdapter(): Promise<GpuAdapterLike | null> };
    }
  ).gpu;
  if (!gpu)
    return {
      ok: false,
      reason: "This browser doesn't support WebGPU. Try a recent Chrome or Edge.",
    };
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
  /** Review one answer. onFollowUp fires as soon as the follow-up question is written. */
  review(input: CoachInput, onFollowUp?: (question: string) => void): Promise<CoachFeedback>;
  /** Job mode: read a job posting and write the interview questions. */
  planJob(input: JobInput): Promise<JobPlan>;
  subscribe(listener: (status: ModelStatus) => void): () => void;
  status(): ModelStatus;
}

interface Engine {
  chat: {
    completions: {
      create(request: Record<string, unknown>): Promise<unknown>;
    };
  };
}

class WebLLMCoach extends Observable implements Coach {
  private engine: Promise<Engine> | null = null;
  private worker: Worker | null = null;
  private size: CoachSize = "fast";
  private queue: Promise<unknown> = Promise.resolve();

  load(size: CoachSize) {
    if (this.engine) return;
    this.size = size;
    this.set({ state: "loading", fraction: 0 });
    this.boot();
  }

  private boot(): Promise<Engine> {
    const engine = this.start(this.size);
    this.engine = engine;
    engine.catch((error: unknown) => {
      if (this.engine === engine) this.engine = null;
      this.set({
        state: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    });
    return engine;
  }

  private async start(size: CoachSize): Promise<Engine> {
    const gpu = await checkGpu();
    if (!gpu.ok) throw new Error(gpu.reason);
    const model = gpu.f16 ? COACH_MODELS[size].f16 : COACH_MODELS[size].f32;
    const { CreateWebWorkerMLCEngine } = await import("@mlc-ai/web-llm");
    this.worker?.terminate();
    const worker = new Worker(new URL("../workers/coach.worker.ts", import.meta.url), { type: "module" });
    this.worker = worker;
    const engine = await CreateWebWorkerMLCEngine(worker, model, {
      initProgressCallback: (report) => {
        if (this.current.state !== "ready") this.set({ state: "loading", fraction: report.progress });
      },
    });
    this.set({ state: "ready" });
    return engine as unknown as Engine;
  }

  /** After a crash the old engine is dead: start a fresh one (the model loads from the browser cache). */
  private restart(): Promise<Engine> {
    this.set({ state: "loading", fraction: 0 });
    return this.boot();
  }

  // WebLLM's JSON grammar can fail on some setups. When it does, retry without it
  // for the rest of the session; the prompt spells out the JSON shape and the
  // parser pulls the object out of plain text.
  private grammar = true;

  private async withGrammar<T>(engine: Engine, task: (engine: Engine, grammar: boolean) => Promise<T>): Promise<T> {
    try {
      return await task(engine, this.grammar);
    } catch (error) {
      // Grammar failures and GPU resets both leave the engine unusable. Start a
      // fresh one and retry once without the grammar, which stays off afterwards.
      console.warn("The AI interviewer crashed; restarting it and retrying.", error);
      this.grammar = false;
      let fresh: Engine;
      try {
        fresh = await this.restart();
      } catch {
        throw error;
      }
      try {
        return await task(fresh, false);
      } catch (again) {
        const message = again instanceof Error ? again.message : String(again);
        throw new Error(
          this.size === "better"
            ? `${message}. Your graphics chip may not have enough memory for "Sharper feedback"; try "Faster".`
            : message,
          { cause: again },
        );
      }
    }
  }

  private run<T>(task: (engine: Engine) => Promise<T>): Promise<T> {
    if (!this.engine) return Promise.reject(new Error("The AI interviewer is off."));
    // One request at a time: the model can't run two jobs at once.
    const run = this.queue.then(async () =>
      task(await (this.engine ?? Promise.reject(new Error("The AI interviewer is off.")))),
    );
    this.queue = run.catch(() => undefined);
    return run;
  }

  review(input: CoachInput, onFollowUp?: (question: string) => void): Promise<CoachFeedback> {
    return this.run((current) =>
      this.withGrammar(current, async (engine, grammar) => {
        // Ask for the follow-up on its own first: a short prompt and a short reply,
        // so the interview can move on while the full review is still being written.
        let asked: string | null = null;
        if (onFollowUp) {
          try {
            const reply = (await engine.chat.completions.create({
              messages: buildFollowUpMessages(input),
              temperature: 0.6,
              max_tokens: 60,
            })) as { choices: { message: { content: string | null } }[] };
            const line = (reply.choices[0]?.message.content ?? "").trim().split("\n")[0] ?? "";
            asked = cleanFollowUp(line.replace(/^["']+|["']+$/g, ""));
          } catch (error) {
            console.warn("Quick follow-up failed; it will come with the review.", error);
          }
          if (asked) onFollowUp(asked);
        }
        const stream = (await engine.chat.completions.create({
          messages: buildMessages(input),
          temperature: 0.4,
          max_tokens: 900,
          stream: true,
          ...(grammar
            ? {
                response_format: {
                  type: "json_object",
                  schema: JSON.stringify(responseSchema(input)),
                },
              }
            : {}),
        })) as AsyncIterable<{
          choices: { delta?: { content?: string | null } }[];
        }>;
        let text = "";
        for await (const chunk of stream) {
          text += chunk.choices[0]?.delta?.content ?? "";
          // Fallback: if the quick request failed, ask as soon as the review writes one.
          if (!asked && onFollowUp) {
            asked = earlyFollowUp(text);
            if (asked) onFollowUp(asked);
          }
        }
        const feedback = parseFeedback(text, input);
        // Keep the report consistent with the question that was actually asked.
        return asked ? { ...feedback, followUp: asked } : feedback;
      }),
    );
  }

  planJob(input: JobInput): Promise<JobPlan> {
    return this.run((current) =>
      this.withGrammar(current, async (engine, grammar) => {
        const reply = (await engine.chat.completions.create({
          messages: buildJobMessages(input),
          temperature: 0.5,
          max_tokens: 700,
          ...(grammar
            ? {
                response_format: {
                  type: "json_object",
                  schema: JSON.stringify(jobSchema()),
                },
              }
            : {}),
        })) as { choices: { message: { content: string | null } }[] };
        return parseJobPlan(reply.choices[0]?.message.content ?? "", input.count);
      }),
    );
  }
}

/** Test build only: a canned model reply that still goes through parseFeedback. */
class MockCoach extends Observable implements Coach {
  load() {
    if (this.current.state === "idle") this.set({ state: "ready" });
  }

  async review(input: CoachInput, onFollowUp?: (question: string) => void): Promise<CoachFeedback> {
    await new Promise((r) => setTimeout(r, 100));
    onFollowUp?.("How did you decide how to split the work between teammates?");
    await new Promise((r) => setTimeout(r, 300));
    // Quotes come from the mock transcript; the second rubric part is "missing".
    const quotes = [
      "in my second year I led a team project",
      "",
      "I split the work into smaller tasks",
      "we shipped on time and got an A",
      "I split the work into smaller tasks",
    ];
    const parts = Object.fromEntries(
      rubricFor(input).map((p, i) => [p.key, { present: quotes[i] !== "", quote: quotes[i] ?? "" }]),
    );
    const reply = JSON.stringify({
      ...parts,
      strength: "You gave a concrete project and a clear outcome.",
      improvements: ["Say what your own responsibility was before describing the actions."],
      rewrites: [
        {
          said: "I think the result was good",
          better: "The result: we shipped on time and got an A.",
        },
        {
          said: "words that were never said",
          better: "This rewrite should be dropped.",
        },
      ],
      model_answer:
        "In my second year I led a team project to build [what the project was]. My job was to [your responsibility]. I split the work into smaller tasks, gave each teammate a clear owner, and checked in twice a week. We shipped on time and got an A, and I learned to plan around the riskiest part first.",
      follow_up: "How did you decide how to split the work between teammates",
    });
    return parseFeedback(reply, input);
  }

  async planJob(input: JobInput): Promise<JobPlan> {
    await new Promise((r) => setTimeout(r, 300));
    const reply = JSON.stringify({
      role: "Junior Data Analyst at Northwind",
      questions: [
        {
          question: "Why do you want to work as a data analyst at Northwind?",
          type: "general",
          requirement: "Interest in the role",
        },
        {
          question: "Tell me about a time you used SQL to answer a question",
          type: "behavioural",
          requirement: "SQL",
        },
        {
          question: "How would you explain a dashboard to a non-technical manager?",
          type: "technical",
          requirement: "Communicating insights",
        },
        {
          question: "Tell me about a time you used SQL to answer a question?",
          type: "behavioural",
          requirement: "SQL",
        },
      ],
    });
    return parseJobPlan(reply, input.count);
  }
}

let shared: Coach | null = null;

export function getCoach(): Coach {
  shared ??= import.meta.env.VITE_COACH === "mock" ? new MockCoach() : new WebLLMCoach();
  return shared;
}
