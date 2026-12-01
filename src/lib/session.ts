import type { AnswerMetrics, SpeechTiming } from "./analysis";
import type { CoachFeedback } from "./coach";
import type { GazeSummary } from "./gaze";
import type { Question, TrackId } from "./questions";

export interface Answer {
  question: Question;
  /** Object URL of the recording, kept in memory for this visit only. */
  mediaUrl: string | null;
  hasVideo: boolean;
  durationSeconds: number;
  status: "processing" | "done" | "error";
  error?: string;
  transcript?: string;
  timing?: SpeechTiming | null;
  metrics?: AnswerMetrics;
  feedback?: CoachFeedback;
  gaze?: GazeSummary;
  /** Why there is no AI feedback, when it was switched on. */
  feedbackNote?: string;
}

export interface SavedAnswer {
  question: string;
  transcript: string;
  durationSeconds: number;
  metrics: Omit<AnswerMetrics, "marks">;
  followUp?: boolean;
  /** Job mode: the job requirement this question tested. */
  requirement?: string;
  feedback?: CoachFeedback;
  /** Share of the answer spent looking at the camera, 0–1. */
  eyeContact?: number;
}

export interface SavedSession {
  id: string;
  date: string;
  track: TrackId;
  /** Job mode: the role the interview was for. */
  role?: string;
  answers: SavedAnswer[];
}

const KEY = "interview-mirror:sessions";

/** Saved sessions live only in this browser's local storage. */
export function loadSessions(): SavedSession[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSession(session: SavedSession): boolean {
  try {
    const sessions = loadSessions().filter((s) => s.id !== session.id);
    sessions.push(session);
    localStorage.setItem(KEY, JSON.stringify(sessions.slice(-100)));
    return true;
  } catch {
    return false;
  }
}

export function deleteSession(id: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(loadSessions().filter((s) => s.id !== id)));
  } catch {
    /* storage unavailable: nothing to delete */
  }
}

export function clearSessions(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
}

export function toSaved(
  id: string,
  track: TrackId,
  answers: Answer[],
  date = new Date(),
  role?: string,
): SavedSession {
  return {
    id,
    date: date.toISOString(),
    track,
    ...(role ? { role } : {}),
    answers: answers
      .filter((a) => a.status === "done" && a.metrics)
      .map((a) => {
        const { marks: _marks, ...metrics } = a.metrics!;
        void _marks;
        return {
          question: a.question.text,
          transcript: a.transcript ?? "",
          durationSeconds: a.durationSeconds,
          metrics,
          ...(a.question.followUpOf ? { followUp: true } : {}),
          ...(a.question.requirement ? { requirement: a.question.requirement } : {}),
          ...(a.feedback ? { feedback: a.feedback } : {}),
          ...(a.gaze?.eyeContact != null ? { eyeContact: a.gaze.eyeContact } : {}),
        };
      }),
  };
}

export interface SessionSummary {
  answers: number;
  words: number;
  speakingSeconds: number;
  wordsPerMinute: number | null;
  fillers: number;
  fillersPerMinute: number | null;
  hedges: number;
}

/** Totals across answers; rates are weighted by speaking time, not averaged per answer. */
export function summarise(metrics: Omit<AnswerMetrics, "marks">[]): SessionSummary {
  const words = metrics.reduce((n, m) => n + m.words, 0);
  const seconds = metrics.reduce((n, m) => n + m.speakingSeconds, 0);
  const fillers = metrics.reduce((n, m) => n + m.fillers, 0);
  const minutes = seconds / 60;
  const enough = seconds >= 5 && words > 0;
  return {
    answers: metrics.length,
    words,
    speakingSeconds: seconds,
    wordsPerMinute: enough ? Math.round(words / minutes) : null,
    fillers,
    fillersPerMinute: enough ? Math.round((fillers / minutes) * 10) / 10 : null,
    hedges: metrics.reduce((n, m) => n + m.hedges, 0),
  };
}

/** Average eye contact across answers that measured it, weighted by speaking time. */
export function averageEyeContact(answers: SavedAnswer[]): number | null {
  const measured = answers.filter((a) => a.eyeContact !== undefined && a.metrics.speakingSeconds > 0);
  const seconds = measured.reduce((n, a) => n + a.metrics.speakingSeconds, 0);
  if (!seconds) return null;
  return measured.reduce((n, a) => n + a.eyeContact! * a.metrics.speakingSeconds, 0) / seconds;
}
