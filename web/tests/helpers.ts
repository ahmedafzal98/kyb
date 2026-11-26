import { vi } from "vitest";

/** Replace fetch with one answer per call. */
export function mockApi(...answers: Array<{ status?: number; body?: unknown; headers?: Record<string, string> } | Error>) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const answer = answers.length > 1 ? answers.shift()! : answers[0];
    if (answer instanceof Error) throw answer;
    return new Response(JSON.stringify(answer.body ?? {}), {
      status: answer.status ?? 200, headers: { "content-type": "application/json", ...answer.headers },
    });
  }));
  return calls;
}

export function apiError(status: number, code: string, message: string, retryAfter?: number) {
  const headers: Record<string, string> = retryAfter ? { "Retry-After": String(retryAfter) } : {};
  return { status, body: { error: { code, message } }, headers };
}
