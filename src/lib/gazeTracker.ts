import { frameFromLandmarks, isLookingAtCamera, type GazeSample } from "./gaze";
// Served from this site rather than a CDN.
import wasmBinaryPath from "mediapipe-wasm/vision_wasm_internal.wasm?url";
import wasmLoaderPath from "mediapipe-wasm/vision_wasm_internal.js?url";

const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

/** Samples per second while recording. Enough for eye contact, light on the CPU. */
const RATE = 5;

interface Landmarker {
  detectForVideo(
    video: HTMLVideoElement,
    timestamp: number,
  ): {
    faceLandmarks: { x: number; y: number }[][];
    facialTransformationMatrixes?: { data: number[] }[];
  };
}

export interface GazeTracker {
  /** Start loading the face model; safe to call more than once. */
  prepare(): void;
  start(video: HTMLVideoElement): void;
  /** Stop and return the samples, or null if eye contact wasn't measured. */
  stop(): GazeSample[] | null;
}

class FaceGazeTracker implements GazeTracker {
  private landmarker: Promise<Landmarker | null> | null = null;
  private ready: Landmarker | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private samples: GazeSample[] = [];

  prepare() {
    this.landmarker ??= (async () => {
      try {
        const { FaceLandmarker } = await import("@mediapipe/tasks-vision");
        const landmarker = await FaceLandmarker.createFromOptions(
          { wasmLoaderPath, wasmBinaryPath },
          {
            baseOptions: { modelAssetPath: MODEL_URL, delegate: "CPU" },
            runningMode: "VIDEO",
            numFaces: 1,
            outputFacialTransformationMatrixes: true,
          },
        );
        this.ready = landmarker as unknown as Landmarker;
        return this.ready;
      } catch (error) {
        console.warn("Eye contact is unavailable:", error);
        return null;
      }
    })();
  }

  start(video: HTMLVideoElement) {
    this.stopTimer();
    this.samples = [];
    const started = performance.now();
    this.timer = setInterval(() => {
      const landmarker = this.ready;
      if (!landmarker || video.readyState < 2) return;
      const now = performance.now();
      const t = (now - started) / 1000;
      try {
        const result = landmarker.detectForVideo(video, now);
        const points = result.faceLandmarks[0];
        const matrix = result.facialTransformationMatrixes?.[0]?.data;
        this.samples.push({
          t,
          looking: points && matrix ? isLookingAtCamera(frameFromLandmarks(points, matrix)) : null,
        });
      } catch {
        /* a dropped frame is fine */
      }
    }, 1000 / RATE);
  }

  stop(): GazeSample[] | null {
    this.stopTimer();
    return this.ready && this.samples.length ? this.samples : null;
  }

  private stopTimer() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }
}

/** Test build only: looks at the camera except for a two-second glance away. */
class MockGazeTracker implements GazeTracker {
  private started = 0;
  prepare() {}
  start() {
    this.started = performance.now();
  }
  stop(): GazeSample[] {
    const seconds = (performance.now() - this.started) / 1000;
    const samples: GazeSample[] = [];
    for (let t = 0; t <= seconds; t += 1 / RATE) {
      samples.push({ t, looking: !(t >= 2 && t < 4) });
    }
    return samples;
  }
}

let shared: GazeTracker | null = null;

export function getGazeTracker(): GazeTracker {
  shared ??= import.meta.env.VITE_GAZE === "mock" ? new MockGazeTracker() : new FaceGazeTracker();
  return shared;
}
