import { type CheckStatus, type Finding, keyFindings } from "./findings";
import type { Report } from "./types";

/** The five questions a reviewer asks first, each answered from the key findings. */
const PRIORITIES: { id: string; label: string; section: Finding["section"]; checks: string[] }[] = [
  { id: "real", label: "Real and active", section: "summary", checks: ["status", "age", "address", "activity"] },
  { id: "owners", label: "Who owns it", section: "ownership", checks: ["ownership", "overseas"] },
  { id: "sanctions", label: "Sanctions", section: "sanctions", checks: ["sanctions"] },
  { id: "people", label: "Who runs it", section: "people", checks: ["directors", "disqualified"] },
  { id: "money", label: "Money trouble", section: "summary", checks: ["insolvency", "filings"] },
];

export const NOT_COVERED = "Not covered: PEP and adverse media. Check these separately.";

export interface Priority {
  id: string;
  label: string;
  section: Finding["section"];
  status: CheckStatus;
  detail: string;
}

// Worst first; "not applicable" only when nothing else applies
const RANK: CheckStatus[] = ["fail", "warn", "pass", "na"];

/** Each line: the worst result of its checks, and that check's short fact. */
export function priorities(report: Report): Priority[] {
  const findings = keyFindings(report);
  return PRIORITIES.map(({ checks, ...p }) => {
    const related = checks.map((id) => findings.find((f) => f.id === id)).filter((f): f is Finding => !!f);
    const worst = RANK.find((s) => related.some((f) => f.status === s)) ?? "na";
    const shown = related.find((f) => f.status === worst);
    return { ...p, status: worst, detail: shown?.detail ?? "Not checked" };
  });
}
