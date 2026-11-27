import type { NextRequest } from "next/server";

import { searchCompanies } from "@/lib/kyb";

export const TYPEAHEAD_MIN_LENGTH = 3;

/** Suggestions for the search box. It runs on this website's server (the API key never
 * reaches the browser) and counts towards the same per-visitor search limit. */
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim();
  if (q.length < TYPEAHEAD_MIN_LENGTH || q.length > 100) {
    return Response.json({ error: { code: "invalid_request", message: "Type at least 3 characters" } }, { status: 422 });
  }
  const result = await searchCompanies(q, { suggest: true });
  if (!result.ok) {
    return Response.json(
      { error: { code: result.code, message: result.message } },
      { status: result.status, headers: result.retryAfter ? { "Retry-After": String(result.retryAfter) } : undefined },
    );
  }
  return Response.json({ results: result.data.results.slice(0, 8) });
}
