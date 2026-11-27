import { useState } from "react";

import { parseCustomQuestions, TRACKS, type TrackId } from "../lib/questions";
import { Mirror } from "./Mirror";

export interface SetupChoice {
  track: TrackId;
  count: number;
  custom: string;
  speak: boolean;
  camera: boolean;
}

interface Props {
  initial: SetupChoice;
  onStart: (choice: SetupChoice) => void;
}

const COUNTS = [3, 5, 7];

export function Setup({ initial, onStart }: Props) {
  const [choice, setChoice] = useState(initial);
  const customCount = parseCustomQuestions(choice.custom).length;
  const canStart = choice.track !== "custom" || customCount > 0;
  const update = (patch: Partial<SetupChoice>) => setChoice((c) => ({ ...c, ...patch }));

  return (
    <section className="setup">
      <div className="setup-intro">
        <h1 className="display">
          Practise the interview out loud, then read back what you actually said.
        </h1>
        <p className="lede">
          Interview Mirror asks you real interview questions and listens to your answers. You get a
          transcript with every “um” and “like” marked, your speaking pace, your pauses and specific
          things to fix. It all runs in this browser: your voice and video are never uploaded.
        </p>
        <div className="setup-mirror">
          <Mirror stream={null} placeholder={<span>Your camera appears here once you start.</span>} />
        </div>
      </div>

      <form
        className="setup-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (canStart) onStart(choice);
        }}
      >
        <fieldset>
          <legend>What do you want to practise?</legend>
          <div className="tracks">
            {TRACKS.map((track) => (
              <label key={track.id} className={`track${choice.track === track.id ? " is-selected" : ""}`}>
                <input
                  type="radio"
                  name="track"
                  value={track.id}
                  checked={choice.track === track.id}
                  onChange={() => update({ track: track.id })}
                />
                <span className="track-name">{track.name}</span>
                <span className="track-description">{track.description}</span>
              </label>
            ))}
          </div>
        </fieldset>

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

        <button type="submit" className="button primary wide" disabled={!canStart}>
          Start interview
        </button>
        <p className="fine-print">
          The first time, your browser downloads a speech-recognition model (about 80 MB). It's
          cached after that.
        </p>
      </form>
    </section>
  );
}
