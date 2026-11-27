"use client";

import { ChevronDown, CircleAlert, Info, OctagonX, ShieldAlert, TriangleAlert } from "lucide-react";
import { useState } from "react";

import { EvidenceItems } from "@/components/Evidence";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { isSanctionsFlag } from "@/lib/evidenceText";
import { hasLongerReason, headline } from "@/lib/headlines";
import { plainWording } from "@/lib/format";
import { withDisplayNames } from "@/lib/people";
import type { Flag, Report, Severity } from "@/lib/types";
import { whyItMatters } from "@/lib/whyItMatters";
import { cn } from "@/lib/utils";

const GROUPS: { severity: Severity; title: string; Icon: typeof Info; tone: string; chip: string }[] = [
  { severity: "hard_stop", title: "Hard stops", Icon: OctagonX, tone: "border-high-border", chip: "bg-high text-white" },
  { severity: "high", title: "High", Icon: ShieldAlert, tone: "border-high-border", chip: "bg-high-soft text-high-text" },
  { severity: "medium", title: "Medium", Icon: TriangleAlert, tone: "border-medium-border", chip: "bg-medium-soft text-medium-text" },
  { severity: "low", title: "Low", Icon: CircleAlert, tone: "border-border", chip: "bg-muted text-foreground" },
  { severity: "info", title: "Notes", Icon: Info, tone: "border-info-border", chip: "bg-info-soft text-info-text" },
];

function FlagCard({ flag, names, Icon, chip, tone, label, company }: {
  flag: Flag; names: Map<string, string>; Icon: typeof Info; chip: string; tone: string; label: string;
  company?: Report["company"];
}) {
  const [open, setOpen] = useState(false);
  const why = whyItMatters(flag);
  const sanctions = isSanctionsFlag(flag);
  const hasDetails = !sanctions && (flag.evidence.length > 0 || hasLongerReason(flag));
  const details = (
    <div className="pt-3">
      {hasLongerReason(flag) && <p className="text-sm text-foreground">{withDisplayNames(plainWording(flag.reason), names)}</p>}
      <EvidenceItems flag={flag} company={company} names={names} />
    </div>
  );
  return (
    <li className={cn("rounded-xl border bg-card p-4 shadow-xs print:break-inside-avoid print:shadow-none", tone)}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", chip)}>
          <Icon aria-hidden="true" className="size-3.5" /> {label}
        </span>
        <span className="text-xs text-muted-foreground">
          {flag.severity === "hard_stop" ? "Always High" : `${flag.points} ${flag.points === 1 ? "point" : "points"}`}
        </span>
      </div>
      <p className="mt-2 font-semibold text-foreground">{withDisplayNames(headline(flag), names)}</p>
      {why && (
        <p className="mt-1 text-sm text-muted-foreground"><span className="font-medium text-foreground">Why this matters: </span>{why}</p>
      )}
      {sanctions && (
        <p className="mt-3 text-sm">
          <a href="#sanctions" className="font-medium text-primary underline">See the sanctions matches</a>
        </p>
      )}
      {hasDetails && (
        <Collapsible open={open} onOpenChange={setOpen} className="mt-3">
          <CollapsibleTrigger className="print:hidden inline-flex items-center gap-1 rounded-md text-sm font-medium text-primary hover:underline">
            {open ? "Hide" : "Show"} details and evidence
            <ChevronDown aria-hidden="true" className={cn("size-4 transition-transform", open && "rotate-180")} />
          </CollapsibleTrigger>
          <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down print:hidden">
            {details}
          </CollapsibleContent>
        </Collapsible>
      )}
      {/* Printing shows every flag's details, open or not (hidden on screen and from screen readers) */}
      {hasDetails && <div className="hidden print:block" aria-hidden="true" data-print-details>{details}</div>}
    </li>
  );
}

export function FlagGroups({ flags, names: nameList, checked, company }: {
  flags: Flag[]; names: [string, string][]; checked: string; company?: Report["company"];
}) {
  const names = new Map(nameList);
  const counted = flags.filter((f) => f.severity !== "info");
  return (
    <>
      {counted.length === 0 && <p className="mb-4 text-foreground">{checked}</p>}
      <div className="space-y-6">
        {GROUPS.map(({ severity, title, Icon, tone, chip }) => {
          const group = flags.filter((f) => f.severity === severity).sort((a, b) => b.points - a.points);
          if (!group.length) return null;
          return (
            <div key={severity}>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                <Icon aria-hidden="true" className="size-4" /> {title} ({group.length})
              </h3>
              <ul className="space-y-3">
                {group.map((flag) => (
                  <FlagCard key={flag.code} flag={flag} names={names} company={company} Icon={Icon} chip={chip} tone={tone}
                    label={severity === "hard_stop" ? "Hard stop" : severity === "info" ? "Note" : title} />
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </>
  );
}
