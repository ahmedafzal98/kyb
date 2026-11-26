"use client";

import { OctagonX } from "lucide-react";
import { motion } from "motion/react";

import type { Level } from "@/lib/types";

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

const BANDS = [
  { from: 0, to: 25, label: "0-24 Low", colour: "var(--low)" },
  { from: 25, to: 50, label: "25-49 Medium", colour: "var(--medium)" },
  { from: 50, to: 100, label: "50+ High", colour: "var(--high)" },
];

/** A semicircle score gauge with the three bands. It fills from 0 to the score. */
export function ScoreGauge({ score, level, hardStop }: { score: number; level: Level; hardStop: boolean }) {
  const value = Math.max(0, Math.min(100, score));
  const label = `Score ${score} of 100. Bands: 0 to 24 Low, 25 to 49 Medium, 50 and over High.` +
    (hardStop ? " Hard stop: always High." : ` ${level} risk.`);
  return (
    <figure className="flex flex-col items-center">
      <svg viewBox="0 0 200 118" className="w-56" role="img" aria-label={label}>
        <path d={arc(0, 100)} fill="none" stroke="var(--muted)" strokeWidth="16" strokeLinecap="round" />
        {BANDS.map((b) => (
          <path key={b.label} d={arc(b.from + 0.6, b.to - 0.6, R + 12)} fill="none" stroke={b.colour} strokeWidth="3" />
        ))}
        <motion.path
          d={arc(0, 100)}
          fill="none"
          stroke={hardStop ? "var(--high)" : COLOUR[level]}
          strokeWidth="16"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: Math.max(value, 1) / 100 }}
          transition={{ duration: 0.9, ease: "easeOut" }}
        />
        <text x={CX} y={CY - 8} textAnchor="middle" className="fill-foreground text-[34px] font-bold">{score}</text>
        <text x={CX} y={CY + 12} textAnchor="middle" className="fill-muted-foreground text-[12px]">of 100</text>
      </svg>
      <figcaption className="mt-1 text-center text-xs text-muted-foreground" aria-hidden="true">
        {BANDS.map((b, i) => (
          <span key={b.label} className="whitespace-nowrap">
            {i > 0 && <span className="mx-1">·</span>}
            <span className="mr-1 inline-block size-2 rounded-full align-middle" style={{ background: b.colour }} />
            {b.label}
          </span>
        ))}
      </figcaption>
      {hardStop && (
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-high-soft px-3 py-1 text-sm font-semibold text-high-text">
          <OctagonX aria-hidden="true" className="size-4" /> Hard stop: always High
        </p>
      )}
    </figure>
  );
}
