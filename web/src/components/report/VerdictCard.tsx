import { ArrowRight, OctagonX } from "lucide-react";
import type { CSSProperties } from "react";

import { KeyFindings } from "./KeyFindings";
import { PriorityLines } from "./PriorityLines";
import { RiskBadge } from "./RiskBadge";
import { ScoreGauge } from "./ScoreGauge";
import { Term } from "./Term";
import { checkedLine, hardStopText, plainWording } from "@/lib/format";
import type { Report } from "@/lib/types";
import { NEXT_STEP, hardStops, verdict } from "@/lib/verdict";
import { cn } from "@/lib/utils";

const TONE = {
  low: "border-low-border bg-low-soft text-low-text",
  medium: "border-medium-border bg-medium-soft text-medium-text",
  high: "border-high-border bg-high-soft text-high-text",
  stop_inactive: "border-high-border bg-high-soft text-high-text",
  stop_sanctions: "border-high-border bg-high-soft text-high-text",
} as const;

/** The verdict: the score and the five main questions on the left; the next step, the explanation and every check on
 * the right. The company's name is in the header band above. It fades in as the page opens. */
export function VerdictCard({ report }: { report: Report }) {
  const c = report.company;
  const stops = hardStops(report);
  const v = verdict(report);
  const mainStop = stops.find((f) => f.code === "SANCTIONS_MATCH") ?? stops[0];
  return (
    <section id="verdict" aria-label="Verdict" style={{ "--delay": "0.1s" } as CSSProperties}
      className="fade-up rounded-[18px] border bg-card p-5 sm:p-7 print:rounded-none print:border-0 print:p-0">
      <div className="flex flex-wrap gap-7">
        <div className="flex min-w-0 flex-[1_1_280px] flex-col items-start gap-3 sm:max-w-[300px]">
          <ScoreGauge score={report.risk.score} level={report.risk.level} hardStop={stops.length > 0} />
          {/* Under the score, so the two columns end at similar heights; stacked on phones */}
          <PriorityLines report={report} />
        </div>
        <div className="min-w-0 flex-[999_1_420px] space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <RiskBadge level={report.risk.level} size="sm" />
            {/* Printed, the same line is in the page heading at the top of page one */}
            <span className="text-sm text-muted-foreground print:hidden" data-checked-on>{checkedLine(report)}</span>
          </div>
          {mainStop && (
            <p className="flex items-start gap-2 text-lg font-semibold text-high-text">
              <OctagonX aria-hidden="true" className="mt-1 size-5 shrink-0" />
              <span>{hardStopText(mainStop, c)} <Term id="hardStop"><span className="sr-only">Hard stop</span></Term></span>
            </p>
          )}
          <div className={cn("rounded-xl border px-4 py-3.5", TONE[v])}>
            <p className="text-xs font-bold uppercase tracking-[0.06em]">Suggested next step</p>
            <p className="mt-1 flex items-start gap-2 text-lg font-bold">
              <ArrowRight aria-hidden="true" className="mt-1 size-5 shrink-0" />
              {NEXT_STEP[v]}
            </p>
            <p className="mt-2 text-xs opacity-90">A suggestion from public data, not legal or compliance advice. The decision is yours.</p>
          </div>
          <p className="text-base leading-relaxed text-foreground">{plainWording(report.risk.explanation)}</p>
          <KeyFindings report={report} />
        </div>
      </div>
    </section>
  );
}
