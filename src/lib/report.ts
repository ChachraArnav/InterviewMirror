import { coachingNotes, formatSeconds, measureAnswer } from "./analysis";
import { trackById, type TrackId } from "./questions";
import type { SavedSession } from "./session";
import { summarise } from "./session";

/** A Markdown copy of a session the user can keep or share. */
export function sessionMarkdown(session: SavedSession): string {
  const track = trackById(session.track);
  const summary = summarise(session.answers.map((a) => a.metrics));
  const date = new Date(session.date).toLocaleString();
  const lines = [
    `# Interview Mirror practice: ${track.name}`,
    "",
    `${date} · ${summary.answers} answer${summary.answers === 1 ? "" : "s"}`,
    "",
    `- Speaking time: ${formatSeconds(summary.speakingSeconds)}`,
    `- Pace: ${summary.wordsPerMinute ?? "n/a"} words a minute`,
    `- Filler words: ${summary.fillers} (${summary.fillersPerMinute ?? "n/a"} a minute)`,
    `- Hedges: ${summary.hedges}`,
    "",
  ];
  session.answers.forEach((answer, i) => {
    const notes = coachingNotes(
      { ...answer.metrics, marks: measureAnswer(answer.transcript, null, 0).marks },
      track.target,
      track.id === ("behavioural" satisfies TrackId),
    );
    lines.push(
      `## ${i + 1}. ${answer.question}`,
      "",
      `> ${answer.transcript || "(no speech picked up)"}`,
      "",
      `Length ${formatSeconds(answer.metrics.speakingSeconds)} · ` +
        `${answer.metrics.wordsPerMinute ?? "n/a"} wpm · ` +
        `${answer.metrics.fillers} fillers · longest pause ${answer.metrics.longestPause.toFixed(1)} s`,
      "",
      ...notes.map((n) => `- ${n}`),
      "",
    );
  });
  lines.push("_Analysed on-device by Interview Mirror. Nothing was uploaded._", "");
  return lines.join("\n");
}
