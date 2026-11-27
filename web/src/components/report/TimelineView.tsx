import {
  ArrowLeftRight, BadgeMinus, BadgePlus, CalendarCheck, FileText, MapPin, PenLine, UserMinus, UserPlus,
} from "lucide-react";

import { formatDate } from "@/lib/format";
import { GROUP_LABEL, eventGroup, eventText } from "@/lib/timeline";
import type { Report } from "@/lib/types";

const ICON: Record<string, typeof UserPlus> = {
  director_appointed: UserPlus, secretary_appointed: UserPlus,
  director_left: UserMinus, secretary_left: UserMinus,
  director_replaced: ArrowLeftRight, secretary_replaced: ArrowLeftRight, officer_replaced: ArrowLeftRight,
  owner_added: BadgePlus, owner_removed: BadgeMinus, owner_replaced: ArrowLeftRight, owner_changed: FileText,
  address_changed: MapPin, name_changed: PenLine,
};

export function TimelineView({ report }: { report: Report }) {
  const { events, months, capped } = report.timeline;
  if (!events.length) {
    return (
      <div className="flex items-start gap-4 rounded-xl border bg-card p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-low-soft text-low-text" aria-hidden="true">
          <CalendarCheck className="size-5" />
        </span>
        <div>
          <p className="font-semibold text-foreground">No significant changes in the last {months} months</p>
          <p className="mt-1 text-sm text-muted-foreground">
            We look for new or departed directors and owners, a new registered address and a new company name.
            None were filed in this period, which usually means a stable company.
          </p>
        </div>
      </div>
    );
  }
  return (
    <>
      <ol className="relative ml-4 border-l-2 border-border">
        {events.map((e, i) => {
          const Icon = ICON[e.kind] ?? FileText;
          return (
            <li key={i} className="relative mb-5 ml-7 last:mb-0 print:break-inside-avoid">
              <span aria-hidden="true"
                className="absolute -left-[2.6rem] top-0 flex size-8 items-center justify-center rounded-full border-2 border-background bg-accent text-accent-foreground">
                <Icon className="size-4" />
              </span>
              <div className="rounded-xl border bg-card p-3">
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <time dateTime={e.date} className="font-semibold text-foreground">{formatDate(e.date)}</time>
                  <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                    {GROUP_LABEL[eventGroup(e)]}
                  </span>
                </p>
                <p className="mt-1 text-foreground">{eventText(e)}</p>
                <a href={e.link} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-sm text-primary underline">
                  View the filing<span className="sr-only"> on Companies House (opens in a new tab)</span>
                </a>
              </div>
            </li>
          );
        })}
      </ol>
      {capped && <p className="mt-3 text-sm text-muted-foreground">Only the most recent filings were read; older changes may be missing.</p>}
    </>
  );
}
