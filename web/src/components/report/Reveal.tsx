import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { InView } from "./InView";

/** A section that fades and slides in once, when it scrolls into view (see InView). */
export function Reveal({ children, className }: { children: ReactNode; className?: string }) {
  return <InView className={cn("reveal", className)}>{children}</InView>;
}
