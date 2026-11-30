"use client";

import { Eye } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { ReportActions, WATCH_LABEL } from "./ReportActions";
import { RiskBadge } from "./RiskBadge";
import { StatusChip } from "@/components/StatusChip";
import type { Level } from "@/lib/types";
import { cn } from "@/lib/utils";

/** "JOHN LEWIS PARTNERSHIP TRUST LIMITED" -> "JOHN LEWIS PAR…T LIMITED" when it must be shortened. */
export function middleTruncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = Math.ceil((max - 1) * 0.6);
  return `${text.slice(0, head).trimEnd()}…${text.slice(text.length - (max - 1 - head)).trimStart()}`;
}

/** In page order: the main column, then the side column (the company's facts). */
export const SECTIONS = [
  ["verdict", "Overview"], ["flags", "Red flags"], ["ownership", "Ownership"], ["people", "People"],
  ["timeline", "Changes"], ["sanctions", "Sanctions"], ["summary", "Company"],
] as const;

export interface SectionCounts {
  /** Red flags that count towards the score (not notes) */
  flags: number;
  people: number;
  changes: number;
  /** Sanctions entries matched; null when the list was not checked */
  sanctions: number | null;
}

const COUNT_WORDS: Record<string, [string, string]> = {
  flags: ["red flag", "red flags"], people: ["person", "people"], timeline: ["change", "changes"],
  sanctions: ["possible match", "possible matches"],
};

/** A count on a section tab. Only the red flags and sanctions use risk colours. */
function Count({ id, n }: { id: string; n: number }) {
  const [one, many] = COUNT_WORDS[id];
  const tone = id === "flags" ? (n ? "bg-high-soft text-high-text" : "bg-white/12 text-on-dark")
    : id === "sanctions" ? (n ? "bg-high-soft text-high-text" : "bg-low-soft text-low-text")
      : "bg-white/12 text-on-dark";
  return (
    <span className={cn("min-w-[22px] rounded-full px-1.5 text-center text-xs font-bold", tone)} data-count>
      {n}<span className="sr-only"> {n === 1 ? one : many}</span>
    </span>
  );
}

/** The company header band at the top of the report, in Midnight: name, chips, actions and
 * section tabs with counts. It stays at the top of the screen while the report scrolls.
 * Printed, it is plain black on white. */
export function StickyHeader({ name, number, status, type, level, counts, summary, refreshHref, ended, generatedAt }: {
  name: string; number: string; status: string; type: string; level: Level; counts: SectionCounts; ended?: string | null;
  summary: string; refreshHref: string; generatedAt?: string;
}) {
  const [active, setActive] = useState<string>("verdict");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]) setActive(visible[0].target.id);
    }, { rootMargin: "-180px 0px -55% 0px" });
    for (const [id] of SECTIONS) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  const countFor: Record<string, number | null> = {
    flags: counts.flags > 0 ? counts.flags : null, people: counts.people, timeline: counts.changes, sanctions: counts.sanctions,
  };

  return (
    <div className="on-dark sticky top-0 z-30 overflow-hidden bg-midnight text-on-dark print:static print:overflow-visible print:bg-white print:text-black"
      data-report-header>
      <div aria-hidden="true" className="hero-grid pointer-events-none absolute inset-0 print:hidden" />
      <div className="relative mx-auto max-w-[1240px] px-4 sm:px-8">
        <div className="flex items-start gap-3 pt-3 md:pt-4">
          <div className="min-w-0 flex-1">
            <p className="hidden text-[13px] text-on-dark-muted md:block print:hidden">
              <Link href="/" className="link">UK Company Check</Link> / Report
            </p>
            <h1 className="fade-up text-xl font-bold tracking-[-0.02em] text-on-dark sm:text-[28px] md:mt-1 print:text-black" title={name}>
              <span className="sm:hidden print:hidden" aria-hidden="true">{middleTruncate(name, 26)}</span>
              <span className="sr-only sm:not-sr-only print:not-sr-only">{name}</span>
            </h1>
            {/* Print and PDF only: what, which and when, at the top of page one */}
            <p className="mt-1 hidden text-sm text-black print:block" data-print-heading>
              Company number {number}{generatedAt && ` · Report made ${generatedAt}`}
            </p>
            <div className="mt-2 hidden flex-wrap items-center gap-2 text-sm md:flex print:hidden">
              <span className="text-on-dark-soft">Company number {number}</span>
              <StatusChip status={status} />
              {ended && <span className="text-on-dark-soft">{ended}</span>}
              <span className="rounded-full bg-white/12 px-2.5 py-0.5 text-xs font-medium text-on-dark">{type}</span>
              <RiskBadge level={level} size="sm" />
            </div>
          </div>
          <span className="pt-0.5 md:hidden print:hidden"><RiskBadge level={level} size="sm" short /></span>
          <div className="flex items-start gap-2 print:hidden">
            <ReportActions summary={summary} refreshHref={refreshHref} tone="dark" />
            {/* From 768px; on phones it is in the "More actions" menu. Alerts are not live yet. */}
            <a href="#watch" aria-label={WATCH_LABEL}
              className="press hidden min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-[10px] bg-signal px-4 text-sm font-semibold text-white hover:bg-signal-hover md:inline-flex">
              <Eye aria-hidden="true" className="size-4" />Watch this company
              <span aria-hidden="true" className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-tint-text">Coming soon</span>
            </a>
          </div>
        </div>
        <nav aria-label="Report sections" className="-mx-4 mt-2 overflow-x-auto px-4 print:hidden sm:-mx-8 sm:px-8">
          <ul className="flex gap-1">
            {SECTIONS.map(([id, label]) => (
              <li key={id} className="shrink-0">
                <a
                  href={`#${id}`}
                  aria-current={active === id ? "true" : undefined}
                  className={cn("flex min-h-11 items-center gap-2 whitespace-nowrap border-b-[3px] px-3 text-sm font-semibold transition-colors",
                    active === id ? "border-signal text-on-dark" : "border-transparent text-on-dark-soft hover:text-on-dark")}
                >
                  {label}
                  {countFor[id] != null && <Count id={id} n={countFor[id]!} />}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}
