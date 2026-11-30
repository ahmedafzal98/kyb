import { looksLikeBot } from "@/lib/botCheck";
import { joinWaitlist } from "@/lib/kyb";
import { cleanSignup } from "@/lib/waitlist";

/** Waitlist sign-ups. Runs on this website's server, so the API key never reaches the
 * browser; has a per-visitor limit of its own. The email address is never logged. */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const signup = cleanSignup(body);
  if (!signup) {
    return Response.json(
      { error: { code: "invalid_request", message: "Enter a valid email address, choose one option and tick the box" } },
      { status: 422 });
  }
  // A bot (honeypot filled in, or sent too fast): answer as if saved, and drop it
  if (looksLikeBot(body)) return Response.json({ saved: true }, { status: 201 });
  const result = await joinWaitlist(signup);
  if (!result.ok) {
    return Response.json(
      { error: { code: result.code, message: result.message } },
      { status: result.status, headers: result.retryAfter ? { "Retry-After": String(result.retryAfter) } : undefined },
    );
  }
  return Response.json({ saved: true }, { status: 201 });
}
