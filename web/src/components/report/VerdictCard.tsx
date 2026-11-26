import { ArrowRight, OctagonX } from "lucide-react";

import { StatusBadge } from "@/components/Badges";
import { Reveal } from "./Reveal";
import { RiskBadge } from "./RiskBadge";
import { ScoreGauge } from "./ScoreGauge";
import { Term } from "./Term";
import { ceasedLabel, formatDate, hardStopText, plainWording } from "@/lib/format";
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

export function VerdictCard({ report }: { report: Report }) {
  const c = report.company;
  const stops = hardStops(report);
  const v = verdict(report);
  const mainStop = stops.find((f) => f.code === "SANCTIONS_MATCH") ?? stops[0];
  return (
    <Reveal>
      <section id="verdict" aria-labelledby="verdict-title" className="rounded-2xl border bg-card p-6 shadow-sm sm:p-8 print:shadow-none">
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <span>Company number {c.company_number}</span>
          <StatusBadge status={c.company_status} />
          {c.date_of_cessation && <span>{ceasedLabel(c.company_status)} {formatDate(c.date_of_cessation)}</span>}
        </div>
        <h1 id="verdict-title" className="mt-2 text-3xl font-bold tracking-tight text-foreground">{c.company_name}</h1>

        <div className="mt-6 grid gap-8 md:grid-cols-[1fr_auto] md:items-center">
          <div className="space-y-4">
            <RiskBadge level={report.risk.level} />
            {mainStop && (
              <p className="flex items-start gap-2 text-lg font-semibold text-high-text">
                <OctagonX aria-hidden="true" className="mt-1 size-5 shrink-0" />
                <span>{hardStopText(mainStop, c)} <Term id="hardStop"><span className="sr-only">Hard stop</span></Term></span>
              </p>
            )}
            <div className={cn("rounded-xl border p-4", TONE[v])}>
              <p className="text-sm font-semibold uppercase tracking-wide">Suggested next step</p>
              <p className="mt-1 flex items-start gap-2 text-lg font-medium">
                <ArrowRight aria-hidden="true" className="mt-1 size-5 shrink-0" />
                {NEXT_STEP[v]}
              </p>
              <p className="mt-2 text-xs opacity-90">A suggestion from public data, not legal or compliance advice. The decision is yours.</p>
            </div>
            <p className="text-base leading-relaxed text-foreground">{plainWording(report.risk.explanation)}</p>
          </div>
          <ScoreGauge score={report.risk.score} level={report.risk.level} hardStop={stops.length > 0} />
        </div>
      </section>
    </Reveal>
  );
}
