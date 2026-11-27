import { describe, expect, it } from "vitest";

import {
  gazeNote,
  headAngles,
  irisRatio,
  isLookingAtCamera,
  rateEyeContact,
  summariseGaze,
  type GazeSample,
} from "../../src/lib/gaze";
import { averageEyeContact, type SavedAnswer } from "../../src/lib/session";

const straight = { yaw: 2, pitch: -3, irisLeft: 0.5, irisRight: 0.52 };

describe("looking at the camera", () => {
  it("accepts a centred head and irises", () => {
    expect(isLookingAtCamera(straight)).toBe(true);
  });

  it("rejects a turned or tilted head", () => {
    expect(isLookingAtCamera({ ...straight, yaw: 30 })).toBe(false);
    expect(isLookingAtCamera({ ...straight, pitch: -25 })).toBe(false);
  });

  it("catches a sideways glance even though the two eyes' ratios move in opposite directions", () => {
    // Glancing to one side: one iris moves toward its outer corner, the other toward its inner one.
    expect(isLookingAtCamera({ ...straight, irisLeft: 0.25, irisRight: 0.75 })).toBe(false);
  });
});

describe("geometry", () => {
  it("reads yaw and pitch from a rotation matrix", () => {
    const a = (30 * Math.PI) / 180;
    // Rotation about the vertical axis by 30 degrees, column-major 4x4.
    const yawMatrix = [Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1];
    const { yaw, pitch } = headAngles(yawMatrix);
    expect(yaw).toBeCloseTo(30, 5);
    expect(pitch).toBeCloseTo(0, 5);
    const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    expect(headAngles(identity)).toEqual({ yaw: -0, pitch: 0 });
  });

  it("places the iris between the eye corners", () => {
    expect(irisRatio({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 1 })).toBeCloseTo(0.5);
    expect(irisRatio({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 2, y: 0 })).toBeCloseTo(0.2);
  });
});

const samples = (pattern: (t: number) => boolean | null, seconds: number): GazeSample[] =>
  Array.from({ length: seconds * 5 + 1 }, (_, i) => ({ t: i / 5, looking: pattern(i / 5) }));

describe("summarising an answer", () => {
  it("measures eye contact and finds long look-aways only", () => {
    const gaze = summariseGaze(
      samples((t) => !((t >= 3 && t < 6) || (t >= 8 && t < 8.6)), 10),
      10,
    );
    expect(gaze.eyeContact).toBeCloseTo(0.67, 1);
    expect(gaze.lookAways).toHaveLength(1);
    expect(gaze.lookAways[0].start).toBeCloseTo(3);
    expect(gaze.lookAways[0].end).toBeCloseTo(6);
  });

  it("counts a look-away that runs to the end of the answer", () => {
    const gaze = summariseGaze(samples((t) => t < 5, 8), 8);
    expect(gaze.lookAways).toEqual([{ start: 5, end: 8 }]);
  });

  it("leaves out frames with no face from eye contact but reports them", () => {
    const gaze = summariseGaze(samples((t) => (t < 5 ? true : null), 10), 10);
    expect(gaze.eyeContact).toBe(1);
    expect(gaze.faceVisible).toBeCloseTo(0.5, 1);
  });

  it("gives no eye-contact figure without enough face frames", () => {
    expect(summariseGaze(samples(() => null, 4), 4).eyeContact).toBeNull();
  });

  it("writes notes and ratings", () => {
    expect(rateEyeContact(0.8)).toBe("good");
    expect(rateEyeContact(0.6)).toBe("watch");
    expect(rateEyeContact(0.3)).toBe("work-on");
    expect(gazeNote({ eyeContact: 0.9, faceVisible: 1, lookAways: [] })).toBeNull();
    expect(gazeNote({ eyeContact: 0.4, faceVisible: 1, lookAways: [{ start: 1, end: 4 }] })).toMatch(
      /about 40% of the time, with 1 longer look-away/,
    );
    expect(gazeNote({ eyeContact: null, faceVisible: 0.2, lookAways: [] })).toMatch(/out of view/);
  });
});

describe("session eye contact", () => {
  it("weights answers by speaking time and skips unmeasured ones", () => {
    const answer = (eyeContact: number | undefined, seconds: number) =>
      ({ eyeContact, metrics: { speakingSeconds: seconds } }) as SavedAnswer;
    expect(averageEyeContact([answer(1, 30), answer(0.4, 60), answer(undefined, 100)])).toBeCloseTo(0.6);
    expect(averageEyeContact([answer(undefined, 30)])).toBeNull();
  });
});
