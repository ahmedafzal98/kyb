import { ArrowRight, OctagonX } from "lucide-react";

import { Reveal } from "./Reveal";
import { RiskBadge } from "./RiskBadge";
import { ScoreGauge } from "./ScoreGauge";
import { Term } from "./Term";
import { formatDateTime, hardStopText, plainWording } from "@/lib/format";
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

/** The verdict. The company's name is in the header band above, so it starts with the risk. */
export function VerdictCard({ report }: { report: Report }) {
  const c = report.company;
  const stops = hardStops(report);
  const v = verdict(report);
  const mainStop = stops.find((f) => f.code === "SANCTIONS_MATCH") ?? stops[0];
  return (
    <Reveal>
      <section id="verdict" aria-label="Verdict" className="scroll-mt-48 rounded-2xl border bg-card p-6 shadow-sm sm:p-8 print:shadow-none">
        <div className="grid gap-8 md:grid-cols-[auto_1fr] md:items-start">
          <ScoreGauge score={report.risk.score} level={report.risk.level} hardStop={stops.length > 0} />
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <RiskBadge level={report.risk.level} />
              <span className="text-sm text-muted-foreground">Checked {formatDateTime(report.generated_at)}</span>
            </div>
            {mainStop && (
              <p className="flex items-start gap-2 text-lg font-semibold text-high-text">
                <OctagonX aria-hidden="true" className="mt-1 size-5 shrink-0" />
                <span>{hardStopText(mainStop, c)} <Term id="hardStop"><span className="sr-only">Hard stop</span></Term></span>
              </p>
            )}
            <div className={cn("rounded-xl border p-4", TONE[v])}>
              <p className="text-xs font-semibold uppercase tracking-wide">Suggested next step</p>
              <p className="mt-1 flex items-start gap-2 text-lg font-semibold">
                <ArrowRight aria-hidden="true" className="mt-1 size-5 shrink-0" />
                {NEXT_STEP[v]}
              </p>
              <p className="mt-2 text-xs opacity-90">A suggestion from public data, not legal or compliance advice. The decision is yours.</p>
            </div>
            <p className="text-base leading-relaxed text-foreground">{plainWording(report.risk.explanation)}</p>
          </div>
        </div>
      </section>
    </Reveal>
  );
}
