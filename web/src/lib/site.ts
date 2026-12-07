interface RetentionLimits { cache_hours: number; feedback_months: number; waitlist_months: number; server_log_days: number }

/** data/retention.json, put in at build time by next.config.ts (and vitest.config.mts). */
const retention = JSON.parse(process.env.KYB_RETENTION_LIMITS ?? "{}") as RetentionLimits;

/** Who runs the site and how to reach them, in one place. The terms of use and the privacy
 * policy read everything from here, so change it here only. */
export const SITE = {
  name: "Gelvo",
  owner: "Ahmed Afzal",
  email: "hello@gelvo.co.uk",
  /** Shown as "Last updated" on /terms and /privacy. Change it whenever either page changes. */
  legalUpdated: "2026-12-07",
  /** Where the servers and their data are. */
  hosting: "the UK (London)",
  /** How long each kind of data is kept. From data/retention.json, which `main.py cleanup`
   * also reads, so the policy and the daily deletion job always agree. */
  retention: {
    cacheHours: retention.cache_hours,
    feedbackMonths: retention.feedback_months,
    waitlistMonths: retention.waitlist_months,
    serverLogDays: retention.server_log_days,
  },
} as const;

/** Cloudflare Web Analytics (cookie-free). The token is public: every page sends it. */
export const CLOUDFLARE_BEACON_TOKEN = "6b9012dd77a6453eb430f034d6df87e5";

/** Covers Companies House data and the UK Sanctions List. */
export const OGL = {
  before: "Contains public sector information licensed under the ",
  link: "Open Government Licence v3.0",
  url: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
};

export const ICO_URL = "https://ico.org.uk/make-a-complaint/";

/** The footer's disclaimer, on every page. */
export const FOOTER_DISCLAIMER =
  "Companies House does not verify what companies file. Not legal or compliance advice: the decision is yours.";
