import { useCallback, useEffect, useRef, useState } from "react";

import { formatSeconds } from "../lib/analysis";
import { recorderMimeType } from "../lib/audio";
import { PcmTap, type PcmClip } from "../lib/pcm";
import type { GazeSample } from "../lib/gaze";
import { getGazeTracker } from "../lib/gazeTracker";
import type { Question, Track } from "../lib/questions";
import type { Answer } from "../lib/session";
import { Mirror } from "./Mirror";

export interface RecordedAnswer {
  question: Question;
  /** Raw microphone samples, for analysis. */
  audio: PcmClip;
  /** The recording for replay (video with sound, or sound only). */
  media: Blob;
  hasVideo: boolean;
  durationSeconds: number;
  /** Eye-contact samples, when the camera was on and face tracking loaded. */
  gaze: GazeSample[] | null;
}

/** What happens to a recorded answer: the full analysis, and the follow-up as soon as it exists. */
export interface AnswerJob {
  answer: Promise<Answer>;
  followUp: Promise<string | null>;
}

interface Props {
  questions: Question[];
  track: Track;
  speak: boolean;
  camera: boolean;
  /** Ask an AI follow-up after each main question. */
  followUps: boolean;
  coachReady: boolean;
  onAnswer: (answer: RecordedAnswer) => AnswerJob;
  onFinish: () => void;
  onQuit: () => void;
}

type Phase = "asking" | "ready" | "recording" | "thinking";

/** Longest we wait for a follow-up before moving on. */
const FOLLOW_UP_WAIT_MS = 90_000;

function speakQuestion(text: string, onDone: () => void): () => void {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
    onDone();
    return () => {};
  }
  let finished = false;
  const done = () => {
    if (!finished) {
      finished = true;
      onDone();
    }
  };
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 1;
  utterance.onend = done;
  utterance.onerror = done;
  synth.cancel();
  synth.speak(utterance);
  // Some browsers never fire onend; don't leave the user waiting.
  const fallback = setTimeout(done, 1500 + text.split(/\s+/).length * 450);
  return () => {
    clearTimeout(fallback);
    finished = true;
    synth.cancel();
  };
}

export function Interview({
  questions: initialQuestions,
  track,
  speak,
  camera,
  followUps,
  coachReady,
  onAnswer,
  onFinish,
  onQuit,
}: Props) {
  // Follow-up questions are inserted into this list as the interview goes.
  const [questions, setQuestions] = useState(initialQuestions);
  const queue = useRef(initialQuestions);
  const waiting = useRef<{ cancel: () => void } | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("asking");
  const [elapsed, setElapsed] = useState(0);
  const recorders = useRef<{ media: MediaRecorder; chunks: Blob[]; started: number } | null>(null);
  const tap = useRef<PcmTap | null>(null);
  const [micReady, setMicReady] = useState(false);
  const stopSpeaking = useRef<() => void>(() => {});
  const videoEl = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (camera) getGazeTracker().prepare();
  }, [camera]);
  const limit = track.target.max + 60;
  const question = questions[index];

  // Ask for the camera and microphone once for the whole interview.
  useEffect(() => {
    let cancelled = false;
    let acquired: MediaStream | null = null;
    (async () => {
      try {
        acquired = await navigator.mediaDevices.getUserMedia({ audio: true, video: camera });
      } catch {
        if (camera) {
          try {
            acquired = await navigator.mediaDevices.getUserMedia({ audio: true });
          } catch {
            /* handled below */
          }
        }
      }
      if (cancelled) {
        acquired?.getTracks().forEach((t) => t.stop());
        return;
      }
      if (acquired) setStream(acquired);
      else
        setMediaError(
          "Interview Mirror needs your microphone. Allow microphone access in the address bar, then reload the page.",
        );
    })();
    return () => {
      cancelled = true;
      acquired?.getTracks().forEach((t) => t.stop());
    };
  }, [camera]);

  // Read each question aloud when it appears.
  useEffect(() => {
    setPhase("asking");
    if (!speak) {
      setPhase("ready");
      return;
    }
    stopSpeaking.current = speakQuestion(question.text, () => setPhase((p) => (p === "asking" ? "ready" : p)));
    return () => stopSpeaking.current();
  }, [question, speak]);

  const next = useCallback(() => {
    if (index + 1 < queue.current.length) setIndex(index + 1);
    else onFinish();
  }, [index, onFinish]);

  // Set up raw microphone capture once the stream is ready.
  useEffect(() => {
    if (!stream) return;
    let live = true;
    let created: PcmTap | null = null;
    PcmTap.create(stream)
      .then((t) => {
        created = t;
        if (live) {
          tap.current = t;
          setMicReady(true);
        } else t.close();
      })
      .catch((error) => {
        console.error(error);
        if (live) setMediaError("This browser couldn't open the microphone for analysis. Try Chrome or Edge.");
      });
    return () => {
      live = false;
      created?.close();
      tap.current = null;
      setMicReady(false);
    };
  }, [stream]);

  const start = useCallback(() => {
    if (!stream || !tap.current || recorders.current) return;
    stopSpeaking.current();
    const hasVideo = stream.getVideoTracks().length > 0;
    const media = new MediaRecorder(stream, { mimeType: recorderMimeType(hasVideo) });
    const chunks: Blob[] = [];
    media.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    // Deliver data every second, so nothing is lost if stopping misbehaves.
    media.start(1000);
    void tap.current.begin();
    if (hasVideo && videoEl.current) getGazeTracker().start(videoEl.current);
    recorders.current = { media, chunks, started: performance.now() };
    setElapsed(0);
    setPhase("recording");
  }, [stream]);

  const stop = useCallback(async () => {
    const current = recorders.current;
    if (!current) return;
    recorders.current = null;
    const durationSeconds = (performance.now() - current.started) / 1000;
    const audio = tap.current?.end() ?? { samples: new Float32Array(0), sampleRate: 48000 };
    const hasVideo = current.media.mimeType.startsWith("video");
    const gaze = hasVideo ? getGazeTracker().stop() : null;
    const media = await new Promise<Blob>((resolve) => {
      current.media.onstop = () => resolve(new Blob(current.chunks, { type: current.media.mimeType }));
      current.media.stop();
    });
    const job = onAnswer({
      question,
      audio,
      media,
      hasVideo,
      durationSeconds,
      gaze,
    });

    // Main questions get an AI follow-up when the interviewer model is ready.
    if (followUps && coachReady && !question.followUpOf) {
      setPhase("thinking");
      let cancelled = false;
      const timeout = new Promise<null>((resolve) => {
        const timer = setTimeout(() => resolve(null), FOLLOW_UP_WAIT_MS);
        waiting.current = {
          cancel: () => {
            cancelled = true;
            clearTimeout(timer);
            resolve(null);
          },
        };
      });
      const asked = await Promise.race([job.followUp, timeout]);
      waiting.current = null;
      const text = cancelled ? null : asked;
      if (text) {
        const followUp: Question = {
          id: `${question.id}-follow-up`,
          text,
          track: question.track,
          followUpOf: question.id,
          ...(question.kind ? { kind: question.kind } : {}),
          ...(question.requirement ? { requirement: question.requirement } : {}),
        };
        queue.current = [...queue.current.slice(0, index + 1), followUp, ...queue.current.slice(index + 1)];
        setQuestions(queue.current);
      }
    }
    next();
  }, [question, onAnswer, next, followUps, coachReady, index]);

  // Recording clock and the hard time limit.
  useEffect(() => {
    if (phase !== "recording") return;
    const timer = setInterval(() => {
      const started = recorders.current?.started;
      if (started === undefined) return;
      const seconds = (performance.now() - started) / 1000;
      setElapsed(seconds);
      if (seconds >= limit) void stop();
    }, 250);
    return () => clearInterval(timer);
  }, [phase, limit, stop]);

  // Space bar starts and stops an answer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const target = e.target as HTMLElement;
      if (target.closest("button, input, textarea, select")) return;
      e.preventDefault();
      if (phase === "recording") void stop();
      else if (phase !== "thinking") start();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, start, stop]);

  // Release the camera when leaving.
  useEffect(() => () => stream?.getTracks().forEach((t) => t.stop()), [stream]);

  const skip = () => {
    stopSpeaking.current();
    next();
  };
  const mainCount = questions.filter((q) => !q.followUpOf).length;
  const mainNumber = questions.slice(0, index + 1).filter((q) => !q.followUpOf).length;

  const recording = phase === "recording";
  const remaining = Math.max(0, limit - elapsed);

  return (
    <section className="interview" aria-live="polite">
      <div className="interview-stage">
        <Mirror
          videoRef={videoEl}
          stream={stream}
          recording={recording}
          placeholder={
            mediaError ? null : stream ? "Camera off. Audio only." : "Waiting for camera and microphone…"
          }
        />
      </div>

      <div className="interview-side">
        <div className="progress-line">
          <span className="cue-progress">
            <span className="cue-bulbs" aria-hidden="true">
              {Array.from({ length: mainCount }, (_, i) => (
                <i key={i} className={i < mainNumber ? "lit" : ""} />
              ))}
            </span>
            <span>
              {question.followUpOf ? "Follow-up to question " : "Question "}
              {mainNumber} of {mainCount}
            </span>
          </span>
          <button type="button" className="link" onClick={onQuit}>
            End interview
          </button>
        </div>

        <h2 className="question" key={question.id}>
          {question.text}
        </h2>
        <p className="question-hint">
          {question.followUpOf ? "The interviewer asked this about your last answer." : track.hint}
        </p>

        {mediaError ? (
          <p className="callout error" role="alert">
            {mediaError}
          </p>
        ) : phase === "thinking" ? (
          <div className="controls thinking" role="status">
            <span className="thinking-dots" aria-hidden="true" />
            <p>The interviewer is reading your answer…</p>
            <button type="button" className="button quiet" onClick={() => waiting.current?.cancel()}>
              Skip follow-up
            </button>
          </div>
        ) : (
          <div className="controls">
            {recording ? (
              <>
                <div className="clock" aria-label="Answer time">
                  <span className="clock-elapsed">{formatClock(elapsed)}</span>
                  <span className="clock-limit">
                    {remaining < 30 ? `${Math.ceil(remaining)} s left` : `of ${formatSeconds(limit)} max`}
                  </span>
                </div>
                <button type="button" className="button primary" onClick={() => void stop()}>
                  {index + 1 < questions.length || (followUps && coachReady && !question.followUpOf)
                    ? "Finish answer"
                    : "Finish interview"}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="button primary"
                  onClick={start}
                  disabled={!stream || !micReady}
                >
                  Start answering
                </button>
                <button type="button" className="button quiet" onClick={skip}>
                  Skip question
                </button>
                <p className="key-hint">
                  {phase === "asking" ? "Reading the question… " : ""}Press Space to start and stop.
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function formatClock(seconds: number) {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
