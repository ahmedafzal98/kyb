import { OctagonX } from "lucide-react";
import type { CSSProperties } from "react";

import type { Level } from "@/lib/types";
import { cn } from "@/lib/utils";

const TEXT: Record<Level, string> = { Low: "text-low-text", Medium: "text-medium-text", High: "text-high-text" };

export const BANDS = [
  { level: "Low" as const, label: "0-24 Low", chip: "bg-low text-white" },
  { level: "Medium" as const, label: "25-49 Medium", chip: "bg-medium text-white" },
  { level: "High" as const, label: "50+ High", chip: "bg-high text-white" },
];

/** The risk score: a large number that counts up when the page opens, and a bar of the three
 * bands with a marker that slides to the score (both CSS only, off under "reduce motion" and
 * in print). For a hard stop the marker sits at the end of High and "Hard stop" replaces the
 * number: a low score must not read as low risk. */
export function ScoreGauge({ score, level, hardStop }: { score: number; level: Level; hardStop: boolean }) {
  const value = Math.max(0, Math.min(100, score));
  const label = hardStop
    ? `Hard stop: always High. Score ${score} of 100. Bands: 0 to 24 Low, 25 to 49 Medium, 50 and over High.`
    : `Score ${score} of 100. Bands: 0 to 24 Low, 25 to 49 Medium, 50 and over High. ${level} risk.`;
  const shown: Level = hardStop ? "High" : level;
  return (
    <figure className="w-full">
      <p className="text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">Risk score</p>
      <div className="mt-2" role="img" aria-label={label} data-score-gauge>
        {hardStop ? (
          <div aria-hidden="true" className="text-high-text">
            <p className="flex items-center gap-2 font-heading text-4xl font-bold leading-none">
              <OctagonX className="size-8 shrink-0" />Hard stop
            </p>
            <p className="mt-2 text-sm text-muted-foreground">score {score} of 100</p>
          </div>
        ) : (
          <p aria-hidden="true" className={cn("font-heading text-[64px] font-bold leading-none sm:text-[72px]", TEXT[level])}>
            <span className="count-up" style={{ "--score": value } as CSSProperties}>
              <span className="count-value">{score}</span>
            </span>
            <span className="ml-2 text-xl font-semibold text-muted-foreground">out of 100</span>
          </p>
        )}
        <div aria-hidden="true" className="score-bands relative mt-4 h-2.5 w-full rounded-full print:hidden" data-score-bar>
          <span className="score-marker absolute -top-[5px] h-5 w-1 -translate-x-1/2 rounded-sm bg-midnight ring-2 ring-white"
            style={{ "--at": `${hardStop ? 100 : value}%` } as CSSProperties} data-marker={hardStop ? 100 : value} />
        </div>
      </div>
      <figcaption className="mt-3 flex flex-wrap gap-1.5 text-xs" aria-hidden="true">
        {BANDS.map((b) => (
          <span key={b.level} className={cn("whitespace-nowrap rounded-md px-2 py-0.5 font-medium",
            shown === b.level ? b.chip : "bg-muted text-muted-foreground")}>
            {b.label}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
