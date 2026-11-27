import { useState } from "react";

import { formatSeconds } from "../lib/analysis";
import { trackById } from "../lib/questions";
import {
  averageEyeContact,
  clearSessions,
  deleteSession,
  loadSessions,
  summarise,
  type SavedSession,
} from "../lib/session";

interface Props {
  onBack: () => void;
  onDownload: (session: SavedSession) => void;
}

/** A small line chart of one measure across sessions, oldest to newest. */
function Trend({ label, values, unit }: { label: string; values: (number | null)[]; unit: string }) {
  const points = values
    .map((v, i) => (v === null ? null : { i, v }))
    .filter((p): p is { i: number; v: number } => p !== null);
  if (points.length < 2) return null;
  const width = 320;
  const height = 90;
  const max = Math.max(...points.map((p) => p.v));
  const min = Math.min(...points.map((p) => p.v));
  const span = max - min || 1;
  const x = (i: number) => 8 + (i / Math.max(1, values.length - 1)) * (width - 16);
  const y = (v: number) => height - 12 - ((v - min) / span) * (height - 28);
  const path = points.map((p, k) => `${k ? "L" : "M"}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  return (
    <figure className="trend">
      <figcaption>
        {label}
        <span>
          {points[0].v} → {last.v} {unit}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${label} across sessions`}>
        <path d={path} />
        {points.map((p) => (
          <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r={3.5} />
        ))}
      </svg>
    </figure>
  );
}

export function History({ onBack, onDownload }: Props) {
  const [sessions, setSessions] = useState(loadSessions);
  const rows = sessions.map((s) => {
    const eye = averageEyeContact(s.answers);
    return {
      session: s,
      summary: summarise(s.answers.map((a) => a.metrics)),
      eyeContact: eye === null ? null : Math.round(eye * 100),
    };
  });

  return (
    <section className="history">
      <header className="report-header">
        <div>
          <h1 className="display small">Your progress</h1>
          <p className="lede">Sessions are stored in this browser only. Recordings are never saved.</p>
        </div>
        <div className="report-actions">
          <button type="button" className="button primary" onClick={onBack}>
            New interview
          </button>
          {sessions.length > 0 && (
            <button
              type="button"
              className="button quiet"
              onClick={() => {
                clearSessions();
                setSessions([]);
              }}
            >
              Delete all
            </button>
          )}
        </div>
      </header>

      {sessions.length === 0 ? (
        <p className="empty-state">
          No sessions yet. Finish an interview and it will show up here, with your pace and filler
          words tracked over time.
        </p>
      ) : (
        <>
          <div className="trends">
            <Trend label="Filler words a minute" values={rows.map((r) => r.summary.fillersPerMinute)} unit="/min" />
            <Trend label="Pace" values={rows.map((r) => r.summary.wordsPerMinute)} unit="wpm" />
            <Trend label="Eye contact" values={rows.map((r) => r.eyeContact)} unit="%" />
          </div>
          <table className="sessions">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Practice</th>
                <th scope="col">Answers</th>
                <th scope="col">Speaking</th>
                <th scope="col">Pace</th>
                <th scope="col">Fillers / min</th>
                <th scope="col">Eye contact</th>
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {[...rows].reverse().map(({ session, summary, eyeContact }) => (
                <tr key={session.id}>
                  <td>{new Date(session.date).toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
                  <td>{trackById(session.track).name}</td>
                  <td>{summary.answers}</td>
                  <td>{formatSeconds(summary.speakingSeconds)}</td>
                  <td>{summary.wordsPerMinute ?? "n/a"}</td>
                  <td>{summary.fillersPerMinute ?? "n/a"}</td>
                  <td>{eyeContact === null ? "n/a" : `${eyeContact}%`}</td>
                  <td className="row-actions">
                    <button type="button" className="link" onClick={() => onDownload(session)}>
                      Download
                    </button>
                    <button
                      type="button"
                      className="link"
                      onClick={() => {
                        deleteSession(session.id);
                        setSessions(loadSessions());
                      }}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
