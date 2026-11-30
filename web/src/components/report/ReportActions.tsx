"use client";

import { Check, Copy, Download, Ellipsis, Eye, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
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
export const WATCH_LABEL = "Watch this company (coming soon)";

export const PDF_HINT = "Opens your browser's print window: choose “Save as PDF”";
export const PDF_HINT_SHORT = "Choose “Save as PDF”";

/** The browser's print (also Save as PDF). beforeprint opens every section. */
export function printReport() {
  window.print();
}

/** Printing with the browser's own menu (Cmd/Ctrl+P) also opens every section. */
export function usePrintExpansion() {
  useEffect(() => {
    let restore: (() => void) | null = null;
    const before = () => { restore = expandForPrint(); };
    const after = () => { restore?.(); restore = null; };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => { window.removeEventListener("beforeprint", before); window.removeEventListener("afterprint", after); };
  }, []);
}

/** Copy summary, Download PDF and Refresh: buttons on wider screens, a "More actions"
 * menu on phones. */
export function ReportActions({ summary, refreshHref, tone = "light" }: { summary: string; refreshHref: string; tone?: "light" | "dark" }) {
  const outline = tone === "dark" ? ON_DARK : undefined;
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  usePrintExpansion();

  async function onCopy() {
    setCopied((await copySummary(summary)) ? "done" : "failed");
    setTimeout(() => setCopied("idle"), 2500);
  }

  return (
    <div className="flex items-center gap-1 print:hidden">
      <div className="hidden flex-col items-end gap-1 md:flex">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="lg" className={cn("min-h-11", outline)} onClick={onCopy} aria-label="Copy summary">
            {copied === "done" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            <span className="hidden lg:inline">{copied === "done" ? "Copied" : "Copy summary"}</span>
          </Button>
          <Button variant="outline" size="lg" className={cn("min-h-11", outline)} onClick={printReport} aria-label="Download PDF"
            aria-describedby="pdf-hint" title={PDF_HINT}>
            <Download aria-hidden="true" />
            <span className="hidden lg:inline">Download PDF</span>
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
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon-lg" className={cn("size-11", outline)} aria-label="More actions">
              <Ellipsis aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onCopy}><Copy aria-hidden="true" /> Copy summary</DropdownMenuItem>
            <DropdownMenuItem onSelect={printReport} className="items-start">
              <Download aria-hidden="true" className="mt-0.5" />
              <span>Download PDF<span className="block text-xs text-muted-foreground">{PDF_HINT_SHORT}</span></span>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={refreshHref}><RefreshCw aria-hidden="true" /> Refresh data</a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href="#watch"><Eye aria-hidden="true" /> {WATCH_LABEL}</a>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <span role="status" aria-live="polite" className="sr-only">
        {copied === "done" ? "Summary copied" : copied === "failed" ? "Could not copy the summary" : ""}
      </span>
    </div>
  );
}
