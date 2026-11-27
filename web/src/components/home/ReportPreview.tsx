import { ArrowRight, CircleCheck, ShieldCheck } from "lucide-react";

/** A static picture of a Low risk result. It never calls the API. */
export const PREVIEW_CHECKS = [
  "Active for 79 years, filings up to date",
  "Ownership ends at a listed company",
  "No unusual patterns in directors",
  "No UK sanctions matches",
];

export function ReportPreview() {
  return (
    <figure aria-label="Example of a report"
      className="animate-in fade-in-0 slide-in-from-bottom-3 rounded-2xl border bg-card p-5 shadow-lg shadow-slate-200/60 duration-700 fill-mode-both">
      <figcaption className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        What you get <span className="rounded-full bg-muted px-2 py-0.5 normal-case tracking-normal">Example</span>
      </figcaption>
      <div className="mt-3 flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-foreground">TESCO PLC</p>
          <p className="text-xs text-muted-foreground">00445790 · Active</p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-low px-3 py-1 text-sm font-semibold text-white">
          <ShieldCheck aria-hidden="true" className="size-4" /> Low risk
        </span>
      </div>
      <div className="mt-4 rounded-xl border border-low-border bg-low-soft p-3 text-low-text">
        <p className="text-[11px] font-semibold uppercase tracking-wide">Suggested next step</p>
        <p className="mt-0.5 flex items-center gap-1.5 font-semibold"><ArrowRight aria-hidden="true" className="size-4" />Standard checks look sufficient.</p>
      </div>
      <ul className="mt-4 space-y-2.5 text-sm text-foreground">
        {PREVIEW_CHECKS.map((c) => (
          <li key={c} className="flex items-center gap-2.5">
            <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-low" />
            <span><span className="sr-only">Pass: </span>{c}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
