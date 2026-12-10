import {
  coachingNotes,
  formatSeconds,
  rateFillers,
  rateLength,
  ratePace,
  type Rating,
} from "../lib/analysis";
import { useRef } from "react";

import type { CoachFeedback } from "../lib/coach";
import { jobFit } from "../lib/jobFit";
import { gazeNote, rateEyeContact, type GazeSummary } from "../lib/gaze";
import type { Track } from "../lib/questions";
import type { Answer, SessionSummary } from "../lib/session";
import type { ModelStatus } from "../lib/transcriber";
import { Transcript } from "./Transcript";

interface Props {
  track: Track;
  answers: Answer[];
  summary: SessionSummary | null;
  model: ModelStatus;
  /** The AI interviewer's status, or null when it is switched off. */
  coach: ModelStatus | null;
  saved: boolean;
  /** Job mode: the role and the requirements the questions tested. */
  job?: { role: string; requirements: string[] } | null;
  onAgain: () => void;
  onDownload: () => void;
  onHistory: () => void;
}

const RATING_LABEL: Record<Rating, string> = {
  good: "On target",
  watch: "Close",
  "work-on": "Work on this",
};

function Metric({ label, value, rating }: { label: string; value: string; rating?: Rating | null }) {
  return (
    <div className={`metric${rating ? ` rated-${rating}` : ""}`}>
      <span className="metric-label">{label}</span>
      <span className="metric-value">{value}</span>
      {rating && <span className="metric-rating">{RATING_LABEL[rating]}</span>}
    </div>
  );
}

function modelMessage(model: ModelStatus) {
  if (model.state === "loading")
    return model.fraction === null
      ? "Downloading the speech model…"
      : `Downloading the speech model… ${Math.round(model.fraction * 100)}%`;
  if (model.state === "error") return `The speech model couldn't load: ${model.message}`;
  return "Transcribing on your device…";
}

function InterviewerNotes({ feedback }: { feedback: CoachFeedback }) {
  return (
    <div className="interviewer">
      <h3>Interviewer’s notes</h3>
      <ul className="rubric">
        {feedback.checks.map((check) => (
          <li key={check.key} className={check.present ? "covered" : "missing"}>
            <span className="rubric-label">{check.label}</span>
            <span className="rubric-status">{check.present ? "Covered" : "Missing"}</span>
            {check.quote && <q>{check.quote}</q>}
          </li>
        ))}
      </ul>
      {feedback.strength && (
        <p className="interviewer-strength">
          <strong>Worked well:</strong> {feedback.strength}
        </p>
      )}
      {feedback.improvements.length > 0 && (
        <>
          <h4 className="notes-title">What to change</h4>
          <ul className="notes">
            {feedback.improvements.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </>
      )}
      {(feedback.rewrites ?? []).length > 0 && (
        <>
          <h4 className="notes-title">Say it this way instead</h4>
          <ul className="rewrites">
            {feedback.rewrites.map((r) => (
              <li key={r.said}>
                <span className="rewrite-said">
                  You said <q>{r.said}</q>
                </span>
                <span className="rewrite-better">
                  Try <q>{r.better}</q>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {feedback.modelAnswer && (
        <details className="model-answer">
          <summary>See a stronger version of your answer</summary>
          <p>{feedback.modelAnswer}</p>
          <p className="fine-print">
            Built from what you said. Fill in the [brackets] with your real details; the AI
            doesn&apos;t know them and shouldn&apos;t guess.
          </p>
        </details>
      )}
    </div>
  );
}

function JobFit({ role, requirements, answers }: { role: string; requirements: string[]; answers: Answer[] }) {
  const items = jobFit(requirements, answers);
  const shown = items.filter((i) => i.status === "shown").length;
  return (
    <section className="job-fit" aria-label="Fit for this role">
      <h2>Fit for {role}</h2>
      <p className="lede">
        You showed {shown} of the {items.length} requirements the interview tested. A requirement
        only counts when your own words back it up.
      </p>
      <ul>
        {items.map((item) => (
          <li key={item.requirement} className={`fit-${item.status}`}>
            <span className="fit-requirement">{item.requirement}</span>
            <span className="fit-status">
              {item.status === "shown" ? "Shown" : item.status === "not-shown" ? "Not shown yet" : "Not checked"}
            </span>
            {item.quote && <q>{item.quote}</q>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The replay, with look-aways marked on a strip underneath; click one to jump there. */
function AnswerMedia({ answer }: { answer: Answer }) {
  const video = useRef<HTMLVideoElement>(null);
  if (!answer.mediaUrl) return null;
  if (!answer.hasVideo) return <audio src={answer.mediaUrl} controls aria-label="Your recorded answer" />;
  return (
    <>
      <video ref={video} src={answer.mediaUrl} controls playsInline aria-label="Your recorded answer" />
      {answer.gaze && <GazeStrip gaze={answer.gaze} duration={answer.durationSeconds} video={video} />}
    </>
  );
}

function GazeStrip({
  gaze,
  duration,
  video,
}: {
  gaze: GazeSummary;
  duration: number;
  video: React.RefObject<HTMLVideoElement | null>;
}) {
  if (duration <= 0) return null;
  return (
    <div className="gaze-strip">
      <div className="gaze-track" aria-hidden={gaze.lookAways.length === 0}>
        {gaze.lookAways.map((away, i) => (
          <button
            key={i}
            type="button"
            className="gaze-away"
            style={{
              left: `${(away.start / duration) * 100}%`,
              width: `${Math.max(1.5, ((away.end - away.start) / duration) * 100)}%`,
            }}
            title={`Looked away ${away.start.toFixed(1)}–${away.end.toFixed(1)} s`}
            aria-label={`Looked away from ${away.start.toFixed(0)} to ${away.end.toFixed(0)} seconds. Play from here.`}
            onClick={() => {
              if (!video.current) return;
              video.current.currentTime = Math.max(0, away.start - 0.5);
              void video.current.play();
            }}
          />
        ))}
      </div>
      <p className="gaze-caption">
        {gaze.lookAways.length
          ? "Marked: moments you looked away from the camera. Click one to watch it."
          : gaze.eyeContact !== null
            ? "No long look-aways."
            : "Your face wasn't detected clearly enough to measure eye contact."}
      </p>
    </div>
  );
}

function coachMessage(coach: ModelStatus | null) {
  if (!coach) return null;
  if (coach.state === "loading")
    return `The AI interviewer is still downloading (${Math.round((coach.fraction ?? 0) * 100)}%). Its review will appear here.`;
  if (coach.state === "error") return `The AI interviewer couldn't start: ${coach.message}`;
  return "The AI interviewer is reviewing this answer…";
}

export function Report({ track, answers, summary, model, coach, saved, job, onAgain, onDownload, onHistory }: Props) {
  const processing = answers.some((a) => a.status === "processing");

  if (answers.length === 0) {
    return (
      <section className="report">
        <h1 className="display small">No answers recorded</h1>
        <p className="lede">You skipped every question. Start again and answer at least one.</p>
        <button type="button" className="button primary" onClick={onAgain}>
          Practise again
        </button>
      </section>
    );
  }

  return (
    <section className="report">
      <header className="report-header">
        <div>
          <h1 className="display small">
            {job
              ? `Your interview for ${job.role}`
              : track.id === "custom"
                ? "Your practice with your own questions"
                : `Your ${track.name.toLowerCase()} practice`}
          </h1>
          <p className="lede">
            {processing
              ? modelMessage(model)
              : saved
                ? "Saved to this browser so you can track progress. Recordings are not saved."
                : "Done. This browser couldn't save the session, so download it if you want a copy."}
          </p>
        </div>
        <div className="report-actions">
          <button type="button" className="button primary" onClick={onAgain}>
            Practise again
          </button>
          <button type="button" className="button quiet" onClick={onDownload} disabled={processing}>
            Download report
          </button>
          <button type="button" className="button quiet" onClick={onHistory}>
            Progress
          </button>
        </div>
      </header>

      {summary && !processing && (
        <div className="summary" aria-label="Session summary">
          <Metric label="Answers" value={String(summary.answers)} />
          <Metric label="Speaking time" value={formatSeconds(summary.speakingSeconds)} />
          <Metric
            label="Pace"
            value={summary.wordsPerMinute ? `${summary.wordsPerMinute} wpm` : "n/a"}
            rating={ratePace(summary.wordsPerMinute)}
          />
          <Metric
            label="Filler words"
            value={
              summary.fillersPerMinute === null
                ? String(summary.fillers)
                : `${summary.fillers} · ${summary.fillersPerMinute}/min`
            }
            rating={rateFillers(summary.fillersPerMinute)}
          />
        </div>
      )}

      {job && !processing && <JobFit role={job.role} requirements={job.requirements} answers={answers} />}

      <ol className="answers">
        {answers.map((answer, i) => (
          <li key={i} className="answer">
            <div className="answer-media">
              <AnswerMedia answer={answer} />
            </div>
            <div className="answer-body">
              {answer.question.followUpOf && <p className="follow-up-tag">AI follow-up question</p>}
              <h2 className="answer-question">{answer.question.text}</h2>
              {answer.question.requirement && (
                <p className="requirement-tag">Tests: {answer.question.requirement}</p>
              )}
              {answer.status === "processing" && !answer.metrics && (
                <p className="pending">{modelMessage(model)}</p>
              )}
              {answer.status === "error" && (
                <p className="callout error">This answer couldn't be analysed: {answer.error}</p>
              )}
              {answer.status !== "error" && answer.metrics && (
                <>
                  <div className="metrics">
                    <Metric
                      label="Length"
                      value={formatSeconds(answer.metrics.speakingSeconds)}
                      rating={answer.metrics.words ? rateLength(answer.metrics.speakingSeconds, track.target) : null}
                    />
                    <Metric
                      label="Pace"
                      value={answer.metrics.wordsPerMinute ? `${answer.metrics.wordsPerMinute} wpm` : "n/a"}
                      rating={ratePace(answer.metrics.wordsPerMinute)}
                    />
                    <Metric
                      label="Fillers"
                      value={String(answer.metrics.fillers)}
                      rating={rateFillers(answer.metrics.fillersPerMinute)}
                    />
                    {answer.gaze && (
                      <Metric
                        label="Eye contact"
                        value={
                          answer.gaze.eyeContact === null ? "n/a" : `${Math.round(answer.gaze.eyeContact * 100)}%`
                        }
                        rating={rateEyeContact(answer.gaze.eyeContact)}
                      />
                    )}
                    <Metric
                      label="Longest pause"
                      value={answer.metrics.longestPause ? `${answer.metrics.longestPause.toFixed(1)} s` : "none"}
                    />
                  </div>
                  <Transcript text={answer.transcript ?? ""} marks={answer.metrics.marks} />
                  <ul className="notes">
                    {coachingNotes(answer.metrics, track.target, track.id === "behavioural").map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                    {answer.gaze && gazeNote(answer.gaze) && <li>{gazeNote(answer.gaze)}</li>}
                    {answer.metrics.words > 0 &&
                      coachingNotes(answer.metrics, track.target, track.id === "behavioural").length ===
                        0 && <li className="good">Clean delivery: length, pace and fillers all on target.</li>}
                  </ul>
                  {answer.feedback && <InterviewerNotes feedback={answer.feedback} />}
                  {answer.status === "processing" && <p className="pending">{coachMessage(coach)}</p>}
                  {answer.feedbackNote && <p className="pending">{answer.feedbackNote}</p>}
                </>
              )}
            </div>
          </li>
        ))}
      </ol>

      <aside className="legend">
        <p>
          <mark className="filler">Highlighted</mark> words are fillers;{" "}
          <mark className="hedge">underlined</mark> ones are hedges. Speech recognition tends to
          tidy up “um” and “uh”, so the filler count is a minimum. Targets for pace (120–165 words a
          minute) and length are common coaching guidelines, not hard rules. Eye contact is estimated
          from your head angle and where your irises sit in your eyes; it is not exact eye tracking.
          {coach &&
            " The AI interviewer is a small language model running on this device: treat its notes as a second opinion. Quotes are checked against your transcript before they're shown."}
        </p>
      </aside>
    </section>
  );
}
