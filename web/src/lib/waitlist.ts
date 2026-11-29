/** The waitlist form's choices and checks. Shared by the browser and this website's server;
 * the API checks them again (kyb/waitlist.py). */

export const INTERESTS = [
  ["monitoring", "Monitoring alerts"],
  ["bulk", "Bulk checks"],
  ["api", "API access"],
] as const;

/** A choice from a link such as /waitlist?interest=api, or "" if it is not one of ours. */
export function presetInterest(value: unknown): string {
  return typeof value === "string" && INTERESTS.some(([v]) => v === value) ? value : "";
}

export const MAX_EMAIL = 254;
const EMAIL = /^[^@\s]{1,64}@[^@\s.]+(\.[^@\s.]+)+$/;

/** Only these fields are ever sent: no company number, no name. */
export interface WaitlistSignup { email: string; interest: string; consent: true }

export function isEmail(value: string): boolean {
  const email = value.trim();
  return email.length <= MAX_EMAIL && EMAIL.test(email);
}

/** Keep only the allowed fields, or return null if the sign-up is not valid. */
export function cleanSignup(input: unknown): WaitlistSignup | null {
  if (!input || typeof input !== "object") return null;
  const v = input as Record<string, unknown>;
  const email = typeof v.email === "string" ? v.email.trim().toLowerCase() : "";
  const interest = String(v.interest ?? "");
  if (!isEmail(email) || !INTERESTS.some(([value]) => value === interest) || v.consent !== true) return null;
  return { email, interest, consent: true };
}
