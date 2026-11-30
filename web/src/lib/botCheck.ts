/** Bot protection for the feedback and waitlist forms, with no third party and no cookie.
 * Shared by the browser (which sends the two fields) and this website's server (which
 * checks them). A submission that fails is answered as if it was saved, and dropped. */

/** A hidden text field people never see or fill in; simple bots fill in every field. */
export const HONEYPOT_FIELD = "website";
/** People take longer than this between the form appearing and sending it. */
export const MIN_SUBMIT_MS = 2000;

export interface BotFields { [HONEYPOT_FIELD]: string; elapsed_ms: number }

export function looksLikeBot(input: unknown): boolean {
  if (!input || typeof input !== "object") return true;
  const v = input as Record<string, unknown>;
  const trap = v[HONEYPOT_FIELD];
  if (trap !== undefined && trap !== "") return true;
  const elapsed = v.elapsed_ms;
  return typeof elapsed !== "number" || !Number.isFinite(elapsed) || elapsed < MIN_SUBMIT_MS;
}
