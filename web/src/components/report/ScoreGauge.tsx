"use client";

import { OctagonX } from "lucide-react";
import { motion } from "motion/react";

import type { Level } from "@/lib/types";
import { cn } from "@/lib/utils";

const COLOUR: Record<Level, string> = { Low: "var(--low)", Medium: "var(--medium)", High: "var(--high)" };
const CX = 100, CY = 100, R = 80;

/** A point on the semicircle: 0 is the left end, 100 the right end. */
function point(value: number, radius = R) {
  const angle = Math.PI * (1 - value / 100);
  return [CX + radius * Math.cos(angle), CY - radius * Math.sin(angle)] as const;
}

function arc(from: number, to: number, radius = R) {
  const [x1, y1] = point(from, radius);
  const [x2, y2] = point(to, radius);
  return `M ${x1} ${y1} A ${radius} ${radius} 0 0 1 ${x2} ${y2}`;
}

export const BANDS = [
  { level: "Low" as const, label: "0-24 Low", chip: "bg-low text-white" },
  { level: "Medium" as const, label: "25-49 Medium", chip: "bg-medium text-white" },
  { level: "High" as const, label: "50+ High", chip: "bg-high text-white" },
];

/** A semicircle score gauge. For a hard stop the whole arc is High, with "Hard stop" in
 * the centre and the score small underneath: a low score must not read as low risk. */
export function ScoreGauge({ score, level, hardStop }: { score: number; level: Level; hardStop: boolean }) {
  const value = Math.max(0, Math.min(100, score));
  const label = hardStop
    ? `Hard stop: always High. Score ${score} of 100. Bands: 0 to 24 Low, 25 to 49 Medium, 50 and over High.`
    : `Score ${score} of 100. Bands: 0 to 24 Low, 25 to 49 Medium, 50 and over High. ${level} risk.`;
  return (
    <figure className="flex flex-col items-center">
      <div className="relative w-56" role="img" aria-label={label}>
        <svg viewBox="0 0 200 112" className="w-full" aria-hidden="true">
          <path d={arc(0, 100)} fill="none" stroke="var(--muted)" strokeWidth="16" strokeLinecap="round" />
          <motion.path
            d={arc(0, 100)}
            fill="none"
            stroke={hardStop ? "var(--high)" : COLOUR[level]}
            strokeWidth="16"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: hardStop ? 1 : Math.max(value, 1) / 100 }}
            transition={{ duration: 0.9, ease: "easeOut" }}
          />
        </svg>
        <div className="absolute inset-x-0 bottom-1 flex flex-col items-center" aria-hidden="true">
          {hardStop ? (
            <>
              <OctagonX className="size-7 text-high" />
              <span className="text-lg font-bold leading-tight text-high-text">Hard stop</span>
              <span className="text-xs text-muted-foreground">score {score} of 100</span>
            </>
          ) : (
            <>
              <span className="text-4xl font-bold leading-none text-foreground">{score}</span>
              <span className="mt-1 text-xs text-muted-foreground">out of 100</span>
            </>
          )}
        </div>
      </div>
      <figcaption className="mt-3 flex flex-wrap justify-center gap-1.5 text-xs" aria-hidden="true">
        {BANDS.map((b) => {
          const current = (hardStop ? "High" : level) === b.level;
          return (
            <span key={b.level} className={cn("whitespace-nowrap rounded-md px-2 py-0.5 font-medium",
              current ? b.chip : "bg-muted text-muted-foreground")}>
              {b.label}
            </span>
          );
        })}
      </figcaption>
    </figure>
  );
}
