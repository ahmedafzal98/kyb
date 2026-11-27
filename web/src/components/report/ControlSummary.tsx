import { Expander } from "@/components/Expander";
import { summariseControl } from "@/lib/control";
import { controlText, sentenceCase } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Control in plain English, with the full Companies House list behind "Show how they
 * control it". Used in the ownership tree boxes and the people cards. */
export function ControlSummary({ codes, className }: { codes: string[]; className?: string }) {
  if (!codes.length) return null;
  return (
    <div className={cn("text-foreground", className)}>
      <p><span className="sr-only">Control: </span>{sentenceCase(summariseControl(codes))}</p>
      <Expander label="how they control it" className="mt-2 text-sm" contentClassName="text-muted-foreground">
        <ul className="list-disc space-y-1 pl-5 text-left" data-control-list>
          {codes.map((c) => <li key={c}>{controlText([c])}</li>)}
        </ul>
      </Expander>
    </div>
  );
}
