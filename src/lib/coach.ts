/**
 * The AI interviewer: a small language model that reads one answer, checks it
 * against a simple rubric for the question type, and asks a follow-up.
 *
 * The model runs in the browser on the GPU (WebLLM + WebGPU). Its output is
 * constrained to a JSON schema, then checked here: a rubric part only counts
 * as covered if the quote the model gives really appears in the transcript.
 */

import type { TrackId } from "./questions";

export interface RubricPart {
  key: string;
  label: string;
  /** What the model should look for. */
  meaning: string;
}

export const RUBRICS: Record<TrackId, RubricPart[]> = {
  behavioural: [
    { key: "situation", label: "Situation", meaning: "the context: where, when, what was going on" },
    { key: "task", label: "Task", meaning: "the speaker's own goal or responsibility" },
    { key: "action", label: "Action", meaning: "specific steps the speaker personally took" },
    { key: "result", label: "Result", meaning: "the outcome, ideally measurable, or what they learned" },
  ],
  technical: [
    { key: "definition", label: "Definition", meaning: "a clear, correct explanation of the concept" },
    { key: "example", label: "Example", meaning: "a concrete example or use case" },
    { key: "tradeoff", label: "Trade-off", meaning: "a limitation, comparison or when not to use it" },
  ],
  general: [
    { key: "focus", label: "Direct answer", meaning: "an answer to the actual question near the start" },
    { key: "evidence", label: "Evidence", meaning: "a specific experience, project or skill backing it up" },
    { key: "fit", label: "Link to the role", meaning: "a connection to the job or company" },
  ],
  custom: [
    { key: "focus", label: "Direct answer", meaning: "an answer to the actual question near the start" },
    { key: "evidence", label: "Evidence", meaning: "a specific example or detail backing it up" },
    { key: "close", label: "Clear finish", meaning: "a concluding point or outcome" },
  ],
};

export interface RubricCheck extends RubricPart {
  present: boolean;
  /** Words from the transcript that show this part, verified to exist. */
  quote: string | null;
}

export interface CoachFeedback {
  checks: RubricCheck[];
  strength: string | null;
  improvements: string[];
  followUp: string | null;
}

export interface CoachInput {
  track: TrackId;
  question: string;
  transcript: string;
}

export function responseSchema(track: TrackId) {
  const parts = RUBRICS[track];
  return {
    type: "object",
    properties: {
      ...Object.fromEntries(
        parts.map((p) => [
          p.key,
          {
            type: "object",
            properties: { present: { type: "boolean" }, quote: { type: "string" } },
            required: ["present", "quote"],
          },
        ]),
      ),
      strength: { type: "string" },
      improvements: { type: "array", items: { type: "string" } },
      follow_up: { type: "string" },
    },
    required: [...parts.map((p) => p.key), "strength", "improvements", "follow_up"],
  };
}

export function buildMessages({ track, question, transcript }: CoachInput) {
  const parts = RUBRICS[track];
  const rubric = parts.map((p) => `- ${p.key}: ${p.meaning}`).join("\n");
  const system = [
    "You are an experienced, fair job interviewer coaching a new computer science graduate.",
    "You will get an interview question and a transcript of the candidate's spoken answer.",
    "Judge only what the transcript says. Never invent details the candidate did not say.",
    "",
    "For each rubric part, set present to true only if the answer clearly covers it,",
    "and copy a short exact quote (3 to 12 words) from the transcript as evidence.",
    'If it is missing, set present to false and quote to "".',
    "",
    "Rubric:",
    rubric,
    "",
    "strength: one sentence on what the answer did well.",
    "improvements: one to three short, specific suggestions, each one sentence.",
    "follow_up: one natural follow-up question a real interviewer would ask next,",
    "digging into something the candidate actually mentioned. Under 25 words.",
    "Reply with JSON only.",
  ].join("\n");
  const user = `Question: ${question}\n\nTranscript of the answer:\n"""${transcript}"""`;
  return [
    { role: "system" as const, content: system },
    { role: "user" as const, content: user },
  ];
}

const squash = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** True when the quote's words appear in order in the transcript. */
export function quoteInTranscript(quote: string, transcript: string): boolean {
  const q = squash(quote);
  return q.split(" ").length >= 2 && squash(transcript).includes(q);
}

function sentence(value: unknown, max = 240): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length < 3) return null;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** Turn the model's JSON into feedback we trust; throws if it isn't JSON at all. */
export function parseFeedback(raw: string, input: CoachInput): CoachFeedback {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("The AI interviewer did not return feedback.");
  const data = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;

  const checks = RUBRICS[input.track].map((part) => {
    const item = (data[part.key] ?? {}) as { present?: unknown; quote?: unknown };
    const quote = typeof item.quote === "string" ? item.quote.trim().replace(/^["'“]|["'”]$/g, "") : "";
    const verified = quote !== "" && quoteInTranscript(quote, input.transcript);
    return { ...part, present: item.present === true && verified, quote: verified ? quote : null };
  });

  const improvements = (Array.isArray(data.improvements) ? data.improvements : [])
    .map((s) => sentence(s))
    .filter((s): s is string => s !== null)
    .slice(0, 3);

  let followUp = sentence(data.follow_up, 200);
  if (followUp && !followUp.endsWith("?")) followUp = `${followUp.replace(/[.!]+$/, "")}?`;

  return { checks, strength: sentence(data.strength), improvements, followUp };
}

/** Answers shorter than this aren't worth a model call. */
export const MIN_WORDS_FOR_COACH = 15;
