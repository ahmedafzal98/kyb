import "server-only";

import { cacheLife } from "next/cache";

import { serverConfig } from "./config";

/** "26 Nov" from "2026-11-26"; null for anything that is not a real date. */
export function shortListDate(iso: string | null | undefined): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** The publication date of the API's copy of the UK Sanctions List (GET /health, which
 * needs no key), as "26 Nov". Null when the API cannot be reached or has no list: the
 * pages then hide the date rather than guess it. Cached for an hour, so pages do not call
 * the API on every visit. */
export async function sanctionsListDate(): Promise<string | null> {
  "use cache";
  cacheLife("hours");
  const { apiUrl } = serverConfig();
  try {
    const response = await fetch(`${apiUrl}/health`, { signal: AbortSignal.timeout(3_000) });
    if (!response.ok) return null;
    const body = (await response.json()) as { sanctions_list?: { available?: boolean; published_on?: string | null } };
    return body.sanctions_list?.available ? shortListDate(body.sanctions_list.published_on) : null;
  } catch {
    return null;
  }
}
