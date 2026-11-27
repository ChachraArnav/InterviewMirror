/**
 * Eye contact, estimated from the webcam.
 *
 * MediaPipe Face Landmarker gives 478 points on the face (including the irises)
 * and the head's rotation. A frame counts as "looking at the camera" when the
 * head faces the camera and the irises sit near the middle of the eyes. It is
 * an estimate of where you're looking, not true eye tracking.
 */

import type { Rating } from "./analysis";

export interface GazeFrame {
  /** Head rotation in degrees: left/right and up/down. */
  yaw: number;
  pitch: number;
  /** Iris position across each eye, 0 = outer corner, 1 = inner corner. */
  irisLeft: number;
  irisRight: number;
}

export interface GazeSample {
  /** Seconds since the answer started. */
  t: number;
  /** True: looking at the camera. False: looking away. Null: no face found. */
  looking: boolean | null;
}

export interface LookAway {
  start: number;
  end: number;
}

export interface GazeSummary {
  /** Share of frames with a face where you looked at the camera, 0–1. */
  eyeContact: number | null;
  /** Share of frames where a face was found at all, 0–1. */
  faceVisible: number;
  lookAways: LookAway[];
}

export const MAX_YAW = 18;
export const MAX_PITCH = 18;
/** Iris may sit this far either side of the eye's middle. */
export const IRIS_MARGIN = 0.16;
/** Look-aways shorter than this are glances, not worth flagging. */
export const MIN_LOOK_AWAY_S = 1.5;

export function isLookingAtCamera(frame: GazeFrame): boolean {
  if (Math.abs(frame.yaw) > MAX_YAW || Math.abs(frame.pitch) > MAX_PITCH) return false;
  // The eyes' corner-to-corner directions point opposite ways in the image, so a
  // sideways glance moves one ratio up and the other down. Average the distances
  // from the middle rather than the ratios, or they would cancel out.
  const offCentre = (Math.abs(frame.irisLeft - 0.5) + Math.abs(frame.irisRight - 0.5)) / 2;
  return offCentre <= IRIS_MARGIN;
}

/** Yaw and pitch in degrees from MediaPipe's 4×4 column-major transformation matrix. */
export function headAngles(matrix: number[]): { yaw: number; pitch: number } {
  const r = (row: number, col: number) => matrix[col * 4 + row];
  const deg = 180 / Math.PI;
  const yaw = Math.asin(Math.max(-1, Math.min(1, -r(2, 0)))) * deg;
  const pitch = Math.atan2(r(2, 1), r(2, 2)) * deg;
  return { yaw, pitch };
}

interface Point {
  x: number;
  y: number;
}

/** Where the iris centre sits between two eye corners, 0..1. */
export function irisRatio(outer: Point, inner: Point, iris: Point): number {
  const dx = inner.x - outer.x;
  const dy = inner.y - outer.y;
  const length = dx * dx + dy * dy;
  if (length === 0) return 0.5;
  return ((iris.x - outer.x) * dx + (iris.y - outer.y) * dy) / length;
}

// Face Landmarker indices: eye corners and iris centres.
export const LANDMARKS = {
  leftOuter: 33,
  leftInner: 133,
  leftIris: 468,
  rightOuter: 263,
  rightInner: 362,
  rightIris: 473,
};

export function frameFromLandmarks(points: Point[], matrix: number[]): GazeFrame {
  const p = (i: number) => points[i];
  return {
    ...headAngles(matrix),
    irisLeft: irisRatio(p(LANDMARKS.leftOuter), p(LANDMARKS.leftInner), p(LANDMARKS.leftIris)),
    irisRight: irisRatio(p(LANDMARKS.rightOuter), p(LANDMARKS.rightInner), p(LANDMARKS.rightIris)),
  };
}

export function summariseGaze(samples: GazeSample[], end?: number): GazeSummary {
  const withFace = samples.filter((s) => s.looking !== null);
  const looking = withFace.filter((s) => s.looking).length;

  // A look-away is a run of "away" or "no face" samples lasting MIN_LOOK_AWAY_S or more.
  const lookAways: LookAway[] = [];
  let start: number | null = null;
  const close = (at: number) => {
    if (start !== null && at - start >= MIN_LOOK_AWAY_S) lookAways.push({ start, end: at });
    start = null;
  };
  for (const s of samples) {
    if (s.looking === true) close(s.t);
    else if (start === null) start = s.t;
  }
  close(end ?? (samples.length ? samples[samples.length - 1].t : 0));

  return {
    eyeContact: withFace.length >= 5 ? looking / withFace.length : null,
    faceVisible: samples.length ? withFace.length / samples.length : 0,
    lookAways,
  };
}

export function rateEyeContact(share: number | null): Rating | null {
  if (share === null) return null;
  if (share >= 0.7) return "good";
  if (share >= 0.5) return "watch";
  return "work-on";
}

export function gazeNote(gaze: GazeSummary): string | null {
  if (gaze.faceVisible < 0.5) {
    return "Your face was out of view for much of this answer. Sit centred and facing the camera.";
  }
  if (gaze.eyeContact === null || gaze.eyeContact >= 0.7) return null;
  const away = gaze.lookAways.length;
  return (
    `You looked at the camera about ${Math.round(gaze.eyeContact * 100)}% of the time` +
    (away ? `, with ${away} longer look-away${away === 1 ? "" : "s"} (marked under the video)` : "") +
    ". In a video interview the camera is the interviewer's eyes: keep notes right next to it."
  );
}
