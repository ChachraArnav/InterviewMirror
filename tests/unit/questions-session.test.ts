import { beforeEach, describe, expect, it } from "vitest";

import { parseCustomQuestions, pickQuestions, questionsFor } from "../../src/lib/questions";
import { sessionMarkdown } from "../../src/lib/report";
import { clearSessions, loadSessions, saveSession, summarise, toSaved, type Answer } from "../../src/lib/session";
import { measureAnswer } from "../../src/lib/analysis";

describe("questions", () => {
  it("parses custom questions, stripping numbers and bullets", () => {
    const parsed = parseCustomQuestions("1. Why us?\n- Tell me about SQL.\n\n  • What is REST?  \nok");
    expect(parsed.map((q) => q.text)).toEqual(["Why us?", "Tell me about SQL.", "What is REST?"]);
  });

  it("picks distinct questions and puts 'Tell me about yourself' first", () => {
    const pool = questionsFor("general");
    for (let seed = 0; seed < 20; seed++) {
      let s = seed + 1;
      const random = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
      const picked = pickQuestions(pool, 5, random);
      expect(new Set(picked.map((q) => q.id)).size).toBe(5);
      const opener = picked.findIndex((q) => q.text === "Tell me about yourself.");
      expect(opener === -1 || opener === 0).toBe(true);
    }
  });

  it("never asks for more questions than the bank has", () => {
    expect(pickQuestions(questionsFor("general"), 50)).toHaveLength(questionsFor("general").length);
  });
});

function answer(transcript: string, seconds: number): Answer {
  const timing = { heard: true, speechStart: 0, speechEnd: seconds, pauses: [] };
  return {
    question: { id: "q", text: "Tell me about yourself.", track: "general" },
    mediaUrl: null,
    hasVideo: false,
    durationSeconds: seconds,
    status: "done",
    transcript,
    timing,
    metrics: measureAnswer(transcript, timing, seconds),
  };
}

describe("sessions", () => {
  beforeEach(() => clearSessions());

  it("weights session rates by speaking time", () => {
    const a = answer("word ".repeat(120), 60); // 120 wpm
    const b = answer("um ".repeat(6) + "word ".repeat(360), 120); // 180 wpm, 3 fillers/min
    const s = summarise([a.metrics!, b.metrics!]);
    expect(s.wordsPerMinute).toBe(160);
    expect(s.fillers).toBe(6);
    expect(s.fillersPerMinute).toBe(2);
  });

  it("saves only finished answers, without recordings, and loads them back", () => {
    const pending: Answer = { ...answer("x", 1), status: "processing" };
    const saved = toSaved("s1", "general", [answer("Hello there, I am Arnav.", 30), pending]);
    expect(saved.answers).toHaveLength(1);
    expect(JSON.stringify(saved)).not.toContain("mediaUrl");
    expect(saveSession(saved)).toBe(true);
    expect(loadSessions()).toEqual([saved]);
  });

  it("survives corrupt storage", () => {
    localStorage.setItem("interview-mirror:sessions", "{not json");
    expect(loadSessions()).toEqual([]);
  });

  it("writes a Markdown report", () => {
    const md = sessionMarkdown(toSaved("s2", "general", [answer("Um, I am a CS student.", 30)]));
    expect(md).toContain("# Interview Mirror practice: Opening questions");
    expect(md).toContain("## 1. Tell me about yourself.");
    expect(md).toContain("> Um, I am a CS student.");
  });
});
