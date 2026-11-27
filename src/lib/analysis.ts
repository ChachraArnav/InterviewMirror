/**
 * Delivery analysis for one answer.
 *
 * Everything here is rule-based and runs on the transcript text and the raw
 * audio samples, so it is fast, deterministic and testable. Nothing is
 * guessed by a model.
 */

export type MarkKind = "filler" | "hedge";

export interface Mark {
  kind: MarkKind;
  /** Character offsets into the transcript. */
  start: number;
  end: number;
  text: string;
}

export interface Pause {
  /** Seconds from the start of the recording. */
  start: number;
  end: number;
}

export interface SpeechTiming {
  /** False when the recording is silent or too quiet to analyse. */
  heard: boolean;
  /** First and last moment with speech, in seconds. */
  speechStart: number;
  speechEnd: number;
  /** Silences of at least MIN_PAUSE_S between the first and last speech. */
  pauses: Pause[];
}

export type Rating = "good" | "watch" | "work-on";

export interface AnswerMetrics {
  words: number;
  /** Seconds from first to last speech; falls back to the recording length. */
  speakingSeconds: number;
  wordsPerMinute: number | null;
  fillers: number;
  fillersPerMinute: number | null;
  hedges: number;
  longestPause: number;
  longPauses: number;
  /** Behavioural answers only: how often you said I/my vs we/our. */
  ownership: { i: number; we: number };
  marks: Mark[];
}

// Filler sounds. "er"/"erm"/"ah" are included; "oh" is not, since it is often meaningful.
const FILLER_SOUNDS = /\b(?:u+m+|u+h+|uh-huh|e+r+m+|er|a+h+|h+m+|m{2,})\b/gi;

// Phrases that are fillers only in some positions. Each regex captures the
// phrase in group 1 so surrounding context can be required without marking it.
const FILLER_PHRASES: RegExp[] = [
  // "like" next to a comma, or straight after and/so/just/um: "it was, like, slow"
  /(?:,\s*|\b(?:and|so|just|um|uh)\s+)(like)\b/gi,
  /\b(like)(?=\s*,)/gi,
  // "you know" as a tag: followed by a comma, full stop or the end
  /\b(you know)(?=\s*[,.?!]|\s*$)/gi,
  // "I mean," at the start of a thought
  /\b(I mean)(?=\s*,)/gi,
  /\b(basically|literally)\b/gi,
];

const HEDGES =
  /\b(I think|I guess|I feel like|kind of|sort of|maybe|probably|hopefully|I'm not sure)\b/gi;

export const MIN_PAUSE_S = 2;
export const LONG_PAUSE_S = 4;

function collect(text: string, pattern: RegExp, kind: MarkKind, group = 0): Mark[] {
  const marks: Mark[] = [];
  for (const match of text.matchAll(pattern)) {
    const phrase = match[group] ?? match[0];
    const offset = (match.index ?? 0) + match[0].lastIndexOf(phrase);
    marks.push({ kind, start: offset, end: offset + phrase.length, text: phrase });
  }
  return marks;
}

/** Filler words and hedges in the transcript, sorted, with overlaps removed. */
export function findMarks(text: string): Mark[] {
  const all = [
    ...collect(text, FILLER_SOUNDS, "filler"),
    ...FILLER_PHRASES.flatMap((p) => collect(text, p, "filler", 1)),
    ...collect(text, HEDGES, "hedge"),
  ].sort((a, b) => a.start - b.start || b.end - a.end);

  const kept: Mark[] = [];
  for (const mark of all) {
    const last = kept[kept.length - 1];
    if (last && mark.start < last.end) continue;
    kept.push(mark);
  }
  return kept;
}

export function countWords(text: string): number {
  return (text.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) ?? []).length;
}

export function countOwnership(text: string): { i: number; we: number } {
  return {
    i: (text.match(/\b(?:I|I'm|I've|I'd|me|my|myself)\b/g) ?? []).length,
    we: (text.match(/\b(?:we|we're|we've|we'd|us|our|ourselves)\b/gi) ?? []).length,
  };
}

/**
 * Find speech and silence in mono audio using frame loudness (RMS).
 *
 * The threshold adapts to the recording: it sits a fixed fraction of the way
 * from the background noise level to the loud speech level, so it works in a
 * quiet room and a noisy one.
 */
export function analyseTiming(
  samples: Float32Array,
  sampleRate: number,
  frameMs = 30,
): SpeechTiming {
  const frameSize = Math.max(1, Math.round((sampleRate * frameMs) / 1000));
  const frames = Math.floor(samples.length / frameSize);
  const silent: SpeechTiming = { heard: false, speechStart: 0, speechEnd: 0, pauses: [] };
  if (frames === 0) return silent;

  const rms = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = f * frameSize; i < (f + 1) * frameSize; i++) sum += samples[i] * samples[i];
    rms[f] = Math.sqrt(sum / frameSize);
  }

  const sorted = Array.from(rms).sort((a, b) => a - b);
  const floor = sorted[Math.floor(frames * 0.1)];
  const peak = sorted[Math.min(frames - 1, Math.floor(frames * 0.95))];
  if (peak < 0.01 || peak < floor * 2) return silent;
  const threshold = floor + (peak - floor) * 0.15;

  const seconds = frameMs / 1000;
  const voiced = Array.from(rms, (v) => v > threshold);
  const first = voiced.indexOf(true);
  const last = voiced.lastIndexOf(true);

  const pauses: Pause[] = [];
  let runStart = -1;
  for (let f = first; f <= last; f++) {
    if (!voiced[f] && runStart < 0) runStart = f;
    if (voiced[f] && runStart >= 0) {
      if ((f - runStart) * seconds >= MIN_PAUSE_S) {
        pauses.push({ start: runStart * seconds, end: f * seconds });
      }
      runStart = -1;
    }
  }

  return {
    heard: true,
    speechStart: first * seconds,
    speechEnd: (last + 1) * seconds,
    pauses,
  };
}

export function measureAnswer(
  transcript: string,
  timing: SpeechTiming | null,
  durationSeconds: number,
): AnswerMetrics {
  const marks = findMarks(transcript);
  const fillers = marks.filter((m) => m.kind === "filler").length;
  const hedges = marks.filter((m) => m.kind === "hedge").length;
  // Filler sounds are not counted as words for pace.
  const sounds = (transcript.match(FILLER_SOUNDS) ?? []).length;
  const words = Math.max(0, countWords(transcript) - sounds);

  const speakingSeconds =
    timing?.heard ? timing.speechEnd - timing.speechStart : Math.max(0, durationSeconds);
  const minutes = speakingSeconds / 60;
  const enough = speakingSeconds >= 5 && words > 0;
  const pauses = timing?.pauses ?? [];

  return {
    words,
    speakingSeconds,
    wordsPerMinute: enough ? Math.round(words / minutes) : null,
    fillers,
    fillersPerMinute: enough ? Math.round((fillers / minutes) * 10) / 10 : null,
    hedges,
    longestPause: pauses.reduce((m, p) => Math.max(m, p.end - p.start), 0),
    longPauses: pauses.filter((p) => p.end - p.start >= LONG_PAUSE_S).length,
    ownership: countOwnership(transcript),
    marks,
  };
}

export interface LengthTarget {
  min: number;
  max: number;
}

export function ratePace(wpm: number | null): Rating | null {
  if (wpm === null) return null;
  if (wpm < 100 || wpm > 185) return "work-on";
  if (wpm < 120 || wpm > 165) return "watch";
  return "good";
}

export function rateFillers(perMinute: number | null): Rating | null {
  if (perMinute === null) return null;
  if (perMinute <= 2) return "good";
  if (perMinute <= 5) return "watch";
  return "work-on";
}

export function rateLength(seconds: number, target: LengthTarget): Rating {
  if (seconds < target.min * 0.5 || seconds > target.max * 1.5) return "work-on";
  if (seconds < target.min || seconds > target.max) return "watch";
  return "good";
}

/** Plain-language coaching notes, most important first. */
export function coachingNotes(
  m: AnswerMetrics,
  target: LengthTarget,
  behavioural: boolean,
): string[] {
  const notes: string[] = [];
  if (m.words === 0) return ["No speech was picked up. Check that the right microphone is selected."];

  if (m.speakingSeconds < target.min) {
    notes.push(
      `Short answer (${formatSeconds(m.speakingSeconds)}). Aim for about ${formatSeconds(target.min)} to ${formatSeconds(target.max)}: add a concrete example or the result.`,
    );
  } else if (m.speakingSeconds > target.max * 1.15) {
    notes.push(
      `Long answer (${formatSeconds(m.speakingSeconds)}). Try to land it within ${formatSeconds(target.max)}; cut background and get to your actions sooner.`,
    );
  }

  const pace = ratePace(m.wordsPerMinute);
  if (pace !== "good" && m.wordsPerMinute !== null) {
    notes.push(
      m.wordsPerMinute < 120
        ? `Pace was ${m.wordsPerMinute} words a minute, on the slow side. Shorter sentences help keep energy up.`
        : `Pace was ${m.wordsPerMinute} words a minute, on the fast side. Pause briefly after each key point.`,
    );
  }

  if (rateFillers(m.fillersPerMinute) !== "good" && m.fillers > 0) {
    notes.push(
      `${m.fillers} filler word${m.fillers === 1 ? "" : "s"}` +
        (m.fillersPerMinute === null ? "" : ` (${m.fillersPerMinute} a minute)`) +
        `. A silent pause sounds more confident than "um".`,
    );
  }

  if (m.hedges >= 3) {
    notes.push(
      `${m.hedges} hedges like "I think" or "maybe". State what you did and know directly.`,
    );
  }

  if (m.longPauses > 0) {
    notes.push(
      `${m.longPauses} long pause${m.longPauses === 1 ? "" : "s"} (longest ${m.longestPause.toFixed(1)} s). Fine for thinking, but a short bridging phrase helps: "Let me think about the best example."`,
    );
  }

  if (behavioural && m.ownership.we > m.ownership.i && m.ownership.we >= 3) {
    notes.push(
      `You said "we" ${m.ownership.we} times and "I" ${m.ownership.i} times. Interviewers want your part: say what you did.`,
    );
  }

  return notes;
}

export function formatSeconds(seconds: number): string {
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  const rest = s % 60;
  return rest ? `${Math.floor(s / 60)} min ${rest} s` : `${s / 60} min`;
}
