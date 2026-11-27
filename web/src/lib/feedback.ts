/** The two report-page questions. Shared by the browser and this website's server; the API
 * checks the same lists again (kyb/feedback.py). */

export const PURPOSES = [
  ["new_client", "New client (accountant or agent)"],
  ["credit", "Supplier or customer credit"],
  ["freelance", "Working with them as a freelancer or agency"],
  ["investment", "Investment or buying"],
  ["other", "Other"],
] as const;

export const MAX_COMMENT = 300;

const ANSWERS: Record<string, readonly string[]> = {
  purpose: PURPOSES.map(([value]) => value),
  useful: ["yes", "no"],
  useful_comment: ["yes", "no"],
};
const LEVELS = ["Low", "Medium", "High"];

/** Only these fields are ever sent: no company number, no names, no IP address. */
export interface FeedbackAnswer {
  kind: "purpose" | "useful" | "useful_comment";
  answer: string;
  comment?: string;
  company_type?: string | null;
  risk_level?: string | null;
}

/** Keep only the allowed fields, or return null if the answer is not valid. */
export function cleanFeedback(input: unknown): FeedbackAnswer | null {
  if (!input || typeof input !== "object") return null;
  const v = input as Record<string, unknown>;
  const kind = String(v.kind ?? "");
  const answer = String(v.answer ?? "");
  if (!ANSWERS[kind]?.includes(answer)) return null;
  const comment = typeof v.comment === "string" ? v.comment.trim() : "";
  if (kind === "useful_comment" ? !comment || comment.length > MAX_COMMENT : comment) return null;
  const type = typeof v.company_type === "string" && /^[a-z0-9-]{1,50}$/.test(v.company_type) ? v.company_type : null;
  const level = typeof v.risk_level === "string" && LEVELS.includes(v.risk_level) ? v.risk_level : null;
  return {
    kind: kind as FeedbackAnswer["kind"], answer, ...(comment ? { comment } : {}),
    company_type: type, risk_level: level,
  };
}
