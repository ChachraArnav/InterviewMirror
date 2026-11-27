import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { History } from "./components/History";
import { Interview, type RecordedAnswer } from "./components/Interview";
import { Report } from "./components/Report";
import { Setup, type SetupChoice } from "./components/Setup";
import { analyseTiming, countWords, measureAnswer } from "./lib/analysis";
import { SAMPLE_RATE } from "./lib/audio";
import { NO_AUDIO_MESSAGE, toWhisperRate } from "./lib/pcm";
import { MIN_WORDS_FOR_COACH } from "./lib/coach";
import { summariseGaze } from "./lib/gaze";
import { getCoach } from "./lib/coachEngine";
import { parseCustomQuestions, pickQuestions, questionsFor, trackById, type Question } from "./lib/questions";
import { sessionMarkdown } from "./lib/report";
import { saveSession, summarise, toSaved, type Answer, type SavedSession } from "./lib/session";
import { getTranscriber, type ModelStatus } from "./lib/transcriber";

type Screen = "setup" | "interview" | "report" | "history";

const DEFAULT_CHOICE: SetupChoice = {
  track: "behavioural",
  count: 3,
  custom: "",
  speak: true,
  camera: true,
  coach: true,
  coachSize: "fast",
  followUps: true,
};

function useStatus(source: { subscribe: (l: () => void) => () => void; status: () => ModelStatus }) {
  return useSyncExternalStore(
    (listener) => source.subscribe(listener),
    () => source.status(),
  );
}

function download(session: SavedSession) {
  const blob = new Blob([sessionMarkdown(session)], { type: "text/markdown" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `interview-practice-${session.date.slice(0, 10)}.md`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function App() {
  const [screen, setScreen] = useState<Screen>("setup");
  const [choice, setChoice] = useState<SetupChoice>(DEFAULT_CHOICE);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [saved, setSaved] = useState(false);
  const model = useStatus(getTranscriber());
  const coach = useStatus(getCoach());
  const coachOn = useRef(false);
  const track = trackById(choice.track);
  const urls = useRef<string[]>([]);

  const releaseRecordings = () => {
    urls.current.forEach((url) => URL.revokeObjectURL(url));
    urls.current = [];
  };
  useEffect(() => releaseRecordings, []);

  const start = (next: SetupChoice) => {
    releaseRecordings();
    const pool =
      next.track === "custom" ? parseCustomQuestions(next.custom) : questionsFor(next.track);
    setChoice(next);
    setQuestions(next.track === "custom" ? pool : pickQuestions(pool, next.count));
    setAnswers([]);
    setSaved(false);
    setSessionId(crypto.randomUUID());
    getTranscriber().load();
    coachOn.current = next.coach;
    if (next.coach) getCoach().load(next.coachSize);
    setScreen("interview");
  };

  const onAnswer = useCallback((recorded: RecordedAnswer): Promise<Answer> => {
    const mediaUrl = URL.createObjectURL(recorded.media);
    urls.current.push(mediaUrl);
    setAnswers((list) => [
      ...list,
      {
        question: recorded.question,
        mediaUrl,
        hasVideo: recorded.hasVideo,
        durationSeconds: recorded.durationSeconds,
        status: "processing",
        ...(recorded.gaze ? { gaze: summariseGaze(recorded.gaze, recorded.durationSeconds) } : {}),
      },
    ]);
    // Each recording has its own object URL, so it doubles as the answer's id.
    let latest: Answer = {
      question: recorded.question,
      mediaUrl,
      hasVideo: recorded.hasVideo,
      durationSeconds: recorded.durationSeconds,
      status: "processing",
      ...(recorded.gaze ? { gaze: summariseGaze(recorded.gaze, recorded.durationSeconds) } : {}),
    };
    const update = (patch: Partial<Answer>) => {
      latest = { ...latest, ...patch };
      setAnswers((list) => list.map((a) => (a.mediaUrl === mediaUrl ? { ...a, ...patch } : a)));
    };

    return (async () => {
      try {
        if (recorded.audio.samples.length === 0) throw new Error(NO_AUDIO_MESSAGE);
        const samples = await toWhisperRate(recorded.audio);
        const timing = analyseTiming(samples, SAMPLE_RATE);
        const transcript = timing.heard ? await getTranscriber().transcribe(samples) : "";
        const metrics = measureAnswer(transcript, timing, recorded.durationSeconds);
        if (!coachOn.current) {
          update({ status: "done", transcript, timing, metrics });
          return latest;
        }
        // Show delivery feedback straight away; the AI review fills in after.
        update({ transcript, timing, metrics });
        if (countWords(transcript) < MIN_WORDS_FOR_COACH) {
          update({ status: "done", feedbackNote: "Too short for the AI interviewer to review." });
          return latest;
        }
        try {
          const feedback = await getCoach().review({
            track: recorded.question.track,
            question: recorded.question.text,
            transcript,
          });
          update({ status: "done", feedback });
        } catch (error) {
          update({
            status: "done",
            feedbackNote: `The AI interviewer couldn't review this answer: ${error instanceof Error ? error.message : String(error)}`,
          });
        }
      } catch (error) {
        update({ status: "error", error: error instanceof Error ? error.message : String(error) });
      }
      return latest;
    })();
  }, []);

  // Save once every answer has been analysed.
  const finished = screen === "report" && answers.length > 0 && answers.every((a) => a.status !== "processing");
  useEffect(() => {
    if (finished && answers.some((a) => a.status === "done")) {
      setSaved(saveSession(toSaved(sessionId, choice.track, answers)));
    }
  }, [finished, answers, sessionId, choice.track]);

  const summary = useMemo(() => {
    const done = answers.filter((a) => a.status === "done" && a.metrics).map((a) => a.metrics!);
    return done.length ? summarise(done) : null;
  }, [answers]);

  return (
    <div className="app">
      <header className="topbar">
        <button type="button" className="brand" onClick={() => setScreen("setup")} disabled={screen === "interview"}>
          <span className="brand-mark" aria-hidden="true" />
          Interview Mirror
        </button>
        <nav>
          <ModelPill status={model} name="Speech model" />
          {choice.coach && <ModelPill status={coach} name="AI interviewer" />}
          {screen !== "interview" && (
            <button type="button" className="link" onClick={() => setScreen("history")}>
              Progress
            </button>
          )}
        </nav>
      </header>

      <main>
        {screen === "setup" && <Setup initial={choice} onStart={start} />}
        {screen === "interview" && (
          <Interview
            questions={questions}
            track={track}
            speak={choice.speak}
            camera={choice.camera}
            followUps={choice.coach && choice.followUps}
            coachReady={coach.state === "ready"}
            onAnswer={onAnswer}
            onFinish={() => setScreen("report")}
            onQuit={() => setScreen("report")}
          />
        )}
        {screen === "report" && (
          <Report
            track={track}
            answers={answers}
            summary={summary}
            model={model}
            coach={choice.coach ? coach : null}
            saved={saved}
            onAgain={() => setScreen("setup")}
            onDownload={() => download(toSaved(sessionId, choice.track, answers))}
            onHistory={() => setScreen("history")}
          />
        )}
        {screen === "history" && <History onBack={() => setScreen("setup")} onDownload={download} />}
      </main>

      <footer className="footer">
        Runs entirely in your browser. Speech recognition: Whisper (OpenAI, open source) via
        Transformers.js. AI interviewer: Qwen 2.5 or Llama 3.2 via WebLLM. Built by Arnav Chachra.
      </footer>
    </div>
  );
}

function ModelPill({ status, name }: { status: ModelStatus; name: string }) {
  if (status.state === "idle") return null;
  const text =
    status.state === "ready"
      ? `${name} ready`
      : status.state === "error"
        ? `${name} failed to load`
        : status.fraction === null
          ? `Loading ${name.toLowerCase()}`
          : `Loading ${name.toLowerCase()} ${Math.round(status.fraction * 100)}%`;
  return (
    <span className={`pill ${status.state}`} role="status">
      {text}
    </span>
  );
}
