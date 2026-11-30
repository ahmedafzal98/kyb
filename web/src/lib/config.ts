import "server-only";

function numberFromEnv(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/** Read at request time on the server. None of this is sent to the browser. */
export function serverConfig() {
  return {
    apiUrl: (process.env.KYB_API_URL ?? "http://127.0.0.1:8000").replace(/\/+$/, ""),
    apiKey: process.env.KYB_API_KEY ?? "",
    reportsPerMinute: numberFromEnv("KYB_WEB_REPORTS_PER_MINUTE", 10),
    searchesPerMinute: numberFromEnv("KYB_WEB_SEARCHES_PER_MINUTE", 20),
    feedbackPerMinute: numberFromEnv("KYB_WEB_FEEDBACK_PER_MINUTE", 10),
    waitlistPerMinute: numberFromEnv("KYB_WEB_WAITLIST_PER_MINUTE", 5),
    trustProxy: process.env.KYB_TRUST_PROXY === "1",
  };
}

/** In production (KYB_ENV=production) the website cannot work without these. */
export const REQUIRED_IN_PRODUCTION = ["KYB_API_URL", "KYB_API_KEY", "KYB_SITE_URL"] as const;

export function isProduction(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.KYB_ENV?.trim().toLowerCase() === "production";
}

/** Required variables that are not set. Always empty outside production. */
export function missingProductionConfig(env: NodeJS.ProcessEnv = process.env): string[] {
  if (!isProduction(env)) return [];
  return REQUIRED_IN_PRODUCTION.filter((name) => !env[name]?.trim());
}
