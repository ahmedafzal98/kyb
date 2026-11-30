"use client";

import { CircleAlert, CircleCheck, CircleMinus, CircleX } from "lucide-react";
import { useState } from "react";

import { Term } from "./Term";
import { type CheckStatus, type Finding, keyFindings } from "@/lib/findings";
import type { Report } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS: Record<CheckStatus, { Icon: typeof CircleCheck; label: string; className: string }> = {
  pass: { Icon: CircleCheck, label: "Pass", className: "text-low-text" },
  warn: { Icon: CircleAlert, label: "Warning", className: "text-medium-text" },
  fail: { Icon: CircleX, label: "Fail", className: "text-high-text" },
  na: { Icon: CircleMinus, label: "Not applicable", className: "text-muted-foreground" },
};

/** The check to show first: the first failure, else the first warning, else the first check. */
export function firstToShow(findings: Finding[]): number {
  const at = (s: CheckStatus) => findings.findIndex((f) => f.status === s);
  return Math.max(at("fail") >= 0 ? at("fail") : at("warn"), 0);
}

/** Every check as a chip; the chosen one's finding below it, with a link to its section.
 * Printing shows every finding instead. */
export function KeyFindings({ report }: { report: Report }) {
  const findings = keyFindings(report);
  const [picked, setPicked] = useState(() => firstToShow(findings));
  const count = (s: CheckStatus) => findings.filter((f) => f.status === s).length;
  const current = findings[picked] ?? findings[0];
  const warnings = count("warn");
  return (
    <section aria-labelledby="findings-title" data-findings>
      <h2 id="findings-title" className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">Key findings</h2>
      <p className="mt-1 text-sm font-semibold text-foreground">
        {findings.length} checks: <span className="text-low-text">{count("pass")} passed</span>
        {" · "}<span className="text-medium-text">{warnings} {warnings === 1 ? "warning" : "warnings"}</span>
        {" · "}<span className="text-high-text">{count("fail")} failed</span>
        {count("na") > 0 && ` · ${count("na")} not applicable`}
        <span className="font-normal text-muted-foreground print:hidden">. Choose one to see what we found.</span>
      </p>
      <ul className="mt-2 flex flex-wrap gap-1.5 print:hidden" aria-label="Checks">
        {findings.map((f, i) => {
          const { Icon, label, className } = STATUS[f.status];
          const on = i === picked;
          return (
            <li key={f.id}>
              <button type="button" aria-pressed={on} onClick={() => setPicked(i)} data-check={f.id}
                className={cn("press inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold text-foreground transition-colors",
                  on ? "border-midnight bg-secondary" : "border-border bg-card hover:border-tint-strong hover:bg-tint/50")}>
                <Icon aria-hidden="true" className={cn("size-4 shrink-0", className)} />
                <span className="sr-only">{label}: </span>{f.label}
              </button>
            </li>
          );
        })}
      </ul>
      {current && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-[#f8fafd] px-3.5 py-3 print:hidden"
          aria-live="polite" data-finding-detail>
          <p className="min-w-0 text-foreground">
            <span className="font-bold">{current.label}:</span> {current.detail}
            {current.term && <> <Term id={current.term}><span className="sr-only">{current.label}</span></Term></>}
          </p>
          <a href={`#${current.section}`} aria-label={`Go to section: ${current.label}`} className="link arrow-link text-sm font-semibold">
            Go to section <span className="arrow" aria-hidden="true">→</span>
          </a>
        </div>
      )}
      {/* Printing and "Save as PDF": every finding, as a list (hidden on screen and from screen readers) */}
      <ul className="mt-2 hidden space-y-1 text-sm print:block" aria-hidden="true" data-print-findings>
        {findings.map((f) => (
          <li key={f.id}><span className="font-semibold">{STATUS[f.status].label}</span> · {f.label}: {f.detail}</li>
        ))}
      </ul>
    </section>
  );
}
