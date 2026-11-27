# Interview Mirror

[![CI](https://github.com/ChachraArnav/InterviewMirror/actions/workflows/ci.yml/badge.svg)](https://github.com/ChachraArnav/InterviewMirror/actions/workflows/ci.yml)

Practise interview answers out loud, then read back what you actually said.

Interview Mirror asks you real interview questions, records your answer from your webcam and microphone, and gives you feedback on how you said it. You get a transcript with filler words marked, your speaking pace, your pauses and specific things to fix. **It runs entirely in your browser.** Speech recognition happens on your own device, so your voice and video are never uploaded, and the app costs nothing to run.

![Choosing a practice set](docs/screenshots/setup.png)

<!-- Screenshot placeholder: add docs/screenshots/report.png from a real practice answer. -->

> **Live demo:** coming soon

## What it does

| | |
| --- | --- |
| **Question sets** | Behavioural, technical concepts (CS fundamentals), opening questions, or your own questions pasted from a job posting |
| **Spoken questions** | Each question is read aloud with the browser's built-in voice |
| **Mirror** | Your camera preview in a dressing-room-style mirror. The bulbs follow your microphone level, so you can see you're being heard |
| **Transcript** | Whisper speech recognition, running on your device |
| **Delivery feedback** | Filler words (um, uh, "like", "you know"), hedges ("I think", "maybe"), words per minute, answer length, long pauses, and "I" vs "we" in behavioural answers |
| **Replay** | Watch each answer back next to its transcript |
| **Progress** | Sessions saved in your browser, with filler words and pace charted over time; download any session as a Markdown report |

## How it works

```
camera + mic ──► MediaRecorder ──► audio clip ──► decode to 16 kHz mono
                                                   │
                         ┌─────────────────────────┴──────────────────────┐
                         ▼                                                ▼
              loudness analysis (main thread)             Whisper base.en in a Web Worker
              speech start/end, pauses ≥ 2 s               (Transformers.js + ONNX Runtime, WebAssembly)
                         │                                                │
                         └──────────────► rule-based analysis ◄───────────┘
                                          fillers, hedges, pace, length, notes
```

- **Speech to text.** [Transformers.js](https://github.com/huggingface/transformers.js) runs OpenAI's open-source Whisper model (`Xenova/whisper-base.en`, 8-bit, about 80 MB) with WebAssembly. It runs in a Web Worker so the interface never freezes, and it transcribes the previous answer while you answer the next one. The model downloads once and is cached by the browser.
- **Pauses and speaking time** come straight from the audio, not the transcript. The clip is split into 30 ms frames and each frame's loudness (RMS) is compared with a threshold that adapts to the room: 15% of the way from the background noise level to the speech level. Silences of 2 s or more between the first and last speech count as pauses.
- **Pace** is words divided by the time from first to last speech, so thinking time before you start doesn't count against you.
- **Filler words** are matched with context rules: "like" counts only next to a comma or after "and", "so" or "just" ("it was, like, slow"), not in "I like Python". "You know" counts only as a tag ("…, you know, …"), not in "Do you know…".
- **Coaching notes** come from the measurements with plain thresholds: 120–165 words a minute, at most 2 fillers a minute, and a length target per question type (for example 1–2 minutes for behavioural answers). These are common coaching guidelines, not hard rules.

## Privacy

- Recordings stay in the page's memory and disappear when you close the tab.
- Only text results (transcripts and measurements) are saved, in your browser's local storage. You can delete them from the Progress page.
- No accounts, no server, no analytics. The only network requests are for the app itself and the one-time model download from Hugging Face.

## Limitations

- Whisper tends to tidy up "um" and "uh" when it transcribes, so the filler count is a minimum.
- English only.
- Transcription speed depends on the device: a two-minute answer can take a while to transcribe on an older laptop. You can keep answering while it works.
- Pace and length targets are general guidelines; they don't judge what you said, only how you said it.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
```

Tests:

```bash
npm test                         # unit tests (Vitest)
npx playwright install chromium  # once
npm run test:e2e                 # browser tests
npm run lint
```

The browser tests use Chrome's fake camera and microphone and a build that swaps Whisper for a fixed transcript (`.env.e2e`), so they test the whole recording, decoding, timing and report flow without downloading the model. GitHub Actions runs lint, build, unit tests and browser tests on every push.

## Project layout

```
src/
  App.tsx                  screens and answer processing
  components/
    Setup.tsx              choose questions and options
    Interview.tsx          spoken questions, recording, time limit, keyboard control
    Mirror.tsx             camera preview with microphone-level bulbs
    Report.tsx             per-answer feedback
    History.tsx            saved sessions and trends
    Transcript.tsx         transcript with highlights
  lib/
    analysis.ts            fillers, hedges, pace, pauses, ratings, coaching notes
    audio.ts               decoding and recording formats
    transcriber.ts         speech-to-text interface (Whisper worker or test mock)
    questions.ts           question bank and custom questions
    session.ts             saving and summarising sessions
    report.ts              Markdown export
  workers/whisper.worker.ts
tests/
  unit/                    Vitest
  e2e/                     Playwright
```

## Roadmap

- Camera feedback: eye contact and framing with MediaPipe face tracking, on-device.
- Answer content: a small language model running in the browser (WebGPU) to check STAR structure and ask follow-up questions.
- Questions tailored to a pasted job posting.
