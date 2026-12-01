import type { LengthTarget } from "./analysis";

export type TrackId = "behavioural" | "technical" | "general" | "custom" | "job";

/** The question types the AI interviewer has a rubric for. */
export type QuestionKind = "behavioural" | "technical" | "general";

export interface Question {
  id: string;
  text: string;
  track: TrackId;
  /** Set on follow-up questions the AI interviewer asked about an earlier answer. */
  followUpOf?: string;
  /** Job mode: the type of question, which picks its rubric. */
  kind?: QuestionKind;
  /** Job mode: the requirement from the job posting this question tests. */
  requirement?: string;
}

export interface Track {
  id: TrackId;
  name: string;
  description: string;
  target: LengthTarget;
  /** Shown under the question while answering. */
  hint: string;
}

export const TRACKS: Track[] = [
  {
    id: "behavioural",
    name: "Behavioural",
    description: "Tell me about a time… Practise structured stories.",
    target: { min: 60, max: 120 },
    hint: "Situation, task, what you did, and the result.",
  },
  {
    id: "technical",
    name: "Technical concepts",
    description: "Explain CS fundamentals out loud, clearly and simply.",
    target: { min: 30, max: 120 },
    hint: "Define it, give an example, mention a trade-off.",
  },
  {
    id: "general",
    name: "Opening questions",
    description: "Tell me about yourself, why this role, and the classics.",
    target: { min: 45, max: 120 },
    hint: "Keep it relevant to the role and end on why you're here.",
  },
  {
    id: "custom",
    name: "My own questions",
    description: "Paste questions from a job posting or your prep notes.",
    target: { min: 45, max: 120 },
    hint: "Answer as you would in the real interview.",
  },
  {
    id: "job",
    name: "For a specific job",
    description: "Paste a job posting. The AI interviewer writes questions for that role and checks your fit.",
    target: { min: 45, max: 120 },
    hint: "Tie your answer to what this job needs.",
  },
];

const BANK: Record<QuestionKind, string[]> = {
  behavioural: [
    "Tell me about a time you disagreed with a teammate. How did you handle it?",
    "Describe a project you're proud of. What was your part in it?",
    "Tell me about a time you made a mistake at work or school. What did you do next?",
    "Describe a time you had to learn something new quickly.",
    "Tell me about a time you had to meet a tight deadline.",
    "Give an example of a time you took the lead without being asked.",
    "Tell me about a time you received critical feedback. How did you respond?",
    "Describe a time you had to explain something technical to a non-technical person.",
    "Tell me about a time a project didn't go as planned.",
    "Describe a situation where you had to juggle several priorities at once.",
    "Tell me about a time you helped a teammate who was struggling.",
    "Give an example of a time you improved a process or a piece of work.",
    "Tell me about a time you had to work with incomplete information.",
    "Describe a time you went beyond what was expected of you.",
  ],
  technical: [
    "What is the difference between a process and a thread?",
    "What happens when you type a URL into a browser and press Enter?",
    "Explain what a REST API is to someone who has never built one.",
    "What is the difference between SQL and NoSQL databases? When would you pick each?",
    "Explain Big O notation and give an example.",
    "What is the difference between a stack and a queue?",
    "How does a hash table work, and what happens on a collision?",
    "What is a database index and when can it hurt performance?",
    "Explain the difference between authentication and authorisation.",
    "What is version control, and how do you use branches in Git?",
    "What is the difference between unit tests and integration tests?",
    "Explain overfitting in machine learning and how to reduce it.",
    "What is a race condition and how can you prevent one?",
    "How would you find out why a web page is loading slowly?",
  ],
  general: [
    "Tell me about yourself.",
    "Why do you want this role?",
    "What is your greatest strength?",
    "What is something you're working on improving?",
    "Where do you see yourself in a few years?",
    "Why should we hire you over other new graduates?",
    "What kind of team environment do you work best in?",
    "Walk me through your résumé.",
  ],
};

export function questionsFor(track: QuestionKind): Question[] {
  return BANK[track].map((text, i) => ({ id: `${track}-${i}`, text, track }));
}

/** One question per non-empty line; numbering and bullets are stripped. */
export function parseCustomQuestions(input: string): Question[] {
  return input
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
    .filter((line) => line.length >= 5)
    .slice(0, 20)
    .map((text, i) => ({ id: `custom-${i}`, text, track: "custom" as const }));
}

/** Pick `count` questions at random; "Tell me about yourself" leads opening sets. */
export function pickQuestions(pool: Question[], count: number, random = Math.random): Question[] {
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const picked = shuffled.slice(0, Math.min(count, shuffled.length));
  const opener = picked.findIndex((q) => q.text === "Tell me about yourself.");
  if (opener > 0) picked.unshift(...picked.splice(opener, 1));
  return picked;
}

export function trackById(id: TrackId): Track {
  return TRACKS.find((t) => t.id === id) ?? TRACKS[0];
}
