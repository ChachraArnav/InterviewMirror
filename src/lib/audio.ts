/** Whisper expects 16 kHz mono audio. */
export const SAMPLE_RATE = 16_000;

/** Pick a recording format this browser supports (Chrome/Firefox: webm, Safari: mp4). */
export function recorderMimeType(video: boolean): string | undefined {
  const options = video
    ? ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"]
    : ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  return options.find((type) => MediaRecorder.isTypeSupported(type));
}
