import { summariseControl } from "@/lib/control";
import { controlText, sentenceCase } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Control in plain English, with the full Companies House list behind "details". */
export function ControlSummary({ codes, className }: { codes: string[]; className?: string }) {
  if (!codes.length) return null;
  return (
    <div className={cn("text-foreground", className)}>
      <p><span className="sr-only">Control: </span>{sentenceCase(summariseControl(codes))}</p>
      <details className="text-muted-foreground">
        <summary className="cursor-pointer">details</summary>
        <ul className="list-disc pl-5">{codes.map((c) => <li key={c}>{controlText([c])}</li>)}</ul>
      </details>
    </div>
  );
}
