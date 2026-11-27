"use client";

import { Check, Copy, Ellipsis, Printer, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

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

/** Copy summary, Save as PDF and Refresh: buttons on wider screens, a "More actions"
 * menu on phones. */
export function ReportActions({ summary, refreshHref }: { summary: string; refreshHref: string }) {
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  usePrintExpansion();

  async function onCopy() {
    setCopied((await copySummary(summary)) ? "done" : "failed");
    setTimeout(() => setCopied("idle"), 2500);
  }

  return (
    <div className="flex items-center gap-1 print:hidden">
      <div className="hidden items-center gap-1 md:flex">
        <Button variant="outline" size="lg" onClick={onCopy} aria-label="Copy summary">
          {copied === "done" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          <span className="hidden lg:inline">{copied === "done" ? "Copied" : "Copy summary"}</span>
        </Button>
        <Button variant="outline" size="lg" onClick={printReport} aria-label="Print or save as PDF">
          <Printer aria-hidden="true" />
          <span className="hidden lg:inline">Save as PDF</span>
        </Button>
        <Button variant="outline" size="lg" asChild>
          {/* A plain link, so the browser does not prefetch fresh data on its own */}
          <a href={refreshHref} aria-label="Refresh data from Companies House">
            <RefreshCw aria-hidden="true" />
            <span className="hidden lg:inline">Refresh data</span>
          </a>
        </Button>
      </div>
      <div className="md:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon-lg" aria-label="More actions">
              <Ellipsis aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onCopy}><Copy aria-hidden="true" /> Copy summary</DropdownMenuItem>
            <DropdownMenuItem onSelect={printReport}><Printer aria-hidden="true" /> Save as PDF</DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={refreshHref}><RefreshCw aria-hidden="true" /> Refresh data</a>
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
