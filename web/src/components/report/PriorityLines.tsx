import { STATUS } from "./checkStatus";
import { NOT_COVERED, priorities } from "@/lib/priorities";
import type { Report } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Five always-visible lines: the worst result for each main question, one fact, and a link. */
export function PriorityLines({ report }: { report: Report }) {
  return (
    <div className="space-y-2" data-priorities>
      <ul className="space-y-1.5" aria-label="Main questions">
        {priorities(report).map((p) => {
          const { Icon, label, className } = STATUS[p.status];
          return (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1" data-priority={p.id}>
              <p className="flex min-w-0 items-start gap-2 text-foreground">
                <Icon aria-hidden="true" className={cn("mt-1 size-4 shrink-0", className)} />
                <span><span className="sr-only">{label}: </span><span className="font-bold">{p.label}:</span> {p.detail}</span>
              </p>
              <a href={`#${p.section}`} aria-label={`Go to section: ${p.label}`} className="link arrow-link text-sm font-semibold print:hidden">
                Go to section <span className="arrow" aria-hidden="true">→</span>
              </a>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-muted-foreground" data-not-covered>{NOT_COVERED}</p>
    </div>
  );
}
