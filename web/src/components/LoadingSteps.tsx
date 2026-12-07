"use client";

import { Check, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";

import { ReportSkeleton } from "./Skeletons";
import { cn } from "@/lib/utils";

export const STEPS = [
  "Company profile",
  "Ownership chain",
  "Directors and their other companies",
  "Filing history",
  "UK Sanctions List",
];

/** Shown while the report is built. The steps move on with time to show what the work
 * involves; the report itself arrives in one piece when it is ready. */
export function LoadingSteps() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 1500);
    return () => clearInterval(timer);
  }, []);
  return (
    <div>
      <div role="status" aria-live="polite" className="rounded-2xl border bg-card p-6 shadow-sm">
        <p className="text-lg font-semibold text-foreground">Building the report…</p>
        <p className="mt-1 text-muted-foreground">A report is usually a few seconds; a first report can take up to 10 seconds. Reports seen in the last day are faster.</p>
        <ol className="mt-4 space-y-2">
          {STEPS.map((label, i) => (
            <li key={label} className={cn("flex items-center gap-2 transition-colors duration-300",
              i < step ? "text-foreground" : i === step ? "font-medium text-foreground" : "text-muted-foreground")}>
              <span aria-hidden="true" className={cn("flex size-6 items-center justify-center rounded-full transition-colors duration-300",
                i < step ? "bg-low-soft text-low-text" : i === step ? "bg-accent text-accent-foreground" : "bg-muted")}>
                {i < step ? <Check className="size-4" /> : i === step ? <LoaderCircle className="size-4 animate-spin" /> : null}
              </span>
              {label}
              {i === step && <span className="sr-only"> (in progress)</span>}
              {i < step && <span className="sr-only"> (done)</span>}
            </li>
          ))}
        </ol>
      </div>
      <ReportSkeleton />
    </div>
  );
}
