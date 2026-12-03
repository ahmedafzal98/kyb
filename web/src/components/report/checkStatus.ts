import { CircleAlert, CircleCheck, CircleMinus, CircleX } from "lucide-react";

import type { CheckStatus } from "@/lib/findings";

/** The icon, words and colour for a check's result. */
export const STATUS: Record<CheckStatus, { Icon: typeof CircleCheck; label: string; className: string }> = {
  pass: { Icon: CircleCheck, label: "Pass", className: "text-low-text" },
  warn: { Icon: CircleAlert, label: "Warning", className: "text-medium-text" },
  fail: { Icon: CircleX, label: "Fail", className: "text-high-text" },
  na: { Icon: CircleMinus, label: "Not applicable", className: "text-muted-foreground" },
};
