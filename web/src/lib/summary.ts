import { keyFindings } from "./findings";
import { formatDate, formatDateTime, formatTimeRange, hardStopText, plainWording } from "./format";
import type { Report } from "./types";
import { NEXT_STEP, hardStops, verdict } from "./verdict";

export const DISCLAIMER =
  "This report is based on public data from Companies House, which does not verify what companies file, " +
  "and on the UK Sanctions List. It is not legal or compliance advice.";

const STATUS_WORD = { pass: "Pass", warn: "Warning", fail: "Fail", na: "Not applicable" } as const;

/** A plain-text summary to paste into a case file or an email. */
export function summaryText(report: Report): string {
  const c = report.company;
  const stop = hardStops(report).find((f) => f.code === "SANCTIONS_MATCH") ?? hardStops(report)[0];
  const d = report.data_source;
  const lines = [
    `Company check: ${c.company_name} (company number ${c.company_number})`,
    ...(report.business ? [`What it does: ${report.business.sentence} (${report.business.source_note})`] : []),
    `Risk: ${report.risk.level} (score ${report.risk.score} of 100; bands 0-24 Low, 25-49 Medium, 50+ High)`,
    ...(stop ? [hardStopText(stop, c)] : []),
    `Suggested next step: ${NEXT_STEP[verdict(report)]}`,
    `Explanation: ${plainWording(report.risk.explanation)}`,
    "",
    "Key findings:",
    ...keyFindings(report).map((f) => `- ${STATUS_WORD[f.status]}: ${f.label}: ${f.detail}`),
    "",
    `Report made: ${formatDateTime(report.generated_at)}`,
    `Data source: Companies House (fetched ${formatTimeRange(d?.oldest_fetched_at, d?.newest_fetched_at)})` +
      (report.sanctions.checked ? ` and the UK Sanctions List (published ${formatDate(report.sanctions.list_published_on)})` : ""),
    "",
    DISCLAIMER,
  ];
  return lines.join("\n");
}
