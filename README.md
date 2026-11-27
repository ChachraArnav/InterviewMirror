# Interview Mirror

[![CI](https://github.com/ChachraArnav/InterviewMirror/actions/workflows/ci.yml/badge.svg)](https://github.com/ChachraArnav/InterviewMirror/actions/workflows/ci.yml)

An AI mock interviewer that runs entirely in your browser.

It asks you real interview questions out loud and records your answer on camera. Then three AI models, all running on your own device, review it:

- **Whisper** turns your speech into a transcript.
- **A small language model** checks how your answer is structured and asks a follow-up question about what you said, out loud, like a real interviewer.
- **MediaPipe face tracking** estimates your eye contact and marks every moment you looked away.

Nothing is uploaded and there is no server, so it costs nothing to run.

![Choosing a practice set](docs/screenshots/setup.png)

<!-- Screenshot placeholder: add docs/screenshots/report.png from a real practice session. -->

> **Live demo:** [interview-mirror-six.vercel.app](https://interview-mirror-six.vercel.app) (Chrome or Edge on a laptop or desktop)

## What it does

| | |
| --- | --- |
| **Question sets** | Behavioural, technical concepts (CS fundamentals), opening questions, or your own questions pasted from a job posting |
| **Spoken questions** | Each question is read aloud with the browser's built-in voice |
| **AI follow-ups** | After each answer, the AI interviewer asks a follow-up about something you actually said |
| **Interviewer's notes** | Behavioural answers are checked for Situation, Task, Action and Result, with your own words quoted as evidence; technical and opening answers have their own rubrics |
| **Delivery** | Filler words (um, uh, "like", "you know"), hedges ("I think", "maybe"), words per minute, length, long pauses, "I" vs "we" |
| **Eye contact** | Share of the answer spent looking at the camera, with look-aways marked under the replay; click one to watch it |
| **Mirror** | Your camera preview in a dressing-room-style mirror; the bulbs follow your microphone level so you can see you're being heard |
| **Progress** | Sessions saved in your browser, with filler words, pace and eye contact charted over time; download any session as a Markdown report |

## How it works

```
camera + mic ──► MediaRecorder ──► audio clip ──► 16 kHz mono
     │                                 │
     │                    ┌────────────┴─────────────┐
     │                    ▼                          ▼
     │        loudness analysis             Whisper base.en (Web Worker)
     │        speech time, pauses           Transformers.js + ONNX Runtime
     │                    │                          │
     │                    └──────► transcript ◄──────┘
     │                                 │
     │                 ┌───────────────┴────────────────┐
     │                 ▼                                ▼
     │      rule-based delivery analysis      AI interviewer (Web Worker, WebGPU)
     │      fillers, hedges, pace, length     Qwen 2.5 1.5B or Llama 3.2 3B via WebLLM
     │                                        rubric check + follow-up question
     ▼
MediaPipe Face Landmarker, 5 frames a second ──► eye contact + look-away moments
```

**Speech to text.** [Transformers.js](https://github.com/huggingface/transformers.js) runs OpenAI's open-source Whisper (`Xenova/whisper-base.en`, 8-bit, about 80 MB) with WebAssembly in a Web Worker. It transcribes your last answer while you start the next one.

**AI interviewer.** [WebLLM](https://github.com/mlc-ai/web-llm) runs an open language model on the device's GPU through WebGPU. You choose Qwen 2.5 1.5B (about 1 GB, faster) or Llama 3.2 3B (about 2 GB, sharper). The model gets the question, your transcript and a rubric for the question type, and its reply is constrained to a JSON schema. The app doesn't take the model's word for it:

- A rubric part counts as covered only if the quote the model gives actually appears in your transcript. An invented quote is dropped and the part is marked missing.
- Suggestions are trimmed and capped at three, and the follow-up is forced into question form.
- A follow-up never gets its own follow-up, and you can skip any follow-up.

**Eye contact.** [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) finds 478 points on your face and your head's rotation, five times a second while you answer. A frame counts as "looking at the camera" when your head is within 18° of facing the camera and your irises sit near the middle of your eyes. Look-aways shorter than 1.5 s are treated as glances and not flagged.

**Delivery** is rule-based and measured, not guessed:

- **Pauses** come from the audio itself. The clip is split into 30 ms frames and compared with a loudness threshold that adapts to the room. Silences of 2 s or more count as pauses.
- **Pace** is words divided by the time from your first word to your last.
- **Filler words** are matched with context rules: "like" counts in "it was, like, slow" but not in "I like Python".
- **Targets:**
  - pace of 120–165 words a minute
  - at most 2 fillers a minute
  - 70%+ eye contact
  - a length target for each question type

  These are common coaching guidelines, not hard rules.

## Privacy

- Recordings stay in the page's memory and disappear when you close the tab.
- Only text results are saved (transcripts, measurements and the AI's notes), in your browser's local storage. You can delete them from the Progress page.
- No accounts, no server, no analytics. The only network requests fetch the app and the one-time model downloads (Hugging Face for Whisper and the language model, Google for the face model). Your audio, video and transcripts are never sent anywhere.

## Limitations

- **Hardware.** The AI interviewer needs WebGPU: recent Chrome or Edge on a laptop or desktop with a reasonable graphics chip. Without it, the app says so and still gives the transcript, delivery and eye-contact feedback.
- **AI quality.** Small language models are far weaker than ChatGPT-class models. Treat the interviewer's notes as a second opinion.
- **Filler counts.** Whisper tends to tidy up "um" and "uh", so the filler count is a minimum.
- **Eye contact** is an estimate from head angle and iris position, not real eye tracking. Glasses, low light or a camera far off to one side reduce accuracy.
- **Language.** English only.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173 (use Chrome or Edge)
```

Tests:

```bash
npm test                         # unit tests (Vitest)
npx playwright install chromium  # once
npm run test:e2e                 # browser tests
npm run lint
```

The browser tests use Chrome's fake camera and microphone. They run on a build (`.env.e2e`) that swaps the three models for fixed replies, so they exercise the full flow without downloading anything:

- recording and decoding
- pause timing
- the follow-up question
- the interviewer's notes
- eye-contact markers
- saved progress

GitHub Actions runs lint, build, unit tests and browser tests on every push.

## Project layout

```
src/
  App.tsx                  screens and answer processing
  components/
    Setup.tsx              question set, options, AI interviewer settings
    Interview.tsx          spoken questions, recording, follow-ups, keyboard control
    Mirror.tsx             camera preview with microphone-level bulbs
    Report.tsx             per-answer feedback, eye-contact strip, interviewer's notes
    History.tsx            saved sessions and trends
    Transcript.tsx         transcript with highlights
  lib/
    analysis.ts            fillers, hedges, pace, pauses, ratings, coaching notes
    coach.ts               rubrics, prompt, JSON schema, quote-checked parsing
    coachEngine.ts         WebLLM engine, WebGPU check, test mock
    gaze.ts                head angles, iris position, eye-contact summary
    gazeTracker.ts         MediaPipe Face Landmarker sampling, test mock
    audio.ts               decoding and recording formats
    transcriber.ts         Whisper worker interface, test mock
    questions.ts           question bank and custom questions
    session.ts             saving and summarising sessions
    report.ts              Markdown export
  workers/
    whisper.worker.ts
    coach.worker.ts
tests/
  unit/                    Vitest
  e2e/                     Playwright
```
