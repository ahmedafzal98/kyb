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
  // Newer ICU data writes "Sept"; keep three letters like the other months
  return Number.isNaN(date.getTime()) ? value : DATE.format(date).replace("Sept", "Sep");
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : DATE_TIME.format(date).replace("Sept", "Sep");
}

// UK clock time (GMT in winter, BST in summer), for the "Checked on" line
const UK_DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London", timeZoneName: "short",
});

export function formatUkDateTime(value: string | null | undefined): string {
  if (!value) return "not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : UK_DATE_TIME.format(date).replace("Sept", "Sep");
}

/** "Checked on 27 Nov 2026, 10:00 GMT · Sanctions list dated 26 Nov 2026": when this report was
 * made and how old the sanctions list it used is. Shown near the top and in print. */
export function checkedLine(report: Report): string {
  const s = report.sanctions;
  const list = !s.checked || !s.list_published_on ? "Sanctions list not checked" : `Sanctions list dated ${formatDate(s.list_published_on)}`;
  return `Checked on ${formatUkDateTime(report.generated_at)} · ${list}`;
}

export function formatAge(months: number | null): string {
  if (months === null) return "not available";
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (!years) return part(rest, "month");
  return rest ? `${part(years, "year")} ${part(rest, "month")}` : part(years, "year");
}

const CONTROL_HOW: Record<string, string> = { trust: " (as a trustee)", firm: " (through a firm)" };

/** One Companies House nature of control as a sentence:
 * "part-right-to-share-surplus-assets-25-to-50-percent" -> "Has a right to 25-50% of the surplus assets". */
export function controlSentence(code: string): string {
  const base0 = code.replace(/-(limited-liability-partnership|registered-overseas-entity)$/, "");
  const how = /-as-(trust|firm)(?:-|$)/.exec(base0)?.[1];
  const base = base0.replace(/-as-(trust|firm)/, "").replace(/-(limited-liability-partnership|registered-overseas-entity)$/, "");
  const range = /(\d+)-to-(\d+)-percent/.exec(base);
  const span = range ? `${range[1]}-${range[2]}%` : "more than 25%";
  let text: string;
  if (base.startsWith("ownership-of-shares")) text = `Owns ${span} of the shares`;
  else if (base.startsWith("voting-rights")) text = `Holds ${span} of the votes`;
  else if (base.startsWith("right-to-share-surplus-assets") || base.startsWith("part-right-to-share-surplus-assets")) {
    text = `Has a right to ${span} of the surplus assets if the partnership is wound up`;
  } else if (base === "right-to-appoint-and-remove-directors") text = "Can appoint and remove the directors";
  else if (base === "right-to-appoint-and-remove-members") text = "Can appoint and remove the members";
  else if (base === "right-to-appoint-and-remove-person") text = "Can appoint and remove the person who manages it";
  else if (base === "significant-influence-or-control") text = "Has significant influence or control";
  else text = sentenceCase(words(base).replace(/(\d+) to (\d+) percent/, "$1-$2%"));
  return text + (how ? CONTROL_HOW[how] : "");
}

/** Several natures of control as sentences, joined. */
export function controlText(control: string[]): string {
  return control.map(controlSentence).join("; ");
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

/** "is dissolved", "is in liquidation" ... for a Companies House status code. */
export function statusPhrase(status: string): string {
  return STATUS_PHRASE[status] ?? (status === "active" ? "is active" : `has the status "${words(status)}"`);
}

const STATUS_LABEL: Record<string, string> = {
  active: "Active",
  dissolved: "Dissolved",
  liquidation: "In liquidation",
  administration: "In administration",
  receivership: "In receivership",
  "insolvency-proceedings": "In insolvency proceedings",
  "voluntary-arrangement": "Voluntary arrangement",
  closed: "Closed",
  "converted-closed": "Converted or closed",
  removed: "Removed from the register",
  open: "Open",
  registered: "Registered",
};

/** "liquidation" -> "In liquidation", "active" -> "Active" */
export function statusLabel(status: string | null | undefined): string {
  if (!status) return "Status unknown";
  return STATUS_LABEL[status] ?? sentenceCase(words(status));
}

const ROLE_NAME: Record<string, string> = {
  director: "director",
  secretary: "secretary",
  "llp-designated-member": "LLP designated member",
  "llp-member": "LLP member",
  "corporate-director": "director (a company)",
  "corporate-secretary": "secretary (a company)",
  "corporate-llp-designated-member": "LLP designated member (a company)",
  "corporate-llp-member": "LLP member (a company)",
  "nominee-director": "nominee director",
  "nominee-secretary": "nominee secretary",
  "general-partner-in-a-limited-partnership": "general partner",
  "limited-partner-in-a-limited-partnership": "limited partner",
  "member-of-a-management-organ": "member of a management body",
  "member-of-an-administrative-organ": "member of an administrative body",
  "member-of-a-supervisory-organ": "member of a supervisory body",
  "managing-officer": "managing officer",
};

/** "llp-designated-member" -> "LLP designated member" */
export function roleName(role: string | null | undefined): string {
  if (!role) return "officer";
  return ROLE_NAME[role] ?? words(role).replace(/\bllp\b/g, "LLP");
}

const SMALL_WORDS = new Set(["of", "the", "and", "in", "for", "on", "a", "an"]);
const ACRONYMS: Record<string, string> = { usa: "USA", uk: "UK", uae: "UAE", ussr: "USSR", bvi: "BVI", eu: "EU" };

/** Companies House Title Cases free text: "Citizen Of Usa" -> "Citizen of USA". */
export function tidyTitle(text: string | null | undefined): string {
  return (text ?? "").split(/(\s+)/).map((w, i) => {
    const lower = w.toLowerCase();
    if (ACRONYMS[lower]) return ACRONYMS[lower];
    if (i > 0 && SMALL_WORDS.has(lower) && /^[A-Z][a-z]*$/.test(w)) return lower;
    return w;
  }).join("");
}

/** Engine wording ("its status is 'dissolved'") in plain English for the website. */
export function plainWording(text: string): string {
  return text
    .replace(/Company status is '([a-z-]+)', not active/g, (_, s: string) => `The company ${statusPhrase(s)}`)
    .replace(/\bits status is '([a-z-]+)'/g, (_, s: string) => `it ${statusPhrase(s)}`)
    .replace(/\bhas status '([a-z-]+)'/g, (_, s: string) => statusPhrase(s))
    .replace(/'([a-z]+(?:[-_][a-z]+)+)'/g, (_, code: string) => words(code))
    .replace(/\b(?:corporate-)?(?:llp-designated-member|llp-member|nominee-director|nominee-secretary|general-partner-in-a-limited-partnership|limited-partner-in-a-limited-partnership|managing-officer|member-of-an?-[a-z]+-organ)\b|\bcorporate-(?:director|secretary)\b/g,
      (role: string) => roleName(role))
    .replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (date: string) => formatDate(date));
}

/** A short sentence for a hard-stop flag, worded as carefully as the API. */
export function hardStopText(flag: Flag, company?: Report["company"]): string {
  const ended = company?.dissolution;
  if (flag.code === "NOT_ACTIVE" && ended) {
    const on = ended.date ? ` on ${formatDate(ended.date)}` : "";
    switch (ended.kind) {
      case "compulsory_strike_off": return `Hard stop: the company was struck off by Companies House${on}`;
      case "voluntary_strike_off": return `Hard stop: the company applied to be struck off and was dissolved${on}`;
      case "after_liquidation": return `Hard stop: the company was dissolved${on} after liquidation`;
      default: return `Hard stop: the company was dissolved${on}`;
    }
  }
  if (flag.code === "NOT_ACTIVE") {
    const status = String(flag.evidence[0]?.value ?? "");
    return `Hard stop: the company ${STATUS_PHRASE[status] ?? `has status "${words(status)}"`}`;
  }
  if (flag.code === "SANCTIONS_MATCH") {
    const byNumber = flag.evidence.map((e) => e.value as Record<string, unknown> | null)
      .find((v) => v && typeof v === "object" && v.matched_on === "company_number");
    if (byNumber) {
      const whose = byNumber.who === "the company" ? "this company's number" : `the company number of ${String(byNumber.who)}`;
      return `Hard stop: the UK Sanctions List gives ${whose} (entry ${String(byNumber.list_entry_id)}); a person must confirm`;
    }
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

/** "0-24 Low, 25-49 Medium, 50+ High" (the engine's thresholds) */
export const SCORE_BANDS = "0-24 Low, 25-49 Medium, 50+ High";

/** One time if both fall in the same minute, otherwise a range. */
export function formatTimeRange(from: string | null | undefined, to: string | null | undefined): string {
  if (!from) return "not available";
  if (!to || formatDateTime(from) === formatDateTime(to)) return formatDateTime(from);
  return `${formatDateTime(from)} to ${formatDateTime(to)}`;
}

const INACTIVE_OFFICERS: Record<string, string> = {
  dissolved: "Officers at the time of dissolution",
  liquidation: "Officers (the company is in liquidation)",
  administration: "Officers (the company is in administration)",
  receivership: "Officers (the company is in receivership)",
  "insolvency-proceedings": "Officers (the company is in insolvency proceedings)",
  "voluntary-arrangement": "Officers (the company has a voluntary arrangement)",
  closed: "Officers when the company closed",
  "converted-closed": "Officers when the company was converted or closed",
  removed: "Officers when the company was removed from the register",
};

const ACTIVE_STATUSES = ["active", "open", "registered", ""];

export function officersHeading(status: string | null): string {
  if (ACTIVE_STATUSES.includes(status ?? "")) return "Active officers";
  return INACTIVE_OFFICERS[status ?? ""] ?? `Officers (status: ${words(status)})`;
}

export function ownersHeading(status: string | null): string {
  if (ACTIVE_STATUSES.includes(status ?? "")) return "Owners (persons with significant control)";
  return status === "dissolved" ? "Owners at the time of dissolution" : "Owners on record";
}

export function ceasedLabel(status: string | null): string {
  return status === "dissolved" ? "Dissolved on" : "Ceased on";
}

/** Limited partnerships have partners, not directors, and need no SIC codes. */
export function isLimitedPartnership(company: Report["company"]): boolean {
  return ["limited-partnership", "scottish-partnership"].includes(company.type ?? "") ||
    /^(SL|LP|NL)\d{6}$/.test(company.company_number);
}

export function checkedSummary(report: Report): string {
  const officers = report.active_officers.length;
  const parts = [
    "the company's status, age and filings",
    "its ownership chain",
    `${officers} active ${officers === 1 ? "officer" : "officers"} and their other appointments`,
    `its significant filings in the last ${report.timeline.months} months`,
  ];
  if (report.sanctions.checked) parts.push(`${report.sanctions.names_checked} names against the UK Sanctions List`);
  return `No red flags. We checked ${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}.`;
}
