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
| **Job mode** | Paste a job posting (and optionally your resume). The AI interviewer picks the key requirements, writes questions for that role, and the report shows which requirements your answers actually backed up, quoting your words |
| **Question sets** | Behavioural, technical concepts (CS fundamentals), opening questions, or your own questions |
| **Spoken questions** | Each question is read aloud with the browser's built-in voice |
| **AI follow-ups** | After each answer, the AI interviewer asks a follow-up about something you actually said |
| **Interviewer's notes** | Behavioural answers are checked for Situation, Task, Action and Result, with your own words quoted as evidence; technical and opening answers have their own rubrics |
| **Better wording** | Specific changes for each answer, "you said this, try this instead" rewrites of your own phrases, and a stronger version of your whole answer with [brackets] where only you know the details |
| **Delivery** | Filler words (um, uh, "like", "you know"), hedges ("I think", "maybe"), words per minute, length, long pauses, "I" vs "we" |
| **Eye contact** | Share of the answer spent looking at the camera, with look-aways marked under the replay; click one to watch it |
| **Mirror** | Your camera preview in a dressing-room-style mirror; the bulbs follow your microphone level so you can see you're being heard |
| **Look** | Backstage at night: an oxblood room, warm bulb light and a coral cue colour. The front page opens on a theatre marquee with chasing bulbs, then a large bulb-lit mirror that plays an example practice round (made-up answers, labelled, with pause and a mic test that only measures loudness in the tab). |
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
- A "say it this way instead" rewrite is only shown if the words it replaces are really in your transcript.
- The stronger version of your answer keeps your facts and marks missing details as [placeholders] instead of making them up.
- Earlier advice in the session is passed back in, so the interviewer finds new points instead of repeating itself.
- In job mode, a requirement only counts as shown when the model quotes your own words for it and the quote checks out.
- The follow-up question is generated first and streamed, so the interview moves on before the rest of the review is finished.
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
- **AI quality.** Small language models are far weaker than ChatGPT-class models. Treat the interviewer's notes, rewrites and job-mode questions as a second opinion.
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
- rewrites, the stronger answer and job mode
- the interviewer's notes
- eye-contact markers
- saved progress

GitHub Actions runs lint, build, unit tests and browser tests on every push.

## Project layout

```
src/
  App.tsx                  screens and answer processing
  components/
    Marquee.tsx            the front page headline, a theatre marquee with chasing bulbs
    Rehearsal.tsx          the front page's example round, playing itself inside the mirror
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
