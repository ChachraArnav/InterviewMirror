import { describe, expect, it } from "vitest";

import {
  analyseTiming,
  coachingNotes,
  countOwnership,
  countWords,
  findMarks,
  formatSeconds,
  measureAnswer,
  rateFillers,
  rateLength,
  ratePace,
} from "../../src/lib/analysis";

const fillers = (text: string) =>
  findMarks(text)
    .filter((m) => m.kind === "filler")
    .map((m) => m.text.toLowerCase());
const hedges = (text: string) =>
  findMarks(text)
    .filter((m) => m.kind === "hedge")
    .map((m) => m.text.toLowerCase());

describe("filler words", () => {
  it("finds filler sounds", () => {
    expect(fillers("Um, I worked on it. Uh, and then, umm, we shipped. Hmm.")).toEqual([
      "um",
      "uh",
      "umm",
      "hmm",
    ]);
  });

  it("counts 'like' only when it is used as a filler", () => {
    expect(fillers("I like Python and it looks like a good fit.")).toEqual([]);
    expect(fillers("It was, like, really slow.")).toEqual(["like"]);
    expect(fillers("So like we had to rewrite it.")).toEqual(["like"]);
  });

  it("counts 'you know' as a tag but not as a real question", () => {
    expect(fillers("We had a deadline, you know, so I split the work.")).toEqual(["you know"]);
    expect(fillers("Do you know what a hash map is?")).toEqual([]);
  });

  it("finds basically, literally and 'I mean,'", () => {
    expect(fillers("I mean, it was basically literally broken.")).toEqual([
      "i mean",
      "basically",
      "literally",
    ]);
  });

  it("does not match words that only contain a filler", () => {
    expect(fillers("The umbrella and the human error were huge.")).toEqual([]);
  });

  it("marks are sorted, do not overlap and point at the right text", () => {
    const text = "Um, so like, I think it worked, you know.";
    const marks = findMarks(text);
    for (const mark of marks) expect(text.slice(mark.start, mark.end)).toBe(mark.text);
    for (let i = 1; i < marks.length; i++) expect(marks[i].start).toBeGreaterThanOrEqual(marks[i - 1].end);
  });
});

describe("hedges and ownership", () => {
  it("finds hedges", () => {
    expect(hedges("I think it was maybe the best option, kind of.")).toEqual([
      "i think",
      "maybe",
      "kind of",
    ]);
  });

  it("counts I versus we", () => {
    expect(countOwnership("We planned it. I wrote the API and my teammate tested it with us.")).toEqual({
      i: 2,
      we: 2,
    });
  });
});

describe("words and pace", () => {
  it("counts words including contractions and hyphens", () => {
    expect(countWords("I'm a full-stack dev, 4th year.")).toBe(6);
  });

  it("measures pace over speaking time and leaves filler sounds out of the word count", () => {
    const transcript = `um ${"word ".repeat(150)}`;
    const timing = { heard: true, speechStart: 2, speechEnd: 62, pauses: [] };
    const m = measureAnswer(transcript, timing, 70);
    expect(m.words).toBe(150);
    expect(m.speakingSeconds).toBe(60);
    expect(m.wordsPerMinute).toBe(150);
    expect(m.fillers).toBe(1);
    expect(m.fillersPerMinute).toBe(1);
  });

  it("gives no rates for very short answers", () => {
    const m = measureAnswer("Yes.", { heard: true, speechStart: 0, speechEnd: 1, pauses: [] }, 1);
    expect(m.wordsPerMinute).toBeNull();
    expect(m.fillersPerMinute).toBeNull();
  });
});

/** Synthetic audio: a 200 Hz tone where `speech` is true, near-silence elsewhere. */
function audio(segments: [seconds: number, speech: boolean][], rate = 16000) {
  const total = segments.reduce((n, [s]) => n + s, 0);
  const samples = new Float32Array(Math.round(total * rate));
  let i = 0;
  for (const [seconds, speech] of segments) {
    for (let k = 0; k < seconds * rate; k++, i++) {
      samples[i] = speech ? 0.2 * Math.sin((2 * Math.PI * 200 * i) / rate) : 0.001 * Math.sin(i);
    }
  }
  return samples;
}

describe("speech timing from audio", () => {
  it("finds where speech starts and ends", () => {
    const t = analyseTiming(audio([[1, false], [5, true], [1, false]]), 16000);
    expect(t.heard).toBe(true);
    expect(t.speechStart).toBeCloseTo(1, 1);
    expect(t.speechEnd).toBeCloseTo(6, 1);
    expect(t.pauses).toEqual([]);
  });

  it("finds pauses of two seconds or more but not short gaps", () => {
    const t = analyseTiming(
      audio([[3, true], [1, false], [3, true], [3, false], [3, true]]),
      16000,
    );
    expect(t.pauses).toHaveLength(1);
    expect(t.pauses[0].start).toBeCloseTo(7, 1);
    expect(t.pauses[0].end - t.pauses[0].start).toBeCloseTo(3, 1);
  });

  it("reports silence as not heard", () => {
    expect(analyseTiming(audio([[3, false]]), 16000).heard).toBe(false);
    expect(analyseTiming(new Float32Array(0), 16000).heard).toBe(false);
  });

  it("feeds long pauses into the answer metrics", () => {
    const t = analyseTiming(audio([[3, true], [5, false], [3, true]]), 16000);
    const m = measureAnswer("word ".repeat(30), t, 11);
    expect(m.longPauses).toBe(1);
    expect(m.longestPause).toBeCloseTo(5, 1);
  });
});

describe("ratings and coaching", () => {
  it("rates pace, fillers and length", () => {
    expect(ratePace(140)).toBe("good");
    expect(ratePace(110)).toBe("watch");
    expect(ratePace(200)).toBe("work-on");
    expect(ratePace(null)).toBeNull();
    expect(rateFillers(1)).toBe("good");
    expect(rateFillers(4)).toBe("watch");
    expect(rateFillers(8)).toBe("work-on");
    expect(rateLength(90, { min: 60, max: 120 })).toBe("good");
    expect(rateLength(50, { min: 60, max: 120 })).toBe("watch");
    expect(rateLength(20, { min: 60, max: 120 })).toBe("work-on");
  });

  it("gives specific notes for a short, filler-heavy, 'we'-heavy answer", () => {
    const transcript = "Um, we, like, built it. Uh, we, like, tested it, you know. We shipped it, um, and we won.";
    const timing = { heard: true, speechStart: 0, speechEnd: 20, pauses: [] };
    const notes = coachingNotes(measureAnswer(transcript, timing, 20), { min: 60, max: 120 }, true);
    expect(notes[0]).toMatch(/^Short answer/);
    expect(notes.some((n) => n.includes("filler word"))).toBe(true);
    expect(notes.some((n) => n.includes('"we"'))).toBe(true);
  });

  it("says when nothing was heard", () => {
    const notes = coachingNotes(measureAnswer("", null, 10), { min: 60, max: 120 }, false);
    expect(notes).toEqual([expect.stringMatching(/No speech/)]);
  });

  it("formats durations", () => {
    expect(formatSeconds(42)).toBe("42 s");
    expect(formatSeconds(120)).toBe("2 min");
    expect(formatSeconds(95)).toBe("1 min 35 s");
  });
});
