import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { History } from "./components/History";
import { Interview, type AnswerJob, type RecordedAnswer } from "./components/Interview";
import { Report } from "./components/Report";
import { Opening } from "./components/Opening";
import { useSmoothScroll } from "./lib/smoothScroll";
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

type Screen = "setup" | "preparing" | "interview" | "report" | "history";

const DEFAULT_CHOICE: SetupChoice = {
  track: "behavioural",
  count: 3,
  custom: "",
  posting: "",
  resume: "",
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
  // The 3D opening plays on the first visit only; coming back to set up again goes straight to the form.
  const [intro, setIntro] = useState(true);
  useSmoothScroll(screen === "setup" && intro);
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
  // Job mode: the role and the requirements the questions test.
  const [job, setJob] = useState<{ role: string; requirements: string[] } | null>(null);
  const jobRole = useRef<string | undefined>(undefined);
  const [setupError, setSetupError] = useState<string | null>(null);
  // Advice already given this session, so the interviewer finds new points.
  const advice = useRef<string[]>([]);
  // Bumped when an interview starts or is abandoned, so a late plan is ignored.
  const attempt = useRef(0);

  const releaseRecordings = () => {
    urls.current.forEach((url) => URL.revokeObjectURL(url));
    urls.current = [];
  };
  useEffect(() => releaseRecordings, []);

  const start = (next: SetupChoice) => {
    setIntro(false);
    releaseRecordings();
    setChoice(next);
    setAnswers([]);
    setSaved(false);
    setSetupError(null);
    setSessionId(crypto.randomUUID());
    advice.current = [];
    getTranscriber().load();
    coachOn.current = next.coach;
    if (next.coach) getCoach().load(next.coachSize);

    if (next.track !== "job") {
      setJob(null);
      jobRole.current = undefined;
      const pool = next.track === "custom" ? parseCustomQuestions(next.custom) : questionsFor(next.track);
      setQuestions(next.track === "custom" ? pool : pickQuestions(pool, next.count));
      setScreen("interview");
      return;
    }

    // Job mode: the AI interviewer reads the posting and writes the questions first.
    setScreen("preparing");
    const id = ++attempt.current;
    getCoach()
      .planJob({ posting: next.posting, resume: next.resume, count: next.count })
      .then((plan) => {
        if (id !== attempt.current) return;
        jobRole.current = plan.role;
        setJob({ role: plan.role, requirements: plan.questions.map((q) => q.requirement) });
        setQuestions(
          plan.questions.map((q, i) => ({
            id: `job-${i}`,
            text: q.text,
            track: "job" as const,
            kind: q.kind,
            requirement: q.requirement,
          })),
        );
        setScreen("interview");
      })
      .catch((error: unknown) => {
        if (id !== attempt.current) return;
        setSetupError(
          `The AI interviewer couldn't prepare this interview: ${error instanceof Error ? error.message : String(error)}`,
        );
        setScreen("setup");
      });
  };

  const onAnswer = useCallback((recorded: RecordedAnswer): AnswerJob => {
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

    // The follow-up arrives before the full review, so the interview can move on sooner.
    let sendFollowUp: (question: string | null) => void = () => {};
    const followUp = new Promise<string | null>((resolve) => {
      sendFollowUp = resolve;
    });

    const answer = (async () => {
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
            kind: recorded.question.kind,
            requirement: recorded.question.requirement,
            role: jobRole.current,
            question: recorded.question.text,
            transcript,
            previous: advice.current.slice(-6),
          }, sendFollowUp);
          advice.current.push(...feedback.improvements);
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
    void answer.then((a) => sendFollowUp(a.feedback?.followUp ?? null));
    return { answer, followUp };
  }, []);

  // Save once every answer has been analysed.
  const finished = screen === "report" && answers.length > 0 && answers.every((a) => a.status !== "processing");
  useEffect(() => {
    if (finished && answers.some((a) => a.status === "done")) {
      setSaved(saveSession(toSaved(sessionId, choice.track, answers, new Date(), job?.role)));
    }
  }, [finished, answers, sessionId, choice.track, job]);

  const summary = useMemo(() => {
    const done = answers.filter((a) => a.status === "done" && a.metrics).map((a) => a.metrics!);
    return done.length ? summarise(done) : null;
  }, [answers]);

  return (
    <div className={`app${screen === "setup" && intro ? " with-opening" : ""}`}>
      <header className="topbar">
        <button type="button" className="brand" onClick={() => setScreen("setup")} disabled={screen === "interview"}>
          <span className="brand-mark" aria-hidden="true" />
          Interview Mirror
        </button>
        <nav>
          {screen !== "preparing" && <ModelPill status={model} name="Speech model" />}
          {choice.coach && <ModelPill status={coach} name="AI interviewer" />}
          {screen !== "interview" && (
            <button type="button" className="link" onClick={() => setScreen("history")}>
              Progress
            </button>
          )}
        </nav>
      </header>

      {screen === "setup" && intro && (
        <Opening
          captions={[
            <>
              <h1>
                Rehearse it <em>before</em> the real one.
              </h1>
              <p>Answer real interview questions out loud. An AI interviewer listens, asks a follow-up, and shows you what you actually said.</p>
              <div className="opening-row">
                <a className="button primary" href="#setup">
                  Start practising
                </a>
                <span className="opening-hint">Scroll to see how it works</span>
              </div>
            </>,
            <>
              <h2>It listens.</h2>
              <p>Your answer becomes text right in the browser, with every “um”, “like” and “you know” marked.</p>
            </>,
            <>
              <h2>It pushes back.</h2>
              <p>A local AI model scores the answer against a rubric and asks the follow-up a real interviewer would.</p>
            </>,
            <>
              <h2>It watches the room.</h2>
              <p>Pace, pauses and eye contact, measured on your device. Recordings never leave it.</p>
            </>,
            <>
              <h2>
                Lights up. <em>You’re on.</em>
              </h2>
              <div className="opening-row">
                <a className="button primary" href="#setup">
                  Start practising
                </a>
              </div>
            </>,
          ]}
        />
      )}

      <main>
        {screen === "setup" && (
          <>
            {setupError && (
              <p className="callout error" role="alert">
                {setupError}
              </p>
            )}
            <Setup initial={choice} onStart={start} />
          </>
        )}
        {screen === "preparing" && (
          <section className="preparing" role="status">
            <span className="thinking-dots" aria-hidden="true" />
            <h1 className="display small">
              {coach.state === "ready" ? "Reading the job posting…" : "Getting the AI interviewer ready…"}
            </h1>
            <p className="lede">
              {coach.state === "loading"
                ? `Downloading the AI model${coach.fraction ? ` (${Math.round(coach.fraction * 100)}%)` : ""}. This only happens the first time; after that it loads from your browser.`
                : "Picking out what the role needs and writing questions for it."}
            </p>
            <button
              type="button"
              className="button quiet"
              onClick={() => {
                attempt.current++;
                setScreen("setup");
              }}
            >
              Back
            </button>
          </section>
        )}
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
            job={job}
            onAgain={() => setScreen("setup")}
            onDownload={() => download(toSaved(sessionId, choice.track, answers, new Date(), job?.role))}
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
