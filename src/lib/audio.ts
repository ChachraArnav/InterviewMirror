/** Whisper expects 16 kHz mono audio. */
export const SAMPLE_RATE = 16_000;

/** Decode a recorded clip and resample it to 16 kHz mono. */
export async function decodeRecording(blob: Blob): Promise<Float32Array> {
  const buffer = await blob.arrayBuffer();
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  try {
    const audio = await context.decodeAudioData(buffer);
    if (audio.numberOfChannels === 1) return audio.getChannelData(0).slice();
    const mono = new Float32Array(audio.length);
    for (let c = 0; c < audio.numberOfChannels; c++) {
      const channel = audio.getChannelData(c);
      for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / audio.numberOfChannels;
    }
    return mono;
  } finally {
    void context.close();
  }
}

/** Pick a recording format this browser supports (Chrome/Firefox: webm, Safari: mp4). */
export function recorderMimeType(video: boolean): string | undefined {
  const options = video
    ? ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"]
    : ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  return options.find((type) => MediaRecorder.isTypeSupported(type));
}
