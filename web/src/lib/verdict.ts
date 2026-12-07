import type { Flag, Level, Report } from "./types";

export type Verdict = "low" | "medium" | "high" | "stop_inactive" | "stop_sanctions";

/** Suggestions, not advice: worded for a person who makes the decision. */
export const NEXT_STEP: Record<Verdict, string> = {
  low: "Nothing stood out in the public data.",
  medium: "Review the points below before onboarding.",
  high: "Do not proceed without a senior review.",
  stop_inactive: "This company is not active and cannot be onboarded.",
  stop_sanctions: "Stop and escalate: a possible sanctions match needs to be confirmed by a person.",
};

export function hardStops(report: Report): Flag[] {
  return report.red_flags.filter((f) => f.severity === "hard_stop");
}

export function verdict(report: Report): Verdict {
  const stops = hardStops(report).map((f) => f.code);
  // A sanctions match is the more urgent of the two
  if (stops.includes("SANCTIONS_MATCH")) return "stop_sanctions";
  if (stops.length) return "stop_inactive";
  return ({ Low: "low", Medium: "medium", High: "high" } as const satisfies Record<Level, Verdict>)[report.risk.level];
}
