import {
  coachingNotes,
  formatSeconds,
  rateFillers,
  rateLength,
  ratePace,
  type Rating,
} from "../lib/analysis";
import type { Track } from "../lib/questions";
import type { Answer, SessionSummary } from "../lib/session";
import type { ModelStatus } from "../lib/transcriber";
import { Transcript } from "./Transcript";

interface Props {
  track: Track;
  answers: Answer[];
  summary: SessionSummary | null;
  model: ModelStatus;
  saved: boolean;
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

export function Report({ track, answers, summary, model, saved, onAgain, onDownload, onHistory }: Props) {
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
          <h1 className="display small">Your {track.name.toLowerCase()} practice</h1>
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

      <ol className="answers">
        {answers.map((answer, i) => (
          <li key={i} className="answer">
            <div className="answer-media">
              {answer.mediaUrl &&
                (answer.hasVideo ? (
                  <video src={answer.mediaUrl} controls playsInline aria-label="Your recorded answer" />
                ) : (
                  <audio src={answer.mediaUrl} controls aria-label="Your recorded answer" />
                ))}
            </div>
            <div className="answer-body">
              <h2 className="answer-question">{answer.question.text}</h2>
              {answer.status === "processing" && <p className="pending">{modelMessage(model)}</p>}
              {answer.status === "error" && (
                <p className="callout error">This answer couldn't be analysed: {answer.error}</p>
              )}
              {answer.status === "done" && answer.metrics && (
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
                    {answer.metrics.words > 0 &&
                      coachingNotes(answer.metrics, track.target, track.id === "behavioural").length ===
                        0 && <li className="good">Clean delivery: length, pace and fillers all on target.</li>}
                  </ul>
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
          minute) and length are common coaching guidelines, not hard rules.
        </p>
      </aside>
    </section>
  );
}
