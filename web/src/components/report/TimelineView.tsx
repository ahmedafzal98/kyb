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

/** "Usually a stable company" is only true of an active company with nothing wrong. */
export function quietTimelineText(report: Report): string {
  const active = ["active", "open", "registered"].includes(report.company.company_status);
  const troubled = !active || report.red_flags.some((f) => f.severity === "hard_stop") ||
    report.red_flags.some((f) => f.code === "OVERDUE_FILINGS");
  return troubled ? "No changes were filed in this period." : "None were filed in this period, which usually means a stable company.";
}

export function TimelineView({ report }: { report: Report }) {
  const { events, months, capped } = report.timeline;
  const members = report.active_officers.length > 0 && report.active_officers.every((o) => /^(corporate-)?llp-/.test(o.role ?? ""));
  if (!events.length) {
    return (
      <div className="flex items-start gap-4 rounded-xl border bg-card p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-low-soft text-low-text" aria-hidden="true">
          <CalendarCheck className="size-5" />
        </span>
        <div>
          <p className="font-semibold text-foreground">No significant changes in the last {months} months</p>
          <p className="mt-1 text-sm text-muted-foreground">
            We look for new or departed {members ? "members" : "directors"} and owners, a new registered address and a new company name.
            {" "}{quietTimelineText(report)}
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
                {(e.filings ?? 1) > 1 && (
                  <p className="mt-1 text-sm text-muted-foreground">{e.filings} filings were found for this change; it is counted once.</p>
                )}
                {(e.links?.length ? e.links : [e.link]).map((link, j, all) => (
                  <a key={j} href={link} target="_blank" rel="noopener noreferrer" className="mr-3 mt-1 inline-block text-sm text-primary underline">
                    View the filing{all.length > 1 ? ` ${j + 1}` : ""}<span className="sr-only"> on Companies House (opens in a new tab)</span>
                  </a>
                ))}
              </div>
            </li>
          );
        })}
      </ol>
      {capped && <p className="mt-3 text-sm text-muted-foreground">Only the most recent filings were read; older changes may be missing.</p>}
    </>
  );
}
