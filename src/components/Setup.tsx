import { useEffect, useState } from "react";

import { POSTING_MAX_CHARS, POSTING_MIN_CHARS, RESUME_MAX_CHARS } from "../lib/coach";
import { checkGpu, COACH_MODELS, type CoachSize, type GpuSupport } from "../lib/coachEngine";
import { parseCustomQuestions, TRACKS, type TrackId } from "../lib/questions";
import { Mirror } from "./Mirror";

export interface SetupChoice {
  track: TrackId;
  count: number;
  custom: string;
  /** Job mode: the posting, and optionally the candidate's resume. */
  posting: string;
  resume: string;
  speak: boolean;
  camera: boolean;
  coach: boolean;
  coachSize: CoachSize;
  followUps: boolean;
}

interface Props {
  initial: SetupChoice;
  onStart: (choice: SetupChoice) => void;
}

const COUNTS = [3, 5, 7];

export function Setup({ initial, onStart }: Props) {
  const [choice, setChoice] = useState(initial);
  const customCount = parseCustomQuestions(choice.custom).length;
  const update = (patch: Partial<SetupChoice>) => setChoice((c) => ({ ...c, ...patch }));
  const [gpu, setGpu] = useState<GpuSupport | null>(null);
  const job = choice.track === "job";
  const postingLength = choice.posting.trim().length;

  useEffect(() => {
    let live = true;
    const check: Promise<GpuSupport> =
      import.meta.env.VITE_COACH === "mock" ? Promise.resolve({ ok: true, f16: true }) : checkGpu();
    void check.then((result) => {
      if (!live) return;
      setGpu(result);
      if (!result.ok) setChoice((c) => ({ ...c, coach: false }));
    });
    return () => {
      live = false;
    };
  }, []);

  // Job mode needs the AI interviewer to write the questions.
  const coachOn = (choice.coach || job) && gpu?.ok === true;
  const canStart =
    choice.track === "custom" ? customCount > 0 : job ? coachOn && postingLength >= POSTING_MIN_CHARS : true;

  return (
    <section className="setup">
      <div className="setup-intro">
        <h1 className="display">
          Practise the interview out loud, then read back what you actually said.
        </h1>
        <p className="lede">
          Interview Mirror asks you real interview questions and listens to your answers. An AI
          interviewer checks how your answer is structured and asks you a follow-up, like the real
          thing. You also get a transcript with every “um” and “like” marked, your pace and your
          pauses. It all runs in this browser: your voice and video are never uploaded.
        </p>
        <div className="setup-mirror">
          <Mirror stream={null} placeholder={<span>Your camera appears here once you start.</span>} />
        </div>
      </div>

      <form
        className="setup-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (canStart) onStart({ ...choice, coach: coachOn });
        }}
      >
        <fieldset>
          <legend>What do you want to practise?</legend>
          <div className="tracks">
            {TRACKS.map((track) => {
              const unavailable = track.id === "job" && gpu !== null && !gpu.ok;
              return (
                <label
                  key={track.id}
                  className={`track${choice.track === track.id ? " is-selected" : ""}${track.id === "job" ? " track-job" : ""}`}
                >
                  <input
                    type="radio"
                    name="track"
                    value={track.id}
                    checked={choice.track === track.id}
                    disabled={unavailable}
                    onChange={() => update({ track: track.id })}
                  />
                  <span className="track-name">{track.name}</span>
                  <span className="track-description">
                    {unavailable ? "Needs the AI interviewer, which this device can't run." : track.description}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {job && (
          <>
            <label className="field">
              <span className="field-label">The job posting</span>
              <textarea
                rows={8}
                maxLength={POSTING_MAX_CHARS * 2}
                value={choice.posting}
                onChange={(e) => update({ posting: e.target.value })}
                placeholder="Paste the whole posting: title, company, responsibilities and requirements."
              />
              <span className="field-help">
                {postingLength < POSTING_MIN_CHARS
                  ? "Paste the full posting so the interviewer knows what the role needs."
                  : postingLength > POSTING_MAX_CHARS
                    ? `Long posting: the first ${POSTING_MAX_CHARS.toLocaleString()} characters are used.`
                    : "The AI interviewer will pick the key requirements and write questions for them."}
              </span>
            </label>
            <label className="field">
              <span className="field-label">Your resume (optional)</span>
              <textarea
                rows={5}
                maxLength={RESUME_MAX_CHARS * 2}
                value={choice.resume}
                onChange={(e) => update({ resume: e.target.value })}
                placeholder="Paste your resume as text and the questions will ask about your real projects and jobs."
              />
              <span className="field-help">Stays in this browser, like everything else.</span>
            </label>
          </>
        )}

        {choice.track === "custom" ? (
          <label className="field">
            <span className="field-label">Your questions, one per line</span>
            <textarea
              rows={6}
              value={choice.custom}
              onChange={(e) => update({ custom: e.target.value })}
              placeholder={"Why do you want to work here?\nTell me about a project that used SQL."}
            />
            <span className="field-help">
              {customCount
                ? `${customCount} question${customCount === 1 ? "" : "s"}, asked in this order.`
                : "Add at least one question."}
            </span>
          </label>
        ) : (
          <fieldset>
            <legend>How many questions?</legend>
            <div className="segmented">
              {COUNTS.map((n) => (
                <label key={n} className={choice.count === n ? "is-selected" : ""}>
                  <input
                    type="radio"
                    name="count"
                    value={n}
                    checked={choice.count === n}
                    onChange={() => update({ count: n })}
                  />
                  {n}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <fieldset className="toggles">
          <legend className="visually-hidden">Options</legend>
          <label className="toggle">
            <input
              type="checkbox"
              checked={choice.speak}
              onChange={(e) => update({ speak: e.target.checked })}
            />
            Read each question aloud
          </label>
          <label className="toggle">
            <input
              type="checkbox"
              checked={choice.camera}
              onChange={(e) => update({ camera: e.target.checked })}
            />
            Use my camera so I can watch my answers back
          </label>
        </fieldset>

        <fieldset className="coach-options">
          <legend>AI interviewer</legend>
          <label className="toggle">
            <input
              type="checkbox"
              checked={coachOn}
              disabled={gpu?.ok !== true || job}
              onChange={(e) => update({ coach: e.target.checked })}
            />
            Review what I said and ask follow-up questions
          </label>
          {gpu === null && <p className="field-help">Checking whether this device can run it…</p>}
          {gpu && !gpu.ok && (
            <p className="field-help">
              Not available here: {gpu.reason} You still get the transcript and delivery feedback.
            </p>
          )}
          {coachOn && (
            <>
              <div className="segmented sizes">
                {(Object.keys(COACH_MODELS) as CoachSize[]).map((size) => (
                  <label key={size} className={choice.coachSize === size ? "is-selected" : ""}>
                    <input
                      type="radio"
                      name="coach-size"
                      value={size}
                      checked={choice.coachSize === size}
                      onChange={() => update({ coachSize: size })}
                    />
                    {COACH_MODELS[size].label}
                    <small>{COACH_MODELS[size].size}</small>
                  </label>
                ))}
              </div>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={choice.followUps}
                  onChange={(e) => update({ followUps: e.target.checked })}
                />
                Ask me a follow-up after each answer
              </label>
            </>
          )}
        </fieldset>

        <button type="submit" className="button primary wide" disabled={!canStart}>
          Start interview
        </button>
        <p className="fine-print">
          The first time, your browser downloads a speech-recognition model (about 80 MB)
          {coachOn ? ` and the AI interviewer (${COACH_MODELS[choice.coachSize].size})` : ""}. Both
          are cached after that and run on this device.
        </p>
      </form>
    </section>
  );
}
