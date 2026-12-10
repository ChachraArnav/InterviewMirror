import { useEffect, useMemo, useRef, useState } from "react";
import { bulbPositions } from "./Mirror";

/**
 * The front page's demo: an example practice round that plays itself inside
 * the mirror. A question, the answer transcribed with fillers marked, the
 * interviewer's follow-up, then the delivery numbers. It loops, can be
 * paused, and is labelled as an example.
 */

const LOOP = 17;
const QUESTION = "Tell me about a team project.";
const WORDS: [string, boolean][] = [
  ["So,", false], ["um,", true], ["in", false], ["second", false], ["year", false], ["I", false], ["led", false], ["a", false], ["team", false], ["building", false], ["a", false], ["web", false], ["app.", false],
  ["I", false], ["like,", true], ["set", false], ["up", false], ["the", false], ["database", false], ["and", false], ["most", false], ["of", false], ["the", false], ["API.", false],
  ["We", false], ["hit", false], ["a", false], ["deadline", false], ["problem,", false], ["you know,", true], ["so", false], ["I", false], ["split", false], ["the", false], ["work", false], ["into", false], ["smaller", false], ["tasks.", false],
];
const FOLLOW_UP = "What would you do differently if the deadline moved up again?";
const METRICS: [string, number, string, string][] = [
  ["Pace", 142, "", "words a minute"],
  ["Fillers", 3, "", "in 31 seconds"],
  ["Eye contact", 71, "%", "of the answer"],
  ["Longest pause", 1.8, " s", "before “so”"],
];
const RUBRIC: [string, number][] = [
  ["Situation", 0.9],
  ["Task", 0.7],
  ["Action", 0.85],
  ["Result", 0.35],
];

const clamp = (t: number) => Math.max(0, Math.min(1, t));
const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
/** 0 before `a`, 1 after `b`, eased between. */
const span = (t: number, a: number, b: number) => easeOut((t - a) / (b - a));

export function Rehearsal() {
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const bulbs = useRef<HTMLDivElement>(null);
  const spots = useMemo(bulbPositions, []);
  const clock = useRef(0);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      clock.current = (clock.current + (now - last) / 1000) % LOOP;
      last = now;
      const c = clock.current;
      setT(c);
      // While "answering", the bulbs follow a made-up speech envelope, like the real mirror follows your mic.
      const speaking = c > 1.6 && c < 8.2;
      const level = speaking ? 0.35 + 0.35 * Math.abs(Math.sin(c * 7.3) * Math.sin(c * 2.1 + 1)) + 0.15 * Math.sin(c * 17) : 0.12;
      bulbs.current?.style.setProperty("--level", Math.max(0, level).toFixed(2));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  // Phases of the loop, in seconds.
  const countdown = t < 1.6 ? Math.max(1, 3 - Math.floor(t / 0.55)) : null;
  const answering = t >= 1.6 && t < 8.2;
  const wordsShown = clamp((t - 1.8) / 5.6) * WORDS.length;
  const followIn = span(t, 8.4, 9.2);
  const followChars = Math.round(clamp((t - 8.8) / 1.6) * FOLLOW_UP.length);
  const reviewIn = span(t, 11, 11.8);
  const fadeOut = 1 - span(t, LOOP - 0.8, LOOP);
  const fillersSoFar = WORDS.filter(([, f], i) => f && wordsShown > i).length;
  const seconds = Math.round(clamp((t - 1.6) / 6.6) * 31);

  return (
    <figure className="rehearsal" aria-label="An example practice round">
      <div className={`mirror stage-mirror${answering ? " is-recording" : ""}`}>
        <div className="mirror-glass stage-glass" style={{ opacity: fadeOut }}>
          <span className="stage-chip">Example round</span>
          {answering && <span className="rec-dot">Recording · 0:{String(seconds).padStart(2, "0")}</span>}

          {countdown !== null && (
            <div className="stage-count" key={countdown}>
              {countdown}
            </div>
          )}

          {t >= 1.2 && (
            <div className="stage-answer" style={{ opacity: 1 - reviewIn, transform: `translateY(${-reviewIn * 20}px)` }}>
              <p className="stage-q">{QUESTION}</p>
              <p className="stage-words">
                {WORDS.map(([w, filler], i) => {
                  const a = clamp(wordsShown - i);
                  return a > 0 ? (
                    <span key={i} className={filler ? "stage-filler" : undefined} style={{ opacity: a }}>
                      {w}{" "}
                    </span>
                  ) : null;
                })}
              </p>
              <p className="stage-tally" style={{ opacity: clamp((t - 2.5) * 2) }}>
                {fillersSoFar} filler word{fillersSoFar === 1 ? "" : "s"} marked
              </p>
              {followIn > 0 && (
                <div className="stage-follow" style={{ opacity: followIn, transform: `translateY(${(1 - followIn) * 16}px)` }}>
                  <span>Interviewer follow-up</span>
                  <strong>{FOLLOW_UP.slice(0, followChars)}</strong>
                </div>
              )}
            </div>
          )}

          {reviewIn > 0 && (
            <div className="stage-review" style={{ opacity: reviewIn }}>
              <div className="stage-metrics">
                {METRICS.map(([label, value, unit, sub], i) => {
                  const k = span(t, 11.4 + i * 0.25, 12.8 + i * 0.25);
                  const shown = value * k;
                  return (
                    <div key={label} style={{ opacity: clamp(k * 2), transform: `translateY(${(1 - k) * 14}px)` }}>
                      <small>{label}</small>
                      <b>
                        {Number.isInteger(value) ? Math.round(shown) : shown.toFixed(1)}
                        {unit}
                      </b>
                      <em>{sub}</em>
                    </div>
                  );
                })}
              </div>
              <ul className="stage-rubric">
                {RUBRIC.map(([label, v], i) => {
                  const k = span(t, 12.6 + i * 0.2, 13.8 + i * 0.2);
                  return (
                    <li key={label}>
                      <span>{label}</span>
                      <i>
                        <i className={v < 0.5 ? "low" : undefined} style={{ width: `${v * k * 100}%` }} />
                      </i>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
        <div className="bulbs" ref={bulbs} aria-hidden="true">
          {spots.map((spot, i) => (
            <span key={i} className="bulb" style={{ ...spot, "--i": i / spots.length } as React.CSSProperties} />
          ))}
        </div>
      </div>
      <figcaption className="stage-caption">
        <button type="button" className="stage-toggle" onClick={() => setPlaying(!playing)} aria-pressed={!playing}>
          {playing ? "Pause" : "Play"}
        </button>
        <span>An example round with made-up answers. Your own practice stays in this browser.</span>
      </figcaption>
    </figure>
  );
}
