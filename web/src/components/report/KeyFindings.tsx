import { CircleAlert, CircleCheck, CircleMinus, CircleX } from "lucide-react";

import { Reveal } from "./Reveal";
import { Term } from "./Term";
import { type CheckStatus, keyFindings } from "@/lib/findings";
import type { Report } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS: Record<CheckStatus, { Icon: typeof CircleCheck; label: string; className: string; card: string }> = {
  pass: { Icon: CircleCheck, label: "Pass", className: "text-low-text", card: "border-border bg-card" },
  warn: { Icon: CircleAlert, label: "Warning", className: "text-medium-text", card: "border-medium-border bg-medium-soft" },
  fail: { Icon: CircleX, label: "Fail", className: "text-high-text", card: "border-high-border bg-high-soft" },
  na: { Icon: CircleMinus, label: "Not applicable", className: "text-muted-foreground", card: "border-border bg-muted/40" },
};

export function KeyFindings({ report }: { report: Report }) {
  const findings = keyFindings(report);
  const counts = (s: CheckStatus) => findings.filter((f) => f.status === s).length;
  return (
    <Reveal delay={0.05}>
      <section aria-labelledby="findings-title" className="mt-6 rounded-2xl border bg-card p-6 shadow-sm print:shadow-none">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="findings-title" className="text-lg font-semibold text-foreground">Key findings</h2>
          <p className="text-sm text-muted-foreground">
            {counts("pass")} passed · {counts("warn")} {counts("warn") === 1 ? "warning" : "warnings"} · {counts("fail")} failed
            {counts("na") > 0 && ` · ${counts("na")} not applicable`}
          </p>
        </div>
        {/* A list on phones, a grid of cards on wider screens */}
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {findings.map((f) => {
            const { Icon, label, className, card } = STATUS[f.status];
            return (
              <li key={f.id} className={cn("relative rounded-xl border print:break-inside-avoid", card)}>
                <a href={`#${f.section}`} className="flex h-full items-start gap-3 rounded-xl p-3 pr-9 hover:bg-muted/60">
                  <Icon aria-hidden="true" className={cn("mt-0.5 size-5 shrink-0", className)} />
                  <span className="flex-1">
                    <span className="sr-only">{label}: </span>
                    <span className="flex flex-wrap items-center gap-x-2">
                      <span className="font-medium text-foreground">{f.label}</span>
                      <span className={cn("text-xs font-semibold", className)} aria-hidden="true">{label}</span>
                    </span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">{f.detail}</span>
                  </span>
                </a>
                {f.term && <span className="absolute right-2 top-3"><Term id={f.term}><span className="sr-only">{f.label}</span></Term></span>}
              </li>
            );
          })}
        </ul>
      </section>
    </Reveal>
  );
}
