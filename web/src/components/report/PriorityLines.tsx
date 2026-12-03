import { STATUS } from "./checkStatus";
import { NOT_COVERED, priorities } from "@/lib/priorities";
import type { Report } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Five always-visible lines under the score: the worst result for each main question and one
 * fact. The whole line links to its section. */
export function PriorityLines({ report }: { report: Report }) {
  return (
    <div className="w-full space-y-2" data-priorities>
      <ul className="-mx-2 space-y-0.5" aria-label="Main questions">
        {priorities(report).map((p) => {
          const { Icon, label, className } = STATUS[p.status];
          return (
            <li key={p.id} data-priority={p.id}>
              <a href={`#${p.section}`}
                className="flex items-start gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-tint/50">
                <Icon aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0", className)} />
                <span className="min-w-0">
                  <span className="sr-only">{label}: </span>
                  <span className="font-semibold text-foreground">{p.label}</span>
                  <span className="block text-[13px] text-muted-foreground">{p.detail}</span>
                  <span className="sr-only"> (go to section)</span>
                </span>
              </a>
            </li>
          );
        })}
      </ul>
      <p className="text-[13px] text-muted-foreground" data-not-covered>{NOT_COVERED}</p>
    </div>
  );
}
