import { companyTypeName } from "./companyType";
import { formatAge, formatDate, isLimitedPartnership, statusLabel, statusPhrase } from "./format";
import { companyNumberSanctions } from "./headlines";
import type { GlossaryKey } from "./glossary";
import type { Flag, Report } from "./types";

export type CheckStatus = "pass" | "warn" | "fail" | "na";

/** Cards show one short line: the long explanation is in the report's sections. */
export const MAX_DETAIL = 60;

export interface Finding {
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
  section: "flags" | "summary" | "ownership" | "people" | "timeline" | "sanctions";
  term?: GlossaryKey;
}

function statusOf(flags: Flag[]): CheckStatus {
  if (flags.some((f) => f.severity === "hard_stop" || f.severity === "high")) return "fail";
  if (flags.some((f) => f.severity === "medium" || f.severity === "low")) return "warn";
  return "pass";
}

function values(flag: Flag): Record<string, unknown>[] {
  return flag.evidence.map((e) => (typeof e.value === "object" && e.value ? e.value as Record<string, unknown> : {}));
}

function countText(n: number, one: string, many: string) {
  return n === 1 ? `1 ${one}` : `${n} ${many}`;
}

function placesOf(f: Flag): string {
  const list = [...new Set(values(f).map((v) => String(v.jurisdiction ?? "")))].filter(Boolean);
  return list.join(" and ");
}

/** "Owner lives in Russia", "1 company in Belize", "Owner governed by law in Iran" */
function ownerShort(f: Flag, fallback: string): string {
  const all = new Set(values(f).map((v) => String(v.owner_kind ?? "company")));
  const n = f.evidence.length;
  const where = placesOf(f) || fallback;
  if (all.size > 1) return `${countText(n, "owner", "owners")} linked to ${where}`;
  const kind = [...all][0];
  if (kind === "person") return n === 1 ? `Owner lives in ${where}` : `${n} owners live in ${where}`;
  if (kind === "legal_person") return n === 1 ? `Owner governed by law in ${where}` : `${n} owners governed by law in ${where}`;
  return `${countText(n, "company", "companies")} in ${where}`;
}

const LLP_ROLE = /^(corporate-)?llp-/;

/** Short words for each flag, for the key findings cards. */
const SHORT: Record<string, (f: Flag) => string> = {
  INSOLVENCY_HISTORY: () => "Insolvency on record",
  YOUNG_COMPANY: (f) => f.reason.replace(/^Company is /, "") + ": a new company",
  OVERDUE_FILINGS: (f) => {
    const fields = f.evidence.map((e) => e.field).join(" ");
    const accounts = /accounts/.test(fields.replace("confirmation_statement", ""));
    const statement = /confirmation_statement/.test(fields);
    return accounts && statement ? "Accounts and confirmation statement overdue" : accounts ? "Accounts overdue" : "Confirmation statement overdue";
  },
  ADDRESS_ISSUE: (f) => {
    const fields = f.evidence.map((e) => e.field);
    if (fields.includes("registered_office_address")) return "Moved to the Companies House default address";
    return fields.includes("undeliverable_registered_office_address") ? "Cannot receive post" : "Address in dispute";
  },
  HIGH_RISK_ACTIVITY: () => "A higher-risk activity is listed",
  REGULATED_SIC: () => "A financial services activity is listed",
  CASH_INTENSIVE_ACTIVITY: () => "A cash-intensive activity is listed",
  NO_PSC_UNEXPLAINED: () => "No owner, statement or exemption on record",
  CIRCULAR_OWNERSHIP: (f) => (f.severity === "low" ? "Has a loop, but a real owner was found" : "Ownership loops back on itself"),
  UK_PSC_NO_NUMBER: () => "A UK owner has no company number",
  JURISDICTION_UNCLEAR: () => "An owner's country is unclear",
  PSC_NAME_MISMATCH: () => "An owner's name and number do not match",
  OWNER_NOT_FOUND: () => "An owner's company number was not found",
  PARENT_NOT_ACTIVE: () => "A parent company is not active",
  HIGH_RISK_JURISDICTION_PSC: (f) => ownerShort(f, "a secrecy jurisdiction"),
  NON_UK_PSC: (f) => ownerShort(f, "another country"),
  OWNER_LIVES_OVERSEAS: (f) => ownerShort(f, "another country"),
  NOMINEE_DIRECTOR_PATTERN: () => "Many short, dissolved appointments",
  MANY_DIRECTORSHIPS: (f) => values(f).every((v) => LLP_ROLE.test(String(v.role ?? "")))
    ? "A member has many other companies" : "A director has many other companies",
  MANY_NEW_APPOINTMENTS: () => "Many new appointments in 12 months",
  CORPORATE_DIRECTOR: () => "An officer is a company",
  IDV_INCOMPLETE: () => "Identity verification overdue",
  DIRECTOR_LIVES_HIGH_RISK: (f) => {
    const who = values(f).every((v) => LLP_ROLE.test(String(v.role ?? ""))) ? "member" : "director";
    const n = f.evidence.length;
    return n === 1 ? `A ${who} lives in ${placesOf(f)}` : `${n} ${who}s live in ${placesOf(f)}`;
  },
  ALL_DIRECTORS_OVERSEAS: (f) => values(f).every((v) => LLP_ROLE.test(String(v.role ?? "")))
    ? "All members live outside the UK" : "All directors live outside the UK",
  RAPID_CHANGES: (f) => `${f.evidence.length} changes within 90 days`,
  SANCTIONS_MATCH: (f) => companyNumberSanctions(f)
    ? "Company number on the list: a person must confirm" : "Strong possible match: a person must confirm",
  SANCTIONS_POSSIBLE_MATCH: () => "Possible match: a person must confirm",
  DIRECTOR_DISQUALIFIED: () => "Possible match: currently disqualified",
  DIRECTOR_PREVIOUSLY_DISQUALIFIED: () => "Possible match: disqualification ended",
};

function shortLine(flags: Flag[], passText: string): string {
  if (!flags.length) return passText;
  const first = [...flags].sort((a, b) => b.points - a.points)[0];
  const text = SHORT[first.code]?.(first) ?? first.reason;
  return text.length > MAX_DETAIL ? `${text.slice(0, MAX_DETAIL - 1).trimEnd()}…` : text;
}

const DISSOLVED_HOW: Record<string, string> = {
  compulsory_strike_off: "Dissolved: struck off by Companies House",
  voluntary_strike_off: "Dissolved: struck off at its own request",
  after_liquidation: "Dissolved after liquidation",
  statutory_instrument: "Dissolved by statutory instrument",
};

/** One check per card, each with a short line. No flags means it passed. */
export function keyFindings(report: Report): Finding[] {
  const flags = report.red_flags;
  const about = (...codes: string[]) => flags.filter((f) => codes.includes(f.code) && f.severity !== "info");
  const line = (id: string, label: string, section: Finding["section"], codes: string[], passText: string,
    term?: GlossaryKey): Finding => {
    const found = about(...codes);
    return { id, label, section, term, status: statusOf(found), detail: shortLine(found, passText) };
  };
  const c = report.company;
  const active = ["active", "open", "registered"].includes(c.company_status);
  const status = c.company_status;
  const ends = new Set<string>();
  const walk = (n: Report["ownership"]) => { if (n.end) ends.add(n.end); n.children.forEach(walk); };
  walk(report.ownership);
  const llp = report.active_officers.length > 0 && report.active_officers.every((o) => LLP_ROLE.test(o.role ?? ""));
  const changeCount = report.timeline.events.length;
  const changesPass = changeCount
    ? `${countText(changeCount, "change", "changes")}, none unusual`
    : `No changes in the last ${report.timeline.months} months`;
  const ownershipPass = ends.has("exemption") ? "Ends at a listed company"
    : ends.size === 1 && ends.has("person") ? "Ends at named people"
      : `${countText(report.active_pscs.length, "owner", "owners")} on record`;

  const findings: Finding[] = [
    { id: "status", label: "Company status", section: "summary",
      status: active ? (about("STATUS_UNKNOWN").length ? "warn" : "pass") : "fail",
      detail: active ? `Active · ${companyTypeName(c.type)}`.slice(0, MAX_DETAIL)
        : DISSOLVED_HOW[c.dissolution?.kind ?? ""] ?? statusLabel(status) },
    line("insolvency", "Insolvency", "summary", ["INSOLVENCY_HISTORY"], "No insolvency on record"),
    line("age", "Age", "summary", ["YOUNG_COMPANY"],
      c.age_months === null ? "Not known" : `${formatAge(c.age_months)} old · since ${formatDate(c.date_of_creation)}`),
    line("filings", "Filings", "summary", ["OVERDUE_FILINGS"], "Accounts and confirmation statement on time", "confirmationStatement"),
    line("address", "Registered address", "summary", ["ADDRESS_ISSUE"], "No problems reported"),
    line("activity", "Business activity", "summary", ["HIGH_RISK_ACTIVITY", "REGULATED_SIC", "CASH_INTENSIVE_ACTIVITY"],
      "No higher-risk activity listed", "sic"),
    line("ownership", "Ownership identified", "ownership",
      ["NO_PSC_UNEXPLAINED", "CIRCULAR_OWNERSHIP", "UK_PSC_NO_NUMBER", "JURISDICTION_UNCLEAR", "PSC_NAME_MISMATCH",
        "OWNER_NOT_FOUND", "PARENT_NOT_ACTIVE"], ownershipPass, "psc"),
    line("overseas", "Overseas or secrecy-jurisdiction owners", "ownership",
      ["HIGH_RISK_JURISDICTION_PSC", "NON_UK_PSC", "OWNER_LIVES_OVERSEAS"], "No owners outside the UK", "secrecyJurisdiction"),
    line("directors", llp ? "Members' history" : "Directors' history", "people",
      ["NOMINEE_DIRECTOR_PATTERN", "MANY_DIRECTORSHIPS", "MANY_NEW_APPOINTMENTS", "CORPORATE_DIRECTOR", "IDV_INCOMPLETE",
        "DIRECTOR_LIVES_HIGH_RISK", "ALL_DIRECTORS_OVERSEAS"],
      isLimitedPartnership(c) && !report.active_officers.length ? "No directors: normal for a partnership" : "No unusual patterns"),
    line("changes", "Recent changes", "timeline", ["RAPID_CHANGES"], changesPass),
  ];
  // Reports saved before this check existed have no result for it, so no line either
  const register = report.disqualifications;
  if (register) {
    const disqualified = line("disqualified", "Disqualified directors", "people",
      ["DIRECTOR_DISQUALIFIED", "DIRECTOR_PREVIOUSLY_DISQUALIFIED"],
      `None found (${countText(register.people_checked, "person", "people")} checked)`);
    if (!register.checked && disqualified.status === "pass") {
      disqualified.status = "warn";
      disqualified.detail = "Not checked: the register could not be searched";
    }
    findings.splice(findings.findIndex((f) => f.id === "directors") + 1, 0, disqualified);
  }
  const sanctions = line("sanctions", "UK Sanctions List", "sanctions", ["SANCTIONS_MATCH", "SANCTIONS_POSSIBLE_MATCH"],
    `No matches (${countText(report.sanctions.names_checked, "name", "names")} checked)`);
  if (!report.sanctions.checked) {
    sanctions.status = "warn";
    sanctions.detail = "Not checked: no local copy of the list";
  }
  findings.push(sanctions);
  // A company that has ended has no filings due: "on time" would be misleading
  const filings = findings.find((f) => f.id === "filings")!;
  const pausedOverdue = flags.some((f) => f.code === "OVERDUE_FILINGS" && f.severity === "info");
  if (!active && filings.status === "pass") {
    filings.status = "na";
    filings.detail = pausedOverdue ? "Overdue: not usually filed during insolvency"
      : `None due: the company ${status ? statusPhrase(status) : "is not active"}`;
  }
  // A partnership does not have to give a business activity
  const activity = findings.find((f) => f.id === "activity")!;
  if (isLimitedPartnership(c) && !c.sic_descriptions.length && activity.status === "pass") {
    activity.status = "na";
    activity.detail = "Not required for a partnership";
  }
  return findings;
}
