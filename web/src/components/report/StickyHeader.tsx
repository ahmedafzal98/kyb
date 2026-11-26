"use client";

import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";

import { ReportActions } from "./ReportActions";
import { RiskBadge } from "./RiskBadge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Level } from "@/lib/types";
import { cn } from "@/lib/utils";

export const SECTIONS = [
  ["flags", "Red flags"], ["summary", "Company"], ["ownership", "Ownership"], ["people", "People"],
  ["timeline", "Timeline"], ["sanctions", "Sanctions"],
] as const;

/** Always available section navigation. Once the verdict scrolls away, it also shows
 * the company and its risk level. */
export function StickyHeader({ name, number, level, summary, refreshHref }: {
  name: string; number: string; level: Level; summary: string; refreshHref: string;
}) {
  const [compact, setCompact] = useState(false);
  const [active, setActive] = useState<string>("flags");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const verdict = document.getElementById("verdict");
    const top = new IntersectionObserver(([entry]) => setCompact(!entry.isIntersecting), { rootMargin: "-80px 0px 0px 0px" });
    if (verdict) top.observe(verdict);
    const sections = new IntersectionObserver((entries) => {
      const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]) setActive(visible[0].target.id);
    }, { rootMargin: "-90px 0px -60% 0px" });
    for (const [id] of SECTIONS) {
      const el = document.getElementById(id);
      if (el) sections.observe(el);
    }
    return () => { top.disconnect(); sections.disconnect(); };
  }, []);

  const current = SECTIONS.find(([id]) => id === active)?.[1] ?? "Sections";
  return (
    <div className="sticky top-0 z-30 -mx-4 mt-6 border-b bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80 print:hidden">
      <div className="flex min-h-12 items-center gap-3 py-2">
        <AnimatePresence initial={false}>
          {compact && (
            <motion.div
              key="company"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="flex min-w-0 flex-1 items-center gap-2"
            >
              <span className="min-w-0 truncate font-semibold text-foreground">{name}</span>
              <span className="hidden text-sm text-muted-foreground sm:inline">{number}</span>
              <span className="hidden sm:inline-flex"><RiskBadge level={level} size="sm" /></span>
              <span className="sm:hidden"><RiskBadge level={level} size="sm" short /></span>
            </motion.div>
          )}
        </AnimatePresence>

        {!compact && <span className="hidden text-sm font-medium text-muted-foreground md:inline">Report sections</span>}
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <div className="md:hidden">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="lg" aria-label={`Report sections, now: ${current}`}>
                  <span className="max-w-20 truncate">{current}</span> <ChevronDown aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {SECTIONS.map(([id, label]) => (
                  <DropdownMenuItem key={id} asChild>
                    <a href={`#${id}`}>{label}</a>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <ReportActions summary={summary} refreshHref={refreshHref} />
        </div>
      </div>
      <nav aria-label="Report sections" className="hidden border-t py-1.5 md:block">
          <ul className="flex gap-1">
            {SECTIONS.map(([id, label]) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  aria-current={active === id ? "true" : undefined}
                  className={cn("block rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
                    active === id && "bg-accent text-accent-foreground")}
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
      </nav>
    </div>
  );
}
