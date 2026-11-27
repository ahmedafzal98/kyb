"use client";

import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/** The look of every "Show ..." / "Hide ..." control in the report: a bordered button with a
 * chevron that turns, at least 40px tall. Also used by the red flags' Collapsible trigger. */
export const EXPANDER_BUTTON = cn(
  "inline-flex min-h-10 cursor-pointer select-none items-center gap-1.5 rounded-lg border border-border bg-secondary/60",
  "px-3 py-1.5 text-left text-sm font-medium text-primary transition-colors hover:bg-secondary hover:border-primary/40",
  "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
  "list-none [&::-webkit-details-marker]:hidden",
);

export function ExpanderChevron({ open }: { open: boolean }) {
  return <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} />;
}

/** One expander for the whole report. It is a native <details>, so printing opens it (see
 * expandForPrint) and it works without JavaScript; the summary looks and behaves like a
 * button: "Show <label>" or "Hide <label>", aria-expanded, and is not printed itself. */
export function Expander({ label, children, className, contentClassName }: {
  label: string; children: ReactNode; className?: string; contentClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details className={cn("group", className)} data-expander onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary role="button" aria-expanded={open} className={cn(EXPANDER_BUTTON, "print:hidden")}>
        <ExpanderChevron open={open} />
        {open ? "Hide" : "Show"} {label}
      </summary>
      <div className={cn("mt-2", contentClassName)}>{children}</div>
    </details>
  );
}
