import type { Mark } from "../lib/analysis";

/** The transcript with filler words and hedges highlighted in place. */
export function Transcript({ text, marks }: { text: string; marks: Mark[] }) {
  if (!text) return <p className="transcript empty">No speech was picked up for this answer.</p>;
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  marks.forEach((mark, i) => {
    if (mark.start > cursor) parts.push(text.slice(cursor, mark.start));
    parts.push(
      <mark
        key={i}
        className={mark.kind}
        title={mark.kind === "filler" ? "Filler word" : "Hedge"}
      >
        {text.slice(mark.start, mark.end)}
      </mark>,
    );
    cursor = mark.end;
  });
  parts.push(text.slice(cursor));
  return <p className="transcript">{parts}</p>;
}
