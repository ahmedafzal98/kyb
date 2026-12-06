import { Suspense } from "react";

import { CHANGE_STRIP } from "./content";
import { Quiz } from "./Quiz";
import { TileListDate } from "@/components/LiveStatus";
import { cn } from "@/lib/utils";

/** Marks a tile's numbers as an illustration, not a fact about a real company. */
function ExampleTag() {
  return <span className="shrink-0 whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground [overflow-wrap:normal]" data-example-tag>Example</span>;
}

function Tile({ title, children, className, example = true }: {
  title: string; children: React.ReactNode; className?: string; example?: boolean;
}) {
  return (
    <div className={cn("lift flex flex-col gap-2.5 rounded-[20px] border border-border bg-white p-[22px]", className)}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-lg font-bold">{title}</h3>
        {example && <ExampleTag />}
      </div>
      {children}
    </div>
  );
}

const STRIP_COLOUR = { none: "bg-border", some: "bg-[#fcd34d]", many: "bg-medium" };

/** "Inside every report": the quiz and four tiles. */
export function Bento() {
  return (
    <section aria-labelledby="bento-title" className="fade-up">
      <p className="text-[13px] font-bold uppercase tracking-[0.06em] text-link">Inside every report</p>
      <h2 id="bento-title" className="mt-1.5 max-w-[680px] text-3xl font-bold leading-tight tracking-[-0.02em] sm:text-4xl">
        The things Companies House shows you, read for you
      </h2>
      <div className="mt-7 grid grid-flow-dense gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Quiz />

        <Tile title="Who really owns it">
          <ol aria-label="An example ownership chain" className="flex flex-col items-start gap-1 text-[13px]">
            <li className="rounded-lg bg-muted px-2.5 py-1.5 font-semibold">Your company</li>
            <li aria-hidden="true" className="ml-3.5 h-2.5 w-0.5 bg-tint-strong" />
            <li className="rounded-lg bg-muted px-2.5 py-1.5 font-semibold">UK parent</li>
            <li aria-hidden="true" className="ml-3.5 h-2.5 w-0.5 bg-tint-strong" />
            <li className="rounded-lg bg-[#dcfce7] px-2.5 py-1.5 font-bold text-low-text">Real person found</li>
          </ol>
          <p className="text-sm text-muted-foreground">We follow the chain up to 5 levels.</p>
        </Tile>

        <Tile title="Directors’ history">
          <p className="font-heading text-[34px] font-bold leading-none">
            41 <span className="text-[15px] font-semibold text-muted-foreground">other companies</span>
          </p>
          <div aria-hidden="true" className="flex h-2.5 overflow-hidden rounded-full bg-muted">
            <span className="w-[34%] bg-slate-400" /><span className="w-[66%] bg-medium" />
          </div>
          <p className="text-sm text-muted-foreground">27 closed: a pattern often seen with nominee directors.</p>
        </Tile>

        <Tile title="24 months of changes">
          <div aria-hidden="true" className="grid grid-cols-12 gap-[3px]">
            {CHANGE_STRIP.map((m, i) => <span key={i} className={cn("h-[18px] rounded", STRIP_COLOUR[m])} />)}
          </div>
          <p className="text-sm text-muted-foreground">New owners, directors, addresses and names, with the filing behind each one.</p>
        </Tile>

        <Tile title="UK Sanctions List" example={false} className="border-tint-strong bg-tint">
          <p className="text-sm text-tint-text">
            The company, its previous names, its directors and its owners: every name checked against the UK sanctions list.
          </p>
          <Suspense fallback={null}><TileListDate /></Suspense>
        </Tile>
      </div>
    </section>
  );
}
