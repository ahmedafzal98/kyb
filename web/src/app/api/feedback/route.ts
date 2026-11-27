import { cleanFeedback } from "@/lib/feedback";
import { sendFeedback } from "@/lib/kyb";

/** Answers from the report page. Runs on this website's server, so the API key never reaches
 * the browser; counts towards a per-visitor limit of its own. Only the allowed fields go on. */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const answer = cleanFeedback(body);
  if (!answer) {
    return Response.json({ error: { code: "invalid_request", message: "Not a valid answer" } }, { status: 422 });
  }
  const result = await sendFeedback(answer);
  if (!result.ok) {
    return Response.json(
      { error: { code: result.code, message: result.message } },
      { status: result.status, headers: result.retryAfter ? { "Retry-After": String(result.retryAfter) } : undefined },
    );
  }
  return Response.json({ saved: true }, { status: 201 });
}
