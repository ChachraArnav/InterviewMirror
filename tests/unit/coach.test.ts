import { describe, expect, it } from "vitest";

import {
  buildMessages,
  parseFeedback,
  quoteInTranscript,
  responseSchema,
  RUBRICS,
  type CoachInput,
} from "../../src/lib/coach";

const input: CoachInput = {
  track: "behavioural",
  question: "Tell me about a time you met a tight deadline.",
  transcript:
    "In my third year our capstone demo was moved up a week. I was responsible for the backend, " +
    "so I cut two features and wrote the API over the weekend. We demoed on time.",
};

const reply = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    situation: { present: true, quote: "our capstone demo was moved up a week" },
    task: { present: true, quote: "I was responsible for the backend" },
    action: { present: true, quote: "I cut two features" },
    result: { present: true, quote: "We demoed on time" },
    strength: "Clear ownership of the backend.",
    improvements: ["Add a number to the result.", "Say what you learned."],
    follow_up: "Which two features did you cut, and why",
    ...overrides,
  });

describe("quote checking", () => {
  it("matches quotes regardless of case and punctuation", () => {
    expect(quoteInTranscript("i cut two features", input.transcript)).toBe(true);
    expect(quoteInTranscript("We demoed on time.", input.transcript)).toBe(true);
  });

  it("rejects quotes that were not said, and one-word quotes", () => {
    expect(quoteInTranscript("I led a team of ten", input.transcript)).toBe(false);
    expect(quoteInTranscript("backend", input.transcript)).toBe(false);
  });
});

describe("parseFeedback", () => {
  it("keeps rubric parts in order with verified quotes", () => {
    const feedback = parseFeedback(reply(), input);
    expect(feedback.checks.map((c) => c.key)).toEqual(["situation", "task", "action", "result"]);
    expect(feedback.checks.every((c) => c.present && c.quote)).toBe(true);
    expect(feedback.improvements).toHaveLength(2);
  });

  it("does not count a part as covered when the quote was invented", () => {
    const feedback = parseFeedback(
      reply({ result: { present: true, quote: "revenue went up 40 percent" } }),
      input,
    );
    const result = feedback.checks.find((c) => c.key === "result")!;
    expect(result.present).toBe(false);
    expect(result.quote).toBeNull();
  });

  it("treats missing parts as not covered", () => {
    const feedback = parseFeedback(JSON.stringify({ strength: "ok", improvements: [], follow_up: "" }), input);
    expect(feedback.checks.every((c) => !c.present)).toBe(true);
    expect(feedback.followUp).toBeNull();
  });

  it("turns the follow-up into a question", () => {
    expect(parseFeedback(reply(), input).followUp).toBe("Which two features did you cut, and why?");
  });

  it("tolerates text around the JSON and caps improvements at three", () => {
    const raw = `Here you go:\n${reply({ improvements: ["a one", "b two", "c three", "d four"] })}\nThanks`;
    expect(parseFeedback(raw, input).improvements).toEqual(["a one", "b two", "c three"]);
  });

  it("throws when there is no JSON", () => {
    expect(() => parseFeedback("Sorry, I can't help.", input)).toThrow();
  });
});

describe("prompt and schema", () => {
  it("uses the rubric for the question type", () => {
    for (const track of ["behavioural", "technical", "general", "custom"] as const) {
      const schema = responseSchema({ track });
      for (const part of RUBRICS[track]) expect(schema.required).toContain(part.key);
      expect(schema.required).toContain("follow_up");
    }
  });

  it("includes the question and transcript, and tells the model not to invent details", () => {
    const [system, user] = buildMessages(input);
    expect(system.content).toMatch(/Never invent experiences/);
    expect(user.content).toContain(input.question);
    expect(user.content).toContain(input.transcript);
  });
});

describe("quick follow-up prompt", () => {
  it("is short and carries the question, answer and role", async () => {
    const { buildFollowUpMessages } = await import("../../src/lib/coach");
    const [system, user] = buildFollowUpMessages({
      track: "behavioural",
      question: "Tell me about a team project.",
      transcript: "I led a team of four and we built a budgeting app.",
      role: "Junior Developer at Acme",
    });
    expect(system.content).toContain("Junior Developer at Acme");
    expect(system.content.length).toBeLessThan(400);
    expect(user.content).toContain("Tell me about a team project.");
    expect(user.content).toContain("budgeting app");
  });
});
