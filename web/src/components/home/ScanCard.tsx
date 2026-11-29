import { Check, ShieldAlert } from "lucide-react";
import type { CSSProperties } from "react";

import { INVENTED_COMPANY, INVENTED_NOTE, SCAN_ROWS, SCAN_TIMING } from "./content";
import { cn } from "@/lib/utils";

const delay = (seconds: number) => ({ "--delay": `${seconds.toFixed(2)}s` }) as CSSProperties;

/** "Checking now": an illustration of a check on an invented company. The rows tick in one
 * by one, then the risk badge. Plain CSS, so it shows without JavaScript; under "reduce
 * motion" and in print everything is shown at once. */
export function ScanCard() {
  const badgeAt = SCAN_TIMING.first + SCAN_TIMING.step * (SCAN_ROWS.length - 1) + SCAN_TIMING.badgeAfter;
  return (
    <figure aria-labelledby="scan-title" className="fade-up relative w-full min-w-0 overflow-hidden rounded-[20px] bg-white p-[22px] text-foreground shadow-[0_30px_60px_rgb(0_0_0/0.35)]"
      style={delay(0.2)} data-scan-card>
      <span aria-hidden="true" className="scan-line" />
      <div className="relative flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">Checking now</p>
          <p id="scan-title" className="mt-0.5 font-heading text-lg font-bold">{INVENTED_COMPANY}</p>
        </div>
        <span className="tick-in inline-flex shrink-0 items-center gap-1 rounded-full bg-high px-3 py-1 text-[13px] font-bold text-white"
          style={delay(badgeAt)} data-scan-badge>
          <ShieldAlert aria-hidden="true" className="size-3.5" />High risk
        </span>
      </div>
      <ul className="relative mt-4 flex flex-col gap-2">
        {SCAN_ROWS.map((row, i) => {
          const pass = row.tone === "pass";
          return (
            <li key={row.text} className={cn("tick-in flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-sm",
              pass ? "bg-low-soft" : "bg-high-soft")} style={delay(SCAN_TIMING.first + SCAN_TIMING.step * i)}>
              <span aria-hidden="true" className={cn("flex size-[22px] shrink-0 items-center justify-center rounded-full text-xs font-bold text-white",
                pass ? "bg-low" : "bg-high")}>
                {pass ? <Check className="size-3.5" strokeWidth={3} /> : "!"}
              </span>
              <span><span className="sr-only">{pass ? "Pass: " : "Problem: "}</span>{row.text}</span>
            </li>
          );
        })}
      </ul>
      <figcaption className="relative mt-3.5 text-xs text-muted-foreground">{INVENTED_NOTE}</figcaption>
    </figure>
  );
}
