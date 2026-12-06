"use client";

import { SITE } from "@/lib/site";
import { Eye } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { CompactActions, ReportActions, WATCH_LABEL } from "./ReportActions";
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

/** In page order (Round 16): red flags, ownership, sanctions, people, changes, company facts. */
export const SECTIONS = [
  ["verdict", "Overview"], ["flags", "Red flags"], ["ownership", "Ownership"], ["sanctions", "Sanctions"],
  ["people", "People"], ["timeline", "Changes"], ["summary", "Company"],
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

/** The section tabs. The full header's are 44px tall under its name; the compact bar's fill
 * the bar, so the active underline sits on its bottom edge and the strip scrolls sideways. */
function SectionTabs({ active, countFor, compact }: { active: string; countFor: Record<string, number | null>; compact: boolean }) {
  const nav = useRef<HTMLElement>(null);
  // Keep the active tab in view when the strip scrolls sideways (phones, tablets)
  useEffect(() => {
    const strip = nav.current;
    const tab = strip?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!compact || !strip || !tab) return;
    if (tab.offsetLeft < strip.scrollLeft) strip.scrollLeft = tab.offsetLeft - 8;
    else if (tab.offsetLeft + tab.offsetWidth > strip.scrollLeft + strip.clientWidth) {
      strip.scrollLeft = tab.offsetLeft + tab.offsetWidth - strip.clientWidth + 8;
    }
  }, [active, compact]);
  return (
    <nav ref={nav} aria-label="Report sections" data-tabs={compact ? "compact" : "full"}
      className={compact ? "relative min-w-0 flex-1 self-stretch overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        : "-mx-4 mt-2 overflow-x-auto px-4 print:hidden sm:-mx-8 sm:px-8"}>
      <ul className={cn("flex", compact ? "h-full gap-0.5" : "gap-1")}>
        {SECTIONS.map(([id, label]) => (
          <li key={id} className={cn("shrink-0", compact && "h-full")}>
            <a
              href={`#${id}`}
              aria-current={active === id ? "true" : undefined}
              className={cn("flex items-center whitespace-nowrap border-b-[3px] text-sm font-semibold transition-colors",
                // Compact: tighter from 1024px, so every tab fits beside the icon buttons at 1280px
                compact ? "h-full gap-1.5 px-3 lg:px-2" : "min-h-11 gap-2 px-3",
                active === id ? "border-signal text-on-dark" : "border-transparent text-on-dark-soft hover:text-on-dark")}
            >
              {label}
              {countFor[id] != null && <Count id={id} n={countFor[id]!} />}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The company header at the top of the report, in Midnight: breadcrumb, name, chips, actions
 * and section tabs with counts. It scrolls away with the page. Once it has, a compact sticky bar
 * (56px on phones, 64px from 768px) takes over: name, risk, tabs and icon actions in one row.
 * Only one of the two is live at a time (the other is inert and hidden from screen readers).
 * Printed, the full header is plain black on white and the bar is not printed. */
export function StickyHeader({ name, number, status, type, level, counts, summary, refreshHref, ended, checked }: {
  name: string; number: string; status: string; type: string; level: Level; counts: SectionCounts; ended?: string | null;
  summary: string; refreshHref: string;
  /** "Checked on <UK time> · Sanctions list dated <date>": printed under the name */
  checked?: string;
}) {
  const [active, setActive] = useState<string>("verdict");
  const [compact, setCompact] = useState(false);
  const header = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    // Below the compact bar (64px) and a little more
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]) setActive(visible[0].target.id);
    }, { rootMargin: "-96px 0px -55% 0px" });
    for (const [id] of SECTIONS) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  // The compact bar shows once the full header has scrolled off the top
  useEffect(() => {
    const el = header.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      const e = entries[entries.length - 1];
      setCompact(!e.isIntersecting && e.boundingClientRect.bottom <= 0);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const countFor: Record<string, number | null> = {
    flags: counts.flags > 0 ? counts.flags : null, people: counts.people, timeline: counts.changes, sanctions: counts.sanctions,
  };

  return (
    <>
      <div ref={header} data-report-header
        className="on-dark relative overflow-hidden bg-midnight text-on-dark print:overflow-visible print:bg-white print:text-black">
        <div aria-hidden="true" className="hero-grid pointer-events-none absolute inset-0 print:hidden" />
        <div className="relative mx-auto max-w-[1240px] px-4 sm:px-8">
          <div className="flex items-start gap-3 pt-3 md:pt-4">
            <div className="min-w-0 flex-1">
              <p inert={compact} className="hidden text-[13px] text-on-dark-muted md:block print:hidden">
                <Link href="/" className="link">{SITE.name}</Link> / Report
              </p>
              <h1 className="fade-up text-xl font-bold tracking-[-0.02em] text-on-dark sm:text-[28px] md:mt-1 print:text-black" title={name}>
                <span className="sm:hidden print:hidden" aria-hidden="true">{middleTruncate(name, 26)}</span>
                <span className="sr-only sm:not-sr-only print:not-sr-only">{name}</span>
              </h1>
              {/* Print and PDF only: which company, when it was checked and how old the sanctions list is,
                  at the top of page one */}
              <p className="mt-1 hidden text-sm text-black print:block" data-print-heading>
                Company number {number}{checked && ` · ${checked}`}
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
            <div inert={compact} className="flex items-start gap-2 print:hidden">
              <ReportActions summary={summary} refreshHref={refreshHref} tone="dark" />
              {/* From 768px; on phones it is in the "More actions" menu. Alerts are not live yet. */}
              <a href="#watch" aria-label={WATCH_LABEL}
                className="press hidden min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-[10px] bg-signal px-4 text-sm font-semibold text-white hover:bg-signal-hover md:inline-flex">
                <Eye aria-hidden="true" className="size-4" />Watch this company
                <span aria-hidden="true" className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-tint-text">Coming soon</span>
              </a>
            </div>
          </div>
          <div inert={compact}><SectionTabs active={active} countFor={countFor} compact={false} /></div>
        </div>
      </div>

      {/* The compact bar: fixed, so showing it moves nothing on the page. The slide and fade last
          0.2s, and not at all with "reduce motion". Hidden, it is inert and not read out. */}
      <div data-compact-bar data-shown={compact}
        inert={!compact} aria-hidden={!compact}
        className={cn("on-dark fixed inset-x-0 top-0 z-30 border-b border-white/10 bg-midnight text-on-dark shadow-[0_6px_16px_rgb(11_20_51/0.25)] print:hidden",
          "transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none",
          compact ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-full opacity-0")}>
        <div className="mx-auto flex h-14 max-w-[1240px] items-center gap-2 px-4 sm:gap-3 sm:px-8 md:h-16">
          <span className="min-w-0 max-w-[6.5rem] shrink truncate font-heading text-sm font-bold sm:max-w-[11rem] md:max-w-[14rem] lg:max-w-[12rem]"
            title={name} data-compact-name>{name}</span>
          <span className="shrink-0"><RiskBadge level={level} size="sm" short /></span>
          <SectionTabs active={active} countFor={countFor} compact />
          <CompactActions summary={summary} refreshHref={refreshHref} />
        </div>
      </div>
    </>
  );
}
