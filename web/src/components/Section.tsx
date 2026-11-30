import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** One report section: a white card with an h2. Printed, it is plain (no card). */
export function Section({ id, title, aside, children, className, compact = false }: {
  id: string; title: string; aside?: ReactNode; children: ReactNode; className?: string;
  /** The side column's smaller cards */
  compact?: boolean;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`}
      className={cn("scroll-mt-40 rounded-[18px] border bg-card print:break-inside-auto print:rounded-none print:border-0 print:p-0",
        compact ? "p-5" : "p-5 sm:p-6", className)}>
      <div className={cn("flex flex-wrap items-baseline justify-between gap-2", compact ? "mb-3" : "mb-4")}>
        <h2 id={`${id}-title`} className={cn("font-semibold tracking-tight text-foreground", compact ? "text-base" : "text-xl")}>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** A label and its value. Stacked in narrow places (the side column), side by side when the
 * card is wide enough. */
export function Fact({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="py-1.5 @md:grid @md:grid-cols-[11rem_1fr] @md:gap-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm font-semibold text-foreground">{children}</dd>
    </div>
  );
}
