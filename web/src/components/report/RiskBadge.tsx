import { ShieldAlert, ShieldCheck, ShieldX } from "lucide-react";

import type { Level } from "@/lib/types";
import { cn } from "@/lib/utils";

const STYLE: Record<Level, { className: string; Icon: typeof ShieldCheck }> = {
  Low: { className: "bg-low text-white", Icon: ShieldCheck },
  Medium: { className: "bg-medium text-white", Icon: ShieldAlert },
  High: { className: "bg-high text-white", Icon: ShieldX },
};

/** Colour, icon and words together: never colour alone. */
export function RiskBadge({ level, size = "lg", short = false }: { level: Level; size?: "sm" | "lg"; short?: boolean }) {
  const { className, Icon } = STYLE[level];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full font-semibold", className,
      size === "lg" ? "px-4 py-1.5 text-lg" : "px-2.5 py-0.5 text-sm")}>
      <Icon aria-hidden="true" className={size === "lg" ? "size-5" : "size-4"} />
      {level}{short ? <span className="sr-only"> risk</span> : " risk"}
    </span>
  );
}
