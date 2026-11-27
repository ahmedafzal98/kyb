import { Landmark } from "lucide-react";

import { cn } from "@/lib/utils";

/** A state or government owner: information only, no points. */
export function StateOwnerBadge({ className }: { className?: string }) {
  return (
    <p className={cn("inline-flex items-center gap-1 rounded-full bg-info-soft px-2 py-0.5 text-xs font-semibold text-info-text", className)}>
      <Landmark aria-hidden="true" className="size-3.5" />State or government owner
    </p>
  );
}
