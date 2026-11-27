"use client";

import { useEffect, useState } from "react";

import { ReportActions } from "./ReportActions";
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

export const SECTIONS = [
  ["verdict", "Overview"], ["flags", "Red flags"], ["summary", "Company"], ["ownership", "Ownership"],
  ["people", "People"], ["timeline", "Timeline"], ["sanctions", "Sanctions"],
] as const;

/** The company header band at the top of the report: name, chips, actions and section
 * tabs. It stays at the top of the screen while the report scrolls. */
export function StickyHeader({ name, number, status, type, level, flags, summary, refreshHref, ended, generatedAt }: {
  name: string; number: string; status: string; type: string; level: Level; flags: number; ended?: string | null;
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

  return (
    <div className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/85 print:static print:border-0">
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
        <div className="flex items-start gap-3 pt-4 md:pt-5">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl" title={name}>
              <span className="sm:hidden print:hidden" aria-hidden="true">{middleTruncate(name, 26)}</span>
              <span className="sr-only sm:not-sr-only print:not-sr-only">{name}</span>
            </h1>
            {/* Print and PDF only: what, which and when, at the top of page one */}
            <p className="mt-1 hidden text-sm text-foreground print:block" data-print-heading>
              Company number {number}{generatedAt && ` · Report made ${generatedAt}`}
            </p>
            <div className="mt-2 hidden flex-wrap items-center gap-2 text-sm md:flex print:hidden">
              <span className="text-muted-foreground">Company number {number}</span>
              <StatusChip status={status} />
              {ended && <span className="text-muted-foreground">{ended}</span>}
              <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground">{type}</span>
              <RiskBadge level={level} size="sm" />
            </div>
          </div>
          <span className="pt-0.5 md:hidden"><RiskBadge level={level} size="sm" short /></span>
          <ReportActions summary={summary} refreshHref={refreshHref} />
        </div>
        <nav aria-label="Report sections" className="-mx-4 mt-3 overflow-x-auto px-4 print:hidden sm:-mx-6 sm:px-6">
          <ul className="flex gap-1">
            {SECTIONS.map(([id, label]) => (
              <li key={id} className="shrink-0">
                <a
                  href={`#${id}`}
                  aria-current={active === id ? "true" : undefined}
                  className={cn("flex min-h-11 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-sm font-medium",
                    active === id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
                >
                  {label}
                  {id === "flags" && flags > 0 && (
                    <span className="rounded-full bg-high-soft px-1.5 text-xs font-semibold text-high-text">
                      {flags}<span className="sr-only"> red flags</span>
                    </span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}
