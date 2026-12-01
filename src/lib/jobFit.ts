import { ROLE_FIT_KEY, type CoachFeedback } from "./coach";

export type FitStatus = "shown" | "not-shown" | "not-checked";

export interface FitItem {
  requirement: string;
  status: FitStatus;
  /** Your own words that showed it, verified against the transcript. */
  quote: string | null;
}

interface AnsweredLike {
  question: { requirement?: string };
  feedback?: CoachFeedback;
}

/**
 * How well the interview showed each requirement from the job posting.
 * A requirement only counts as shown when the AI interviewer quoted your own
 * words for it and the quote checked out against your transcript.
 */
export function jobFit(requirements: string[], answers: AnsweredLike[]): FitItem[] {
  const unique = [...new Set(requirements.filter(Boolean))];
  return unique.map((requirement) => {
    const related = answers.filter((a) => a.question.requirement === requirement);
    for (const answer of related) {
      const check = answer.feedback?.checks.find((c) => c.key === ROLE_FIT_KEY);
      if (check?.present && check.quote) return { requirement, status: "shown", quote: check.quote };
    }
    const reviewed = related.some((a) => a.feedback);
    return { requirement, status: reviewed ? "not-shown" : "not-checked", quote: null };
  });
}
