"use client";

import { X } from "lucide-react";
import { useSyncExternalStore } from "react";

import { betaDismissed, dismissBeta, subscribeBeta } from "@/lib/beta";
import { cn } from "@/lib/utils";

export const BETA_TITLE = "Beta: test version";
export const BETA_TEXT = "Results can be incomplete or wrong. Check anything important at Companies House.";

/** A small, dismissible notice that this is a test version. On the home page (on Midnight) and at the
 * top of a report. It is in the page the server sends and goes away for good once dismissed (the
 * choice is kept in this browser only, see src/lib/beta.ts). Never printed. */
export function BetaNotice({ tone = "light", className }: { tone?: "light" | "dark"; className?: string }) {
  // Shown on the server; hidden at once in a browser where it was dismissed
  const dismissed = useSyncExternalStore(subscribeBeta, betaDismissed, () => false);
  if (dismissed) return null;
  return (
    <div role="note" aria-label={BETA_TITLE} data-beta-notice
      className={cn("flex w-fit max-w-full items-center gap-2 rounded-full border py-1 pl-3 pr-1 text-[13px] print:hidden",
        tone === "dark" ? "border-white/12 bg-white/6 text-on-dark-soft" : "bg-secondary text-secondary-foreground", className)}>
      <span className="min-w-0">
        <strong className="font-semibold">{BETA_TITLE}.</strong>{" "}
        <span className="hidden sm:inline">{BETA_TEXT}</span>
      </span>
      {/* 44px tap target without making the notice tall */}
      <button type="button" onClick={dismissBeta} aria-label="Dismiss the beta notice"
        className="-my-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-black/10 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
