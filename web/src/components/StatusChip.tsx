import { CircleCheck, CircleMinus, TriangleAlert } from "lucide-react";

import { statusLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

const INSOLVENCY = ["liquidation", "administration", "receivership", "insolvency-proceedings", "voluntary-arrangement"];

/** A company status with an icon and words (never colour alone). */
export function StatusChip({ status, className }: { status: string | null; className?: string }) {
  const s = status ?? "";
  const active = ["active", "open", "registered"].includes(s);
  const insolvent = INSOLVENCY.includes(s);
  const Icon = active ? CircleCheck : insolvent ? TriangleAlert : CircleMinus;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold",
      active ? "bg-low-soft text-low-text" : insolvent ? "bg-medium-soft text-medium-text" : "bg-muted text-foreground", className)}>
      <Icon aria-hidden="true" className="size-3.5" />
      {s ? statusLabel(s) : "Status unknown"}
    </span>
  );
}
