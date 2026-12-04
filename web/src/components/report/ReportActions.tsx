"use client";

import { Check, Copy, Ellipsis, Eye, Printer, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Outline buttons on the Midnight header band: white text, a faint white border. */
const ON_DARK = "border-white/20 bg-white/5 text-on-dark hover:bg-white/10 hover:text-on-dark";

export async function copySummary(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers, or no permission: copy through a hidden text box
    const box = document.createElement("textarea");
    box.value = text;
    box.setAttribute("readonly", "");
    box.style.position = "fixed";
    box.style.opacity = "0";
    document.body.appendChild(box);
    box.select();
    const ok = document.execCommand("copy");
    box.remove();
    return ok;
  }
}

/** Opens every <details> for printing, and closes the ones that were closed afterwards. */
export function expandForPrint(): () => void {
  const closed = [...document.querySelectorAll("details:not([open])")] as HTMLDetailsElement[];
  closed.forEach((d) => { d.open = true; });
  return () => closed.forEach((d) => { d.open = false; });
}

/** Alerts are not live yet: every "watch" control says so. */
export const PRINT_LABEL = "Print / Save as PDF";
export const WATCH_LABEL = "Watch this company (coming soon)";

export const PDF_HINT = "Opens your browser's print window: choose “Save as PDF”";
export const PDF_HINT_SHORT = "Choose “Save as PDF”";

/** The browser's print (also Save as PDF). beforeprint opens every section. */
export function printReport() {
  window.print();
}

/** Printing with the browser's own menu (Cmd/Ctrl+P) also opens every section. The compact
 * bar passes false: the header's own copy of the actions already does it. */
export function usePrintExpansion(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    let restore: (() => void) | null = null;
    const before = () => { restore = expandForPrint(); };
    const after = () => { restore?.(); restore = null; };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => { window.removeEventListener("beforeprint", before); window.removeEventListener("afterprint", after); };
  }, [enabled]);
}

/** Copying the summary, and saying so for a moment. */
function useCopy(summary: string) {
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  async function onCopy() {
    setCopied((await copySummary(summary)) ? "done" : "failed");
    setTimeout(() => setCopied("idle"), 2500);
  }
  return { copied, onCopy };
}

function CopyStatus({ copied }: { copied: "idle" | "done" | "failed" }) {
  return (
    <span role="status" aria-live="polite" className="sr-only">
      {copied === "done" ? "Summary copied" : copied === "failed" ? "Could not copy the summary" : ""}
    </span>
  );
}

/** The "More actions" menu: the same four items wherever it is shown. */
function MoreMenu({ onCopy, refreshHref, className }: { onCopy: () => void; refreshHref: string; className?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon-lg" className={cn("size-11", className)} aria-label="More actions">
          <Ellipsis aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onCopy}><Copy aria-hidden="true" /> Copy summary</DropdownMenuItem>
        <DropdownMenuItem onSelect={printReport} className="items-start">
          <Printer aria-hidden="true" className="mt-0.5" />
          <span>{PRINT_LABEL}<span className="block text-xs text-muted-foreground">{PDF_HINT_SHORT}</span></span>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={refreshHref}><RefreshCw aria-hidden="true" /> Refresh data</a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href="#watch"><Eye aria-hidden="true" /> {WATCH_LABEL}</a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Copy summary, Print / Save as PDF and Refresh: buttons on wider screens, a "More actions"
 * menu on phones. */
export function ReportActions({ summary, refreshHref, tone = "light" }: { summary: string; refreshHref: string; tone?: "light" | "dark" }) {
  const outline = tone === "dark" ? ON_DARK : undefined;
  const { copied, onCopy } = useCopy(summary);
  usePrintExpansion();

  return (
    <div className="flex items-center gap-1 print:hidden">
      <div className="hidden flex-col items-end gap-1 md:flex">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="lg" className={cn("min-h-11", outline)} onClick={onCopy} aria-label="Copy summary">
            {copied === "done" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            <span className="hidden lg:inline">{copied === "done" ? "Copied" : "Copy summary"}</span>
          </Button>
          <Button variant="outline" size="lg" className={cn("min-h-11", outline)} onClick={printReport} aria-label={PRINT_LABEL}
            aria-describedby="pdf-hint" title={PDF_HINT}>
            <Printer aria-hidden="true" />
            <span className="hidden lg:inline">{PRINT_LABEL}</span>
          </Button>
          <Button variant={tone === "dark" ? "outline" : "default"} size="lg" className={cn("min-h-11", outline)} asChild>
            {/* A plain link, so the browser does not prefetch fresh data on its own */}
            <a href={refreshHref} aria-label="Refresh data from Companies House">
              <RefreshCw aria-hidden="true" />
              <span className="hidden lg:inline">Refresh data</span>
            </a>
          </Button>
        </div>
        {/* From 1024px, so the header row has room for "Watch this company" at tablet width; the
            button keeps it as its description (aria-describedby) and title at every width */}
        <p id="pdf-hint" className={cn("hidden text-xs lg:block", tone === "dark" ? "text-on-dark-muted" : "text-muted-foreground")}>{PDF_HINT_SHORT} when the print window opens</p>
      </div>
      <div className="md:hidden">
        <MoreMenu onCopy={onCopy} refreshHref={refreshHref} className={outline} />
      </div>
      <CopyStatus copied={copied} />
    </div>
  );
}

function Tip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

/** The actions in the compact bar: icon buttons with tooltips from 1024px, the "More actions"
 * menu below that. No PDF hint: the tooltip and the menu say it. */
export function CompactActions({ summary, refreshHref }: { summary: string; refreshHref: string }) {
  const { copied, onCopy } = useCopy(summary);
  const icon = cn("size-11", ON_DARK);
  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex shrink-0 items-center gap-1 print:hidden">
        <div className="hidden items-center gap-1 lg:flex">
          <Tip label="Copy summary">
            <Button variant="outline" size="icon-lg" className={icon} onClick={onCopy} aria-label="Copy summary">
              {copied === "done" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            </Button>
          </Tip>
          <Tip label={`${PRINT_LABEL}: ${PDF_HINT_SHORT.toLowerCase()} when the print window opens`}>
            <Button variant="outline" size="icon-lg" className={icon} onClick={printReport} aria-label={PRINT_LABEL}>
              <Printer aria-hidden="true" />
            </Button>
          </Tip>
          <Tip label="Refresh data from Companies House">
            <Button variant="outline" size="icon-lg" className={icon} asChild>
              <a href={refreshHref} aria-label="Refresh data from Companies House"><RefreshCw aria-hidden="true" /></a>
            </Button>
          </Tip>
          <Tip label={WATCH_LABEL}>
            <Button variant="outline" size="icon-lg" className={icon} asChild>
              <a href="#watch" aria-label={WATCH_LABEL}><Eye aria-hidden="true" /></a>
            </Button>
          </Tip>
        </div>
        <div className="lg:hidden">
          <MoreMenu onCopy={onCopy} refreshHref={refreshHref} className={ON_DARK} />
        </div>
        <CopyStatus copied={copied} />
      </div>
    </TooltipProvider>
  );
}
