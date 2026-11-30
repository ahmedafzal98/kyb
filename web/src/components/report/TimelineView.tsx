"use client";

import {
  ArrowLeftRight, BadgeMinus, BadgePlus, CalendarCheck, FileText, MapPin, PenLine, UserMinus, UserPlus,
} from "lucide-react";

import { useState, type CSSProperties } from "react";

import { InView } from "./InView";
import { formatDate } from "@/lib/format";
import { GROUP_LABEL, eventGroup, eventText } from "@/lib/timeline";
import type { Report, TimelineEvent } from "@/lib/types";
import { cn } from "@/lib/utils";

/** "2026-07" -> "Jul 2026" */
export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  // "Sep", as formatDate writes it (some browsers say "Sept")
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" })
    .replace("Sept", "Sep");
}

/** The months the timeline covers, oldest first, ending with the month the report was made. */
export function monthsCovered(generatedAt: string, months: number): string[] {
  const end = new Date(generatedAt);
  const y = end.getUTCFullYear(), m = end.getUTCMonth();
  return Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(y, m - (months - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

const monthOf = (e: TimelineEvent) => e.date.slice(0, 7);

/** A strip of the months, darker where more changed. Decorative: the month buttons below
 * say the same in words. Theme blues, not risk colours: a change is not a risk by itself. */
function MonthStrip({ months, counts, picked }: { months: string[]; counts: Map<string, number>; picked: string | null }) {
  return (
    <InView className="heat print:hidden" aria-hidden="true">
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}>
        {months.map((key, i) => {
          const n = counts.get(key) ?? 0;
          return (
            <span key={key} data-month={key} data-changes={n} style={{ "--i": i } as CSSProperties}
              className={cn("heat-cell h-8 rounded-md border-2 sm:h-10",
                n === 0 ? "bg-secondary" : n === 1 ? "bg-tint-strong" : "bg-signal",
                picked === key ? "border-midnight" : "border-transparent")} />
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-muted-foreground">
        <span>{monthLabel(months[0])}</span><span>{monthLabel(months[months.length - 1])}</span>
      </div>
    </InView>
  );
}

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
  const covered = monthsCovered(report.generated_at, months);
  const counts = new Map<string, number>();
  for (const e of events) counts.set(monthOf(e), (counts.get(monthOf(e)) ?? 0) + 1);
  const busy = [...counts.keys()].sort().reverse();
  return (
    <TimelineList events={events} capped={capped} covered={covered} counts={counts} busy={busy} />
  );
}

function TimelineList({ events, capped, covered, counts, busy }: {
  events: TimelineEvent[]; capped: boolean; covered: string[]; counts: Map<string, number>; busy: string[];
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const chip = (on: boolean) => cn("press inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold text-foreground",
    on ? "border-midnight bg-secondary" : "border-border bg-card hover:border-tint-strong hover:bg-tint/50");
  return (
    <>
      <MonthStrip months={covered} counts={counts} picked={picked} />
      <div className="mt-4 print:hidden" role="group" aria-label="Show the changes in one month">
        <ul className="flex flex-wrap gap-1.5">
          <li>
            <button type="button" aria-pressed={picked === null} onClick={() => setPicked(null)} className={chip(picked === null)}>
              All changes ({events.length})
            </button>
          </li>
          {busy.map((key) => (
            <li key={key}>
              <button type="button" aria-pressed={picked === key} onClick={() => setPicked(key)} className={chip(picked === key)}>
                {monthLabel(key)} <span className="font-normal text-muted-foreground">· {counts.get(key)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <ol className="relative ml-4 mt-5 border-l-2 border-border" aria-live="polite">
        {events.map((e, i) => {
          const Icon = ICON[e.kind] ?? FileText;
          const shown = picked === null || monthOf(e) === picked;
          return (
            <li key={i} className={cn("relative mb-5 ml-7 last:mb-0 print:break-inside-avoid", !shown && "hidden print:block")}
              data-month={monthOf(e)}>
              <span aria-hidden="true"
                className="absolute -left-[2.6rem] top-0 flex size-8 items-center justify-center rounded-full border-2 border-background bg-accent text-accent-foreground">
                <Icon className="size-4" />
              </span>
              <div className="rounded-xl border bg-[#f8fafd] p-3">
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
                  <a key={j} href={link} target="_blank" rel="noopener noreferrer" className="link arrow-link mr-3 mt-1 inline-block text-sm font-semibold">
                    View the filing{all.length > 1 ? ` ${j + 1}` : ""}<span className="sr-only"> on Companies House (opens in a new tab)</span>
                    {" "}<span className="arrow" aria-hidden="true">→</span>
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
