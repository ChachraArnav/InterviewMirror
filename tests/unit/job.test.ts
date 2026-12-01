import { describe, expect, it } from "vitest";

import {
  buildJobMessages,
  buildMessages,
  earlyFollowUp,
  parseFeedback,
  parseJobPlan,
  POSTING_MAX_CHARS,
  RESUME_MAX_CHARS,
  responseSchema,
  ROLE_FIT_KEY,
  rubricFor,
  type CoachInput,
} from "../../src/lib/coach";
import { jobFit } from "../../src/lib/jobFit";

const transcript =
  "Um so I guess the project was a dashboard for paramedic response times. I wrote the SQL queries and built it in Power BI, and managers used it in staffing meetings.";

const input: CoachInput = {
  track: "job",
  kind: "behavioural",
  requirement: "SQL",
  role: "Junior Data Analyst at Northwind",
  question: "Tell me about a time you used SQL.",
  transcript,
};

describe("better wording", () => {
  it("keeps rewrites only when the words replaced were really said", () => {
    const reply = JSON.stringify({
      follow_up: "Which query was hardest",
      rewrites: [
        { said: "Um so I guess the project was", better: "I built" },
        { said: "I led a team of twenty", better: "Invented." },
        { said: "I wrote the SQL queries", better: "I wrote the SQL queries" },
      ],
      model_answer:
        "At York Region I built a dashboard for paramedic response times. I wrote the SQL queries that pulled the data, built the report in Power BI, and managers used it in staffing meetings, which [the result, e.g. what changed] .",
      improvements: [],
    });
    const f = parseFeedback(reply, input);
    expect(f.rewrites).toEqual([{ said: "Um so I guess the project was", better: "I built" }]);
    expect(f.modelAnswer).toMatch(/\[the result/);
    expect(f.followUp).toBe("Which query was hardest?");
  });

  it("drops a model answer that is too short to help", () => {
    const f = parseFeedback(JSON.stringify({ model_answer: "Say more." }), input);
    expect(f.modelAnswer).toBeNull();
    expect(f.rewrites).toEqual([]);
  });

  it("asks for concrete changes, rewrites and placeholders instead of invented facts", () => {
    const [system, user] = buildMessages({ ...input, previous: ["Add a number to the result."] });
    expect(system.content).toMatch(/No generic advice/);
    expect(system.content).toMatch(/square brackets/);
    expect(system.content).toMatch(/Add a number to the result/);
    expect(system.content).toContain(input.role);
    expect(user.content).toContain("Job requirement this question tests: SQL");
    // Spelled out for when the model has to run without a JSON grammar.
    expect(system.content).toContain('"role_fit":{"present":true,"quote":"..."}');
  });

  it("puts the follow-up first so it can be read while the rest streams in", () => {
    const schema = responseSchema(input);
    expect(Object.keys(schema.properties)[0]).toBe("follow_up");
    expect(earlyFollowUp('{"follow_up": "Why Power BI')).toBeNull();
    expect(earlyFollowUp('{"follow_up": "Why \\"Power BI\\"", "situation"')).toBe('Why "Power BI"?');
  });
});

describe("job mode", () => {
  it("adds the job requirement to the rubric for that question type", () => {
    const keys = rubricFor(input).map((p) => p.key);
    expect(keys).toEqual(["situation", "task", "action", "result", ROLE_FIT_KEY]);
    expect(rubricFor({ track: "behavioural" }).map((p) => p.key)).not.toContain(ROLE_FIT_KEY);
  });

  it("trims long postings and resumes to fit the model", () => {
    const [, user] = buildJobMessages({ posting: "x".repeat(9000), resume: "y".repeat(9000), count: 3 });
    expect(user.content.match(/x/g)!.length).toBe(POSTING_MAX_CHARS);
    expect(user.content.match(/y/g)!.length).toBe(RESUME_MAX_CHARS);
    const [system] = buildJobMessages({ posting: "p", resume: "", count: 5 });
    expect(system.content).toContain("exactly 5 interview questions");
    expect(system.content).not.toMatch(/resume is included/);
  });

  it("cleans the plan: question marks, valid types, no duplicates, right count", () => {
    const plan = parseJobPlan(
      JSON.stringify({
        role: "Junior Data Analyst at Northwind",
        questions: [
          { question: "Why this role", type: "general", requirement: "Interest" },
          { question: "Tell me about SQL?", type: "weird", requirement: "SQL" },
          { question: "Why this role?", type: "general", requirement: "Interest" },
          { question: "", type: "technical", requirement: "Python" },
          { question: "Explain a join?", type: "technical", requirement: "SQL joins" },
          { question: "One too many?", type: "technical", requirement: "Extra" },
        ],
      }),
      3,
    );
    expect(plan.role).toBe("Junior Data Analyst at Northwind");
    expect(plan.questions).toEqual([
      { text: "Why this role?", kind: "general", requirement: "Interest" },
      { text: "Tell me about SQL?", kind: "general", requirement: "SQL" },
      { text: "Explain a join?", kind: "technical", requirement: "SQL joins" },
    ]);
  });

  it("fails clearly when the model writes no usable questions", () => {
    expect(() => parseJobPlan(JSON.stringify({ role: "x", questions: [] }), 3)).toThrow(/couldn't write questions/);
  });

  it("counts a requirement as shown only with a verified quote", () => {
    const reply = JSON.stringify({ [ROLE_FIT_KEY]: { present: true, quote: "I wrote the SQL queries" } });
    const shown = { question: { requirement: "SQL" }, feedback: parseFeedback(reply, input) };
    const invented = {
      question: { requirement: "Python" },
      feedback: parseFeedback(
        JSON.stringify({ [ROLE_FIT_KEY]: { present: true, quote: "I automated it in Python" } }),
        { ...input, requirement: "Python" },
      ),
    };
    const fit = jobFit(["SQL", "Python", "Communication", "SQL"], [shown, invented]);
    expect(fit).toEqual([
      { requirement: "SQL", status: "shown", quote: "I wrote the SQL queries" },
      { requirement: "Python", status: "not-shown", quote: null },
      { requirement: "Communication", status: "not-checked", quote: null },
    ]);
  });
});
