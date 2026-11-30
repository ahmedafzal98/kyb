"use client";

import { Building2, ChevronDown, CircleHelp, Globe, Landmark, Repeat, ShieldAlert, UserRound } from "lucide-react";
import { useState } from "react";

import { EXPANDER_BUTTON } from "@/components/Expander";
import { companyUrl, statusLabel } from "@/lib/format";
import { type EndTone, countNodes } from "@/lib/ownershipView";
import { displayPersonName } from "@/lib/people";
import type { OwnershipNode } from "@/lib/types";
import { cn } from "@/lib/utils";

import { ControlSummary } from "./ControlSummary";
import { InView } from "./InView";
import { Term } from "./Term";
import { StateOwnerBadge } from "./StateOwnerBadge";

export interface TreeItem {
  node: OwnershipNode;
  country: string | null;
  end: { label: string; tone: EndTone } | null;
  children: TreeItem[];
}

/** A real person at the end of a branch is good news (green); a listed company blue;
 * overseas amber; a secrecy jurisdiction, unexplained ownership or a loop red. */
export const TONE: Record<EndTone, { Icon: typeof Globe; chip: string; box: string; colour: string }> = {
  person: { Icon: UserRound, chip: "bg-low-soft text-low-text", box: "border-t-4 border-t-low", colour: "var(--low)" },
  listed: { Icon: Landmark, chip: "bg-info-soft text-info-text", box: "border-t-4 border-t-info", colour: "var(--info)" },
  overseas: { Icon: Globe, chip: "bg-medium-soft text-medium-text", box: "border-t-4 border-t-medium", colour: "var(--medium)" },
  secrecy: { Icon: ShieldAlert, chip: "bg-high-soft text-high-text", box: "border-t-4 border-t-high", colour: "var(--high)" },
  unexplained: { Icon: CircleHelp, chip: "bg-high-soft text-high-text", box: "border-t-4 border-t-high", colour: "var(--high)" },
  loop: { Icon: Repeat, chip: "bg-high-soft text-high-text", box: "border-t-4 border-t-high", colour: "var(--high)" },
  neutral: { Icon: CircleHelp, chip: "bg-muted text-foreground", box: "", colour: "#94a3b8" },
};

export const LEGEND = [
  { tone: "person" as const, label: "Real person found" },
  { tone: "listed" as const, label: "Listed company" },
  { tone: "overseas" as const, label: "Overseas" },
  { tone: "secrecy" as const, label: "Secrecy jurisdiction, unexplained or loop" },
];

/** What the colours mean, above the tree. */
export function TreeLegend() {
  return (
    <ul aria-label="What the colours mean" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {LEGEND.map(({ tone, label }) => {
        const { Icon, colour } = TONE[tone];
        return (
          <li key={tone} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block size-2.5 rounded-sm" style={{ background: colour }} />
            <Icon aria-hidden="true" className="size-3.5" style={{ color: colour }} />{label}
            {tone === "secrecy" && <Term id="secrecyJurisdiction"><span className="sr-only">Secrecy jurisdiction</span></Term>}
          </li>
        );
      })}
    </ul>
  );
}

function Box({ item, open, onToggle }: { item: TreeItem; open: boolean; onToggle: () => void }) {
  const { node, country, end } = item;
  const tone = end ? TONE[end.tone] : null;
  const name = (node.end === "person" ? displayPersonName(node.company_name) : node.company_name) || "Name not available";
  const hidden = item.children.reduce((n, c) => n + countNodes(c.node), 0);
  return (
    <div className={cn("org-box rounded-[14px] border bg-card p-3.5 text-left", node.depth === 0 && "border-2 border-midnight", tone?.box)}>
      <div className="flex items-start gap-2">
        <span aria-hidden="true" className="mt-0.5 text-muted-foreground">
          {node.end === "person" ? <UserRound className="size-4" /> : <Building2 className="size-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold leading-snug text-foreground">{name}</p>
          {node.depth === 0 && <p className="text-xs text-muted-foreground">This company</p>}
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {node.company_number && (
              <a href={companyUrl(node.company_number)} target="_blank" rel="noopener noreferrer" className="link font-semibold">
                {node.company_number}<span className="sr-only"> on Companies House (opens in a new tab)</span>
              </a>
            )}
            {country && (
              <span className="rounded border px-1.5 py-px font-medium text-foreground">
                <span className="sr-only">Country: </span>{country}
              </span>
            )}
            {node.status && node.status !== "active" && (
              <span className="rounded bg-muted px-1.5 py-px font-medium text-foreground">{statusLabel(node.status)}</span>
            )}
          </p>
        </div>
      </div>
      <ControlSummary codes={node.control} className="mt-2 text-xs" />
      {node.state_owner && <StateOwnerBadge className="mt-2" />}
      {end && tone && (
        <p className={cn("mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold", tone.chip)}>
          <tone.Icon aria-hidden="true" className="size-3.5" />
          <span className="sr-only">Ends at: </span>{end.label}
        </p>
      )}
      {item.children.length > 0 && (
        <button type="button" onClick={onToggle} aria-expanded={open}
          className={cn(EXPANDER_BUTTON, "mt-2.5 flex w-full justify-between gap-2 print:hidden")}>
          <ChevronDown aria-hidden="true" className={cn("order-last size-4 shrink-0 transition-transform", !open && "-rotate-90")} />
          {open ? "Hide owners" : `Show ${hidden} ${hidden === 1 ? "owner" : "owners"}`}
          <span className="sr-only"> of {name}</span>
        </button>
      )}
    </div>
  );
}

function Branch({ item }: { item: TreeItem }) {
  const [open, setOpen] = useState(true);
  return (
    <li className="org-node">
      <Box item={item} open={open} onToggle={() => setOpen((o) => !o)} />
      {/* Closed branches stay in the page, hidden on screen, so printing shows every owner */}
      {item.children.length > 0 && (
        <ul className="org-children" data-closed={!open || undefined}>
          {item.children.map((child, i) => <Branch key={i} item={child} />)}
        </ul>
      )}
    </li>
  );
}

/** One accessible structure (nested lists): a top-down chart on wide screens, an
 * indented list on phones, for screen readers and in print. */
export function OwnershipTree({ root }: { root: TreeItem }) {
  return (
    <InView className="org-draw org-scroll -mx-4 overflow-x-auto px-4 pb-2">
      <ul className="org-tree" aria-label="Ownership chain, from this company up to its owners">
        <Branch item={root} />
      </ul>
    </InView>
  );
}
