import { useEffect, useMemo, useRef } from "react";

/**
 * The webcam preview framed like a dressing-room mirror. The bulbs around the
 * frame follow the microphone level, so you can see that you're being heard.
 */

const BULBS_PER_SIDE = { top: 6, side: 4 };

export function bulbPositions(top = BULBS_PER_SIDE.top, side = BULBS_PER_SIDE.side) {
  const spots: { left: string; top: string }[] = [];
  for (let i = 0; i < top; i++) spots.push({ left: `${((i + 0.5) / top) * 100}%`, top: "0%" });
  for (let i = 0; i < side; i++) spots.push({ left: "100%", top: `${((i + 0.5) / side) * 100}%` });
  for (let i = top - 1; i >= 0; i--) spots.push({ left: `${((i + 0.5) / top) * 100}%`, top: "100%" });
  for (let i = side - 1; i >= 0; i--) spots.push({ left: "0%", top: `${((i + 0.5) / side) * 100}%` });
  return spots;
}

export function useMicLevel(stream: MediaStream | null, target: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = target.current;
    if (!stream || !element || stream.getAudioTracks().length === 0) return;
    const context = new AudioContext();
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    let frame = 0;
    let smoothed = 0;
    let shown = -1;
    let last = 0;
    const tick = (now = 0) => {
      frame = requestAnimationFrame(tick);
      // About 30 updates a second is plenty for a light ring, and skipping tiny
      // changes avoids restyling the bulbs on every frame.
      if (now - last < 33) return;
      last = now;
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (const v of data) sum += v * v;
      const rms = Math.sqrt(sum / data.length);
      // Speech RMS sits roughly between 0.01 and 0.2; map that onto 0..1.
      const level = Math.min(1, Math.max(0, (Math.log10(rms + 1e-4) + 2) / 1.3));
      smoothed = level > smoothed ? level : smoothed * 0.9 + level * 0.1;
      if (Math.abs(smoothed - shown) >= 0.02) {
        shown = smoothed;
        element.style.setProperty("--level", smoothed.toFixed(2));
      }
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      source.disconnect();
      void context.close();
      element.style.setProperty("--level", "0");
    };
  }, [stream, target]);
}

interface MirrorProps {
  stream: MediaStream | null;
  recording?: boolean;
  /** Shown inside the glass when there is no camera picture. */
  placeholder?: React.ReactNode;
  /** Lets the interview read frames for eye-contact tracking. */
  videoRef?: React.RefObject<HTMLVideoElement | null>;
}

export function Mirror({ stream, recording = false, placeholder, videoRef }: MirrorProps) {
  const bulbs = useRef<HTMLDivElement>(null);
  const ownVideo = useRef<HTMLVideoElement>(null);
  const video = videoRef ?? ownVideo;
  const spots = useMemo(() => bulbPositions(), []);
  const hasVideo = !!stream && stream.getVideoTracks().length > 0;

  useEffect(() => {
    if (video.current) video.current.srcObject = hasVideo ? stream : null;
  }, [stream, hasVideo, video]);

  // The level only touches the bulb layer, never the video above it.
  useMicLevel(stream, bulbs);

  return (
    <div className={`mirror${recording ? " is-recording" : ""}`}>
      <div className="mirror-glass">
        {hasVideo ? (
          <video ref={video} autoPlay muted playsInline aria-label="Your camera" />
        ) : (
          <div className="mirror-empty">{placeholder}</div>
        )}
        {recording && <span className="rec-dot">Recording</span>}
      </div>
      <div className="bulbs" ref={bulbs} aria-hidden="true">
      {spots.map((spot, i) => (
        <span
          key={i}
          className="bulb"
          style={{ ...spot, "--i": i / spots.length } as React.CSSProperties}
        />
      ))}
      </div>
    </div>
  );
}
