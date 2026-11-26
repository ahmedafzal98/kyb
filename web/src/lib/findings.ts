import { formatAge, plainWording, sentenceCase, words } from "./format";
import { headline } from "./headlines";
import type { GlossaryKey } from "./glossary";
import type { Flag, Report } from "./types";

export type CheckStatus = "pass" | "warn" | "fail" | "na";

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

/** One check per line. Each line looks at the flags about it; no flags means it passed. */
export function keyFindings(report: Report): Finding[] {
  const flags = report.red_flags;
  const about = (...codes: string[]) => flags.filter((f) => codes.includes(f.code) && f.severity !== "info");
  const line = (id: string, label: string, section: Finding["section"], codes: string[], passText: string,
    term?: GlossaryKey): Finding => {
    const found = about(...codes);
    return { id, label, section, term, status: statusOf(found),
      detail: plainWording(found.length ? found.map(headline).join("; ") : passText) };
  };
  const c = report.company;
  const active = ["active", "open", "registered"].includes(c.company_status);

  const findings: Finding[] = [
    { id: "status", label: "Company status", section: "summary",
      status: active ? (about("STATUS_UNKNOWN").length ? "warn" : "pass") : "fail",
      detail: active ? "Active" : `${sentenceCase(words(c.company_status)) || "Unknown"}${c.dissolution ? `. ${c.dissolution.description}` : ""}` },
    line("insolvency", "Insolvency", "summary", ["INSOLVENCY_HISTORY"], "No insolvency on record"),
    line("age", "Age", "summary", ["YOUNG_COMPANY"], c.age_months === null ? "Not known" : `${formatAge(c.age_months)} old`),
    line("filings", "Filings", "summary", ["OVERDUE_FILINGS"], "Accounts and confirmation statement up to date", "confirmationStatement"),
    line("address", "Registered address", "summary", ["ADDRESS_ISSUE"], "No problems reported"),
    line("activity", "Business activity", "summary", ["HIGH_RISK_ACTIVITY", "REGULATED_SIC", "CASH_INTENSIVE_ACTIVITY"],
      "No higher-risk activity listed", "sic"),
    line("ownership", "Ownership identified", "ownership",
      ["NO_PSC_UNEXPLAINED", "CIRCULAR_OWNERSHIP", "UK_PSC_NO_NUMBER", "JURISDICTION_UNCLEAR", "PSC_NAME_MISMATCH",
        "OWNER_NOT_FOUND", "PARENT_NOT_ACTIVE"], report.ownership_summary.replace(/\.$/, ""), "psc"),
    line("overseas", "Overseas or secrecy-jurisdiction owners", "ownership",
      ["HIGH_RISK_JURISDICTION_PSC", "NON_UK_PSC"], "All owners are in the UK, or none are companies", "secrecyJurisdiction"),
    line("directors", "Directors' history", "people",
      ["NOMINEE_DIRECTOR_PATTERN", "MANY_DIRECTORSHIPS", "MANY_NEW_APPOINTMENTS", "CORPORATE_DIRECTOR", "IDV_INCOMPLETE",
        "ALL_DIRECTORS_OVERSEAS"], "No unusual patterns in the directors' other appointments"),
    line("changes", "Recent changes", "timeline", ["RAPID_CHANGES"],
      `No unusual run of changes in the last ${report.timeline.months} months`),
  ];
  const sanctions = line("sanctions", "UK Sanctions List", "sanctions", ["SANCTIONS_MATCH", "SANCTIONS_POSSIBLE_MATCH"],
    `No matches among ${report.sanctions.names_checked} names checked`);
  if (!report.sanctions.checked) {
    sanctions.status = "warn";
    sanctions.detail = "Not checked: there is no local copy of the list";
  }
  findings.push(sanctions);
  // A company that has ended has no filings due: "up to date" would be misleading
  const filings = findings.find((f) => f.id === "filings")!;
  if (!active && filings.status === "pass") {
    filings.status = "na";
    filings.detail = `No filings are due: the company is ${words(c.company_status) || "not active"}`;
  }
  return findings;
}
