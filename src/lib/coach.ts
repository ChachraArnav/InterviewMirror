/**
 * The AI interviewer: a small language model that reads one answer, checks it
 * against a rubric for the question type, shows better wording, and asks a
 * follow-up. In job mode it also writes the questions from a job posting.
 *
 * The model runs in the browser on the GPU (WebLLM + WebGPU). Its output is
 * constrained to a JSON schema, then checked here: a rubric part only counts
 * as covered if the quote the model gives really appears in the transcript,
 * and a suggested rewrite is only shown if the words it replaces are yours.
 */

import type { QuestionKind, TrackId } from "./questions";

export interface RubricPart {
  key: string;
  label: string;
  /** What the model should look for. */
  meaning: string;
}

export const RUBRICS: Record<Exclude<TrackId, "job">, RubricPart[]> = {
  behavioural: [
    {
      key: "situation",
      label: "Situation",
      meaning: "the context: where, when, what was going on",
    },
    {
      key: "task",
      label: "Task",
      meaning: "the speaker's own goal or responsibility",
    },
    {
      key: "action",
      label: "Action",
      meaning: "specific steps the speaker personally took",
    },
    {
      key: "result",
      label: "Result",
      meaning: "the outcome, ideally measurable, or what they learned",
    },
  ],
  technical: [
    {
      key: "definition",
      label: "Definition",
      meaning: "a clear, correct explanation of the concept",
    },
    {
      key: "example",
      label: "Example",
      meaning: "a concrete example or use case",
    },
    {
      key: "tradeoff",
      label: "Trade-off",
      meaning: "a limitation, comparison or when not to use it",
    },
  ],
  general: [
    {
      key: "focus",
      label: "Direct answer",
      meaning: "an answer to the actual question near the start",
    },
    {
      key: "evidence",
      label: "Evidence",
      meaning: "a specific experience, project or skill backing it up",
    },
    {
      key: "fit",
      label: "Link to the role",
      meaning: "a connection to the job or company",
    },
  ],
  custom: [
    {
      key: "focus",
      label: "Direct answer",
      meaning: "an answer to the actual question near the start",
    },
    {
      key: "evidence",
      label: "Evidence",
      meaning: "a specific example or detail backing it up",
    },
    {
      key: "close",
      label: "Clear finish",
      meaning: "a concluding point or outcome",
    },
  ],
};

export const ROLE_FIT_KEY = "role_fit";

export interface RubricCheck extends RubricPart {
  present: boolean;
  /** Words from the transcript that show this part, verified to exist. */
  quote: string | null;
}

export interface Rewrite {
  /** Words the candidate actually said, verified against the transcript. */
  said: string;
  better: string;
}

export interface CoachFeedback {
  checks: RubricCheck[];
  strength: string | null;
  improvements: string[];
  /** "You said X, try Y" pairs. */
  rewrites: Rewrite[];
  /** A stronger version of the whole answer, built from what was said. */
  modelAnswer: string | null;
  followUp: string | null;
}

export interface CoachInput {
  track: TrackId;
  question: string;
  transcript: string;
  /** Job mode: question type, the requirement it tests, and the role. */
  kind?: QuestionKind;
  requirement?: string;
  role?: string;
  /** Advice already given this session, so the model doesn't repeat itself. */
  previous?: string[];
}

/** The rubric for one answer: by question type, plus the job requirement if there is one. */
export function rubricFor(input: Pick<CoachInput, "track" | "kind" | "requirement">): RubricPart[] {
  const base = RUBRICS[input.kind ?? (input.track === "job" ? "general" : input.track)];
  if (!input.requirement) return base;
  return [
    ...base,
    {
      key: ROLE_FIT_KEY,
      label: "Shows what the job needs",
      meaning: `evidence the candidate has this job requirement: ${input.requirement}`,
    },
  ];
}

export function responseSchema(input: Pick<CoachInput, "track" | "kind" | "requirement">) {
  const parts = rubricFor(input);
  return {
    type: "object",
    properties: {
      // First, so the follow-up question can be asked before the rest is written.
      follow_up: { type: "string" },
      ...Object.fromEntries(
        parts.map((p) => [
          p.key,
          {
            type: "object",
            properties: {
              present: { type: "boolean" },
              quote: { type: "string" },
            },
            required: ["present", "quote"],
          },
        ]),
      ),
      strength: { type: "string" },
      improvements: { type: "array", items: { type: "string" } },
      rewrites: {
        type: "array",
        items: {
          type: "object",
          properties: { said: { type: "string" }, better: { type: "string" } },
          required: ["said", "better"],
        },
      },
      model_answer: { type: "string" },
    },
    required: ["follow_up", ...parts.map((p) => p.key), "strength", "improvements", "rewrites", "model_answer"],
  };
}

/** The reply's shape spelled out, for when the model runs without a JSON grammar. */
function feedbackShape(parts: RubricPart[]): string {
  const skeleton = {
    follow_up: "...",
    ...Object.fromEntries(parts.map((p) => [p.key, { present: true, quote: "..." }])),
    strength: "...",
    improvements: ["..."],
    rewrites: [{ said: "...", better: "..." }],
    model_answer: "...",
  };
  return JSON.stringify(skeleton);
}

export function buildMessages(input: CoachInput) {
  const { question, transcript, role, requirement, previous } = input;
  const parts = rubricFor(input);
  const rubric = parts.map((p) => `- ${p.key}: ${p.meaning}`).join("\n");
  const system = [
    "You are an experienced, fair job interviewer coaching a new computer science graduate.",
    role ? `The candidate is interviewing for this role: ${role}.` : "",
    "You will get an interview question and a transcript of the candidate's spoken answer.",
    "Judge only what the transcript says. Never invent experiences the candidate did not mention.",
    "",
    "For each rubric part, set present to true only if the answer clearly covers it,",
    "and copy a short exact quote (3 to 12 words) from the transcript as evidence.",
    'If it is missing, set present to false and quote to "".',
    "",
    "Rubric:",
    rubric,
    "",
    "strength: one sentence on what this specific answer did well, naming what they said.",
    "improvements: one to three specific changes for this answer. Each one must say exactly",
    "what to add or cut, referring to their actual story. No generic advice like 'be more specific'.",
    "rewrites: one or two weak phrases copied exactly from the transcript (said), each with a",
    "stronger way to say the same thing (better), in the candidate's voice, first person.",
    "model_answer: the candidate's answer rewritten as a strong spoken answer of 80 to 130 words,",
    "first person, keeping their facts. Where a detail is missing, write a short placeholder in",
    "square brackets, like [what the result was] or [a number], instead of making it up.",
    "follow_up: one natural follow-up question a real interviewer would ask next,",
    "digging into something the candidate actually mentioned. Under 25 words.",
    previous && previous.length
      ? `Earlier advice in this session (don't repeat it, find something new):\n${previous.map((p) => `- ${p}`).join("\n")}`
      : "",
    `Reply with one JSON object only, shaped like this: ${feedbackShape(parts)}`,
  ]
    .filter((line, i, all) => line !== "" || (all[i - 1] ?? "") !== "")
    .join("\n");
  const user = [
    `Question: ${question}`,
    requirement ? `Job requirement this question tests: ${requirement}` : "",
    `Transcript of the answer:\n"""${transcript}"""`,
  ]
    .filter(Boolean)
    .join("\n\n");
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

const unquote = (s: string) => s.trim().replace(/^["'“‘]+|["'”’]+$/g, "");

function parseJson(raw: string, what: string): Record<string, unknown> {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error(`The AI interviewer did not return ${what}.`);
  return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
}

/** Turn the model's JSON into feedback we trust; throws if it isn't JSON at all. */
export function parseFeedback(raw: string, input: CoachInput): CoachFeedback {
  const data = parseJson(raw, "feedback");

  const checks = rubricFor(input).map((part) => {
    const item = (data[part.key] ?? {}) as {
      present?: unknown;
      quote?: unknown;
    };
    const quote = typeof item.quote === "string" ? unquote(item.quote) : "";
    const verified = quote !== "" && quoteInTranscript(quote, input.transcript);
    return {
      ...part,
      present: item.present === true && verified,
      quote: verified ? quote : null,
    };
  });

  const improvements = (Array.isArray(data.improvements) ? data.improvements : [])
    .map((s) => sentence(s))
    .filter((s): s is string => s !== null)
    .slice(0, 3);

  const rewrites = (Array.isArray(data.rewrites) ? data.rewrites : [])
    .map((r) => {
      const item = (r ?? {}) as { said?: unknown; better?: unknown };
      const said = typeof item.said === "string" ? unquote(item.said) : "";
      const better = sentence(typeof item.better === "string" ? unquote(item.better) : null, 200);
      if (!better || !quoteInTranscript(said, input.transcript)) return null;
      if (squash(better) === squash(said)) return null;
      return { said, better };
    })
    .filter((r): r is Rewrite => r !== null)
    .slice(0, 2);

  const modelAnswer = sentence(data.model_answer, 1200);

  const followUp = cleanFollowUp(data.follow_up);

  return {
    checks,
    strength: sentence(data.strength),
    improvements,
    rewrites,
    modelAnswer: modelAnswer && modelAnswer.split(/\s+/).length >= 30 ? modelAnswer : null,
    followUp,
  };
}

/** Tidy a follow-up question into one question ending in "?". */
export function cleanFollowUp(value: unknown): string | null {
  const text = sentence(value, 200);
  if (!text) return null;
  return text.endsWith("?") ? text : `${text.replace(/[.!]+$/, "")}?`;
}

/** A tiny prompt that only asks for the follow-up, so it can be asked before the full review. */
export function buildFollowUpMessages(input: CoachInput) {
  const system = [
    "You are a job interviewer.",
    input.role ? `The candidate is interviewing for: ${input.role}.` : "",
    "Ask one natural follow-up question about something the candidate actually said.",
    "Under 25 words. Reply with the question only.",
  ]
    .filter(Boolean)
    .join(" ");
  const user = `Question: ${input.question}\n\nTheir answer:\n"""${input.transcript.slice(0, 2500)}"""`;
  return [
    { role: "system" as const, content: system },
    { role: "user" as const, content: user },
  ];
}

/** Pull the follow-up out of a reply that is still being written, once it's complete. */
export function earlyFollowUp(partial: string): string | null {
  const match = /"follow_up"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(partial);
  if (!match) return null;
  try {
    return cleanFollowUp(JSON.parse(`"${match[1]}"`));
  } catch {
    return null;
  }
}

/** Answers shorter than this aren't worth a model call. */
export const MIN_WORDS_FOR_COACH = 15;

/* ---------------------------------------------------------------- Job mode */

export interface JobInput {
  posting: string;
  resume: string;
  count: number;
}

export interface JobQuestion {
  text: string;
  kind: QuestionKind;
  requirement: string;
}

export interface JobPlan {
  role: string;
  questions: JobQuestion[];
}

/** Keep the prompt inside the small models' context window. */
export const POSTING_MAX_CHARS = 3500;
export const RESUME_MAX_CHARS = 2000;
export const POSTING_MIN_CHARS = 150;

const KINDS: QuestionKind[] = ["behavioural", "technical", "general"];

export function jobSchema() {
  return {
    type: "object",
    properties: {
      role: { type: "string" },
      questions: {
        type: "array",
        items: {
          type: "object",
          properties: {
            question: { type: "string" },
            type: { type: "string", enum: KINDS },
            requirement: { type: "string" },
          },
          required: ["question", "type", "requirement"],
        },
      },
    },
    required: ["role", "questions"],
  };
}

export function buildJobMessages({ posting, resume, count }: JobInput) {
  const system = [
    "You are a hiring manager preparing a realistic interview for a new graduate.",
    "Read the job posting and pick the most important requirements: skills, tools and qualities.",
    `Write exactly ${count} interview questions for this role.`,
    "Each question tests one requirement from the posting. Use different requirements where you can.",
    "Mix the types: behavioural (tell me about a time...), technical (explain or how would you...),",
    "and general (why this role, motivation). Start with one general question.",
    resume.trim()
      ? "A resume is included. Where it fits, ask about the candidate's real projects or jobs by name."
      : "",
    "role: the job title and company, for example 'Junior Data Analyst at Acme'.",
    "requirement: the requirement in 2 to 8 words, using the posting's wording.",
    "question: one question, under 30 words, ending with a question mark.",
    'Reply with one JSON object only, shaped like this: {"role": "...", "questions": [{"question": "...", "type": "behavioural", "requirement": "..."}]}',
  ]
    .filter(Boolean)
    .join("\n");
  const user = [
    `Job posting:\n"""${posting.trim().slice(0, POSTING_MAX_CHARS)}"""`,
    resume.trim() ? `Candidate's resume:\n"""${resume.trim().slice(0, RESUME_MAX_CHARS)}"""` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  return [
    { role: "system" as const, content: system },
    { role: "user" as const, content: user },
  ];
}

/** Clean up the model's interview plan; throws if nothing usable came back. */
export function parseJobPlan(raw: string, count: number): JobPlan {
  const data = parseJson(raw, "any questions");
  const seen = new Set<string>();
  const questions: JobQuestion[] = [];
  for (const item of Array.isArray(data.questions) ? data.questions : []) {
    const q = (item ?? {}) as {
      question?: unknown;
      type?: unknown;
      requirement?: unknown;
    };
    let text = sentence(q.question, 220);
    const requirement = sentence(q.requirement, 80);
    if (!text || !requirement) continue;
    if (!text.endsWith("?")) text = `${text.replace(/[.!]+$/, "")}?`;
    const key = squash(text);
    if (seen.has(key)) continue;
    seen.add(key);
    const kind = KINDS.includes(q.type as QuestionKind) ? (q.type as QuestionKind) : "general";
    questions.push({ text, kind, requirement });
    if (questions.length === count) break;
  }
  if (questions.length === 0) throw new Error("The AI interviewer couldn't write questions from that posting.");
  return { role: sentence(data.role, 120) ?? "this role", questions };
}
