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
  const [mic, setMic] = useState<"off" | "asking" | "on" | "denied">("off");
  const bulbs = useRef<HTMLDivElement>(null);
  const tilt = useRef<HTMLDivElement>(null);
  const spots = useMemo(() => bulbPositions(11, 6), []);
  const clock = useRef(0);
  const born = useRef(0);
  const micLevel = useRef<(() => number) | null>(null);

  // The mirror leans toward the pointer and its glare follows, like a real glass under a light.
  useEffect(() => {
    const el = tilt.current;
    if (!el || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let raf = 0;
    let x = 0,
      y = 0,
      tx = 0,
      ty = 0;
    const move = (e: PointerEvent) => {
      tx = (e.clientX / innerWidth) * 2 - 1;
      ty = (e.clientY / innerHeight) * 2 - 1;
    };
    const loop = () => {
      raf = requestAnimationFrame(loop);
      x += (tx - x) * 0.08;
      y += (ty - y) * 0.08;
      el.style.setProperty("--ry", `${(x * 6).toFixed(2)}deg`);
      el.style.setProperty("--rx", `${(4 - y * 4).toFixed(2)}deg`);
      el.style.setProperty("--gx", `${(50 + x * 35).toFixed(1)}%`);
      el.style.setProperty("--gy", `${(30 + y * 25).toFixed(1)}%`);
    };
    addEventListener("pointermove", move);
    raf = requestAnimationFrame(loop);
    return () => {
      removeEventListener("pointermove", move);
      cancelAnimationFrame(raf);
    };
  }, []);

  // "Test your mic": the bulbs follow your real voice. The sound is measured in this tab and never recorded.
  const startMic = async () => {
    setMic("asking");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Float32Array(analyser.fftSize);
      let smoothed = 0;
      micLevel.current = () => {
        analyser.getFloatTimeDomainData(data);
        let sum = 0;
        for (const v of data) sum += v * v;
        const level = Math.min(1, Math.max(0, (Math.log10(Math.sqrt(sum / data.length) + 1e-4) + 2) / 1.3));
        smoothed = level > smoothed ? level : smoothed * 0.9 + level * 0.1;
        return smoothed;
      };
      stopMic.current = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        void ctx.close();
        micLevel.current = null;
      };
      setMic("on");
    } catch {
      setMic("denied");
    }
  };
  const stopMic = useRef<() => void>(() => undefined);
  useEffect(() => () => stopMic.current(), []);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    if (!born.current) born.current = last;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      clock.current = (clock.current + (now - last) / 1000) % LOOP;
      last = now;
      const c = clock.current;
      setT(c);
      // While "answering", the bulbs follow a made-up speech envelope, like the real mirror follows your mic.
      const speaking = c > 1.6 && c < 8.2;
      let level = speaking ? 0.85 + 0.35 * Math.abs(Math.sin(c * 7.3) * Math.sin(c * 2.1 + 1)) + 0.12 * Math.sin(c * 17) : 0.85 + 0.15 * Math.sin(now / 700);
      // When the page opens, the bulbs come on one by one around the frame.
      const age = (now - born.current) / 1000;
      if (age < 2.2) level = age < 1.5 ? (age / 1.5) * 1.7 : 1.7 - ((age - 1.5) / 0.7) * (1.7 - level);
      if (micLevel.current) level = micLevel.current();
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
      <div className="stage-tilt" ref={tilt}>
      <div className={`mirror stage-mirror${answering ? " is-recording" : ""}`}>
        <span className="stage-glare" aria-hidden="true" />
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
      </div>
      <figcaption className="stage-caption">
        <button type="button" className="stage-toggle" onClick={() => setPlaying(!playing)} aria-pressed={!playing}>
          {playing ? "Pause" : "Play"}
        </button>
        <button
          type="button"
          className="stage-toggle"
          disabled={mic === "asking"}
          onClick={() => {
            if (mic === "on") {
              stopMic.current();
              setMic("off");
            } else void startMic();
          }}
          aria-pressed={mic === "on"}
        >
          {mic === "on" ? "Stop mic" : "Test your mic"}
        </button>
        <span>
          {mic === "on"
            ? "The bulbs are following your voice, measured in this tab and never recorded."
            : mic === "denied"
              ? "The microphone was blocked, so the bulbs stay on the example."
              : "An example round with made-up answers. Your own practice stays in this browser."}
        </span>
      </figcaption>
    </figure>
  );
}
