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
    session.role ? `# Interview Mirror practice: ${session.role}` : `# Interview Mirror practice: ${track.name}`,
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
      `## ${i + 1}. ${answer.followUp ? "Follow-up: " : ""}${answer.question}`,
      ...(answer.requirement ? ["", `_Tests: ${answer.requirement}_`] : []),
      "",
      `> ${answer.transcript || "(no speech picked up)"}`,
      "",
      `Length ${formatSeconds(answer.metrics.speakingSeconds)} · ` +
        `${answer.metrics.wordsPerMinute ?? "n/a"} wpm · ` +
        `${answer.metrics.fillers} fillers · longest pause ${answer.metrics.longestPause.toFixed(1)} s` +
        (answer.eyeContact !== undefined ? ` · eye contact ${Math.round(answer.eyeContact * 100)}%` : ""),
      "",
      ...notes.map((n) => `- ${n}`),
      "",
    );
    if (answer.feedback) {
      const f = answer.feedback;
      lines.push(
        "**Interviewer's notes (AI, on-device)**",
        "",
        ...f.checks.map(
          (c) => `- ${c.label}: ${c.present ? "covered" : "missing"}${c.quote ? ` ("${c.quote}")` : ""}`,
        ),
        ...(f.strength ? [`- Worked well: ${f.strength}`] : []),
        ...f.improvements.map((t) => `- To improve: ${t}`),
        ...(f.rewrites ?? []).map((r) => `- Instead of "${r.said}", try: "${r.better}"`),
        "",
        ...(f.modelAnswer ? ["**A stronger version (fill in the brackets with your real details)**", "", `> ${f.modelAnswer}`, ""] : []),
      );
    }
  });
  lines.push("_Analysed on-device by Interview Mirror. Nothing was uploaded._", "");
  return lines.join("\n");
}
