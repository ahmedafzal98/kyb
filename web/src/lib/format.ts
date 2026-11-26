import type { Flag, Report } from "./types";

export const COMPANIES_HOUSE = "https://find-and-update.company-information.service.gov.uk";

export function companyUrl(number: string): string {
  return `${COMPANIES_HOUSE}/company/${encodeURIComponent(number)}`;
}

export function words(code: string | null | undefined): string {
  return (code ?? "").replace(/[-_]+/g, " ").trim();
}

export function sentenceCase(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC", timeZoneName: "short",
});

export function formatDate(value: string | null | undefined): string {
  if (!value) return "not available";
  const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  return Number.isNaN(date.getTime()) ? value : DATE.format(date);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : DATE_TIME.format(date);
}

export function formatAge(months: number | null): string {
  if (months === null) return "not available";
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (!years) return part(rest, "month");
  return rest ? `${part(years, "year")} ${part(rest, "month")}` : part(years, "year");
}

/** "ownership-of-shares-75-to-100-percent" -> "ownership of shares 75-100%" */
export function controlText(control: string[]): string {
  return control.map((c) => words(c).replace(/(\d+) to (\d+) percent/, "$1-$2%")).join(", ");
}

const STATUS_PHRASE: Record<string, string> = {
  dissolved: "is dissolved",
  liquidation: "is in liquidation",
  administration: "is in administration",
  receivership: "is in receivership",
  "insolvency-proceedings": "is in insolvency proceedings",
  "voluntary-arrangement": "has a voluntary arrangement",
  closed: "is closed",
  "converted-closed": "has been converted or closed",
  removed: "has been removed from the register",
};

/** A short sentence for a hard-stop flag, worded as carefully as the API. */
export function hardStopText(flag: Flag): string {
  if (flag.code === "NOT_ACTIVE") {
    const status = String(flag.evidence[0]?.value ?? "");
    return `Hard stop: the company ${STATUS_PHRASE[status] ?? `has status "${words(status)}"`}`;
  }
  if (flag.code === "SANCTIONS_MATCH") {
    return "Hard stop: strong possible match on the UK Sanctions List; a person must confirm";
  }
  return `Hard stop: ${flag.reason}`;
}

const SEVERITY_ORDER = { hard_stop: 0, high: 1, medium: 2, low: 3, info: 4 } as const;

/** Hard stops first, then the most points; notes (info) last. */
export function sortFlags(flags: Flag[]): Flag[] {
  return [...flags].sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.points - a.points,
  );
}

export function checkedSummary(report: Report): string {
  const officers = report.active_officers.length;
  const parts = [
    "the company's status, age and filings",
    `its ownership chain (${report.ownership_summary.replace(/\.$/, "").toLowerCase()})`,
    `${officers} active ${officers === 1 ? "officer" : "officers"} and their other appointments`,
    `its significant filings in the last ${report.timeline.months} months`,
  ];
  if (report.sanctions.checked) parts.push(`${report.sanctions.names_checked} names against the UK Sanctions List`);
  return `No red flags. We checked ${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}.`;
}
