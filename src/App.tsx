import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { History } from "./components/History";
import { Interview, type RecordedAnswer } from "./components/Interview";
import { Report } from "./components/Report";
import { Setup, type SetupChoice } from "./components/Setup";
import { analyseTiming, measureAnswer } from "./lib/analysis";
import { decodeRecording, SAMPLE_RATE } from "./lib/audio";
import { parseCustomQuestions, pickQuestions, questionsFor, trackById, type Question } from "./lib/questions";
import { sessionMarkdown } from "./lib/report";
import { saveSession, summarise, toSaved, type Answer, type SavedSession } from "./lib/session";
import { getTranscriber, type ModelStatus } from "./lib/transcriber";

type Screen = "setup" | "interview" | "report" | "history";

const DEFAULT_CHOICE: SetupChoice = { track: "behavioural", count: 3, custom: "", speak: true, camera: true };

function useModelStatus(): ModelStatus {
  const transcriber = getTranscriber();
  return useSyncExternalStore(
    (listener) => transcriber.subscribe(listener),
    () => transcriber.status(),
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
  const model = useModelStatus();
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
    setScreen("interview");
  };

  const onAnswer = useCallback((recorded: RecordedAnswer) => {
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
      },
    ]);
    // Each recording has its own object URL, so it doubles as the answer's id.
    const update = (patch: Partial<Answer>) =>
      setAnswers((list) => list.map((a) => (a.mediaUrl === mediaUrl ? { ...a, ...patch } : a)));

    void (async () => {
      try {
        const samples = await decodeRecording(recorded.audio);
        const timing = analyseTiming(samples, SAMPLE_RATE);
        const transcript = timing.heard ? await getTranscriber().transcribe(samples) : "";
        update({
          status: "done",
          transcript,
          timing,
          metrics: measureAnswer(transcript, timing, recorded.durationSeconds),
        });
      } catch (error) {
        update({ status: "error", error: error instanceof Error ? error.message : String(error) });
      }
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
          <ModelPill status={model} />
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
            saved={saved}
            onAgain={() => setScreen("setup")}
            onDownload={() => download(toSaved(sessionId, choice.track, answers))}
            onHistory={() => setScreen("history")}
          />
        )}
        {screen === "history" && <History onBack={() => setScreen("setup")} onDownload={download} />}
      </main>

      <footer className="footer">
        Runs entirely in your browser. Speech recognition by Whisper (OpenAI, open source) via
        Transformers.js. Built by Arnav Chachra.
      </footer>
    </div>
  );
}

function ModelPill({ status }: { status: ModelStatus }) {
  if (status.state === "idle") return null;
  const text =
    status.state === "ready"
      ? "Speech model ready"
      : status.state === "error"
        ? "Speech model failed to load"
        : status.fraction === null
          ? "Loading speech model"
          : `Loading speech model ${Math.round(status.fraction * 100)}%`;
  return (
    <span className={`pill ${status.state}`} role="status">
      {text}
    </span>
  );
}
