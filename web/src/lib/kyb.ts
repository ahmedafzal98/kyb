import "server-only";

import { headers } from "next/headers";
import { connection } from "next/server";
import { cache } from "react";

import { serverConfig } from "./config";
import { SlidingWindowLimiter, visitorKey } from "./rateLimit";
import type { FeedbackAnswer } from "./feedback";
import type { WaitlistSignup } from "./waitlist";
import type { ApiFailure, ApiResult, Report, SearchResult } from "./types";

// One limiter per kind, shared by every request this server process handles
type LimitKind = "report" | "search" | "feedback" | "waitlist";
let limiters: Record<LimitKind, SlidingWindowLimiter> | null = null;

function getLimiters() {
  if (!limiters) {
    const config = serverConfig();
    limiters = {
      report: new SlidingWindowLimiter(config.reportsPerMinute, 60_000),
      search: new SlidingWindowLimiter(config.searchesPerMinute, 60_000),
      feedback: new SlidingWindowLimiter(config.feedbackPerMinute, 60_000),
      waitlist: new SlidingWindowLimiter(config.waitlistPerMinute, 60_000),
    };
  }
  return limiters;
}

/** For tests: start with fresh limits. */
export function resetLimiters() {
  limiters = null;
}

function failure(status: number, code: string, message: string, retryAfter: number | null = null): ApiFailure {
  return { ok: false, status, code, message, retryAfter };
}

const LIMIT_TEXT: Record<LimitKind, string> = { report: "reports", search: "searches", feedback: "answers", waitlist: "sign-ups" };

async function checkVisitorLimit(kind: LimitKind): Promise<ApiFailure | null> {
  const requestHeaders = await headers();
  // Only a real visitor's request counts: never a prerender, which has no visitor and
  // where the current time must not be read
  await connection();
  const wait = getLimiters()[kind].take(visitorKey(requestHeaders, serverConfig().trustProxy));
  if (!wait) return null;
  return failure(429, "visitor_rate_limited", `Too many ${LIMIT_TEXT[kind]} from your connection`, wait);
}

async function callApi<T>(path: string, body?: unknown): Promise<ApiResult<T>> {
  const { apiUrl, apiKey } = serverConfig();
  if (!apiKey) return failure(503, "not_configured", "The website is not configured");
  let response: Response;
  try {
    response = await fetch(`${apiUrl}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "X-API-Key": apiKey, Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    return failure(503, "api_unreachable", "The KYB service could not be reached");
  }
  if (response.ok) return { ok: true, data: (await response.json()) as T };

  let code = "api_error";
  let message = "The KYB service returned an error";
  try {
    const body = (await response.json()) as { error?: { code?: string; message?: string } };
    code = body.error?.code ?? code;
    message = body.error?.message ?? message;
  } catch {
    // not JSON: keep the generic message
  }
  const retry = Number(response.headers.get("retry-after"));
  return failure(response.status, code, message, Number.isFinite(retry) && retry > 0 ? retry : null);
}

export async function getReport(companyNumber: string, refresh: boolean): Promise<ApiResult<Report>> {
  const limited = await checkVisitorLimit("report");
  if (limited) return limited;
  const query = refresh ? "?refresh=true" : "";
  return callApi<Report>(`/v1/companies/${encodeURIComponent(companyNumber)}/report${query}`);
}

/** The report once per request: the page and its link-preview metadata share one call
 * (and one count towards the visitor limit). */
export const getReportOnce = cache(getReport);

/** The full search (the search page), or with `suggest` the as-you-type suggestions: only
 * names that match, from Companies House's alphabetical search. */
export async function searchCompanies(query: string, { suggest = false } = {}): Promise<ApiResult<{ results: SearchResult[] }>> {
  const limited = await checkVisitorLimit("search");
  if (limited) return limited;
  const mode = suggest ? "&limit=8&suggest=true" : "&limit=20";
  return callApi<{ results: SearchResult[] }>(`/v1/search?q=${encodeURIComponent(query)}${mode}`);
}

/** One answer from the report page, sent on to the API with the key (POST /v1/feedback). */
export async function sendFeedback(answer: FeedbackAnswer): Promise<ApiResult<{ saved: boolean }>> {
  const limited = await checkVisitorLimit("feedback");
  if (limited) return limited;
  return callApi<{ saved: boolean }>("/v1/feedback", answer);
}

/** A waitlist sign-up, sent on to the API with the key (POST /v1/waitlist). */
export async function joinWaitlist(signup: WaitlistSignup): Promise<ApiResult<{ saved: boolean }>> {
  const limited = await checkVisitorLimit("waitlist");
  if (limited) return limited;
  return callApi<{ saved: boolean }>("/v1/waitlist", signup);
}
