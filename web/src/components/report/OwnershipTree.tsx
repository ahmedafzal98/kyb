"use client";

import { Building2, ChevronDown, CircleHelp, Globe, Landmark, Repeat, ShieldAlert, UserRound } from "lucide-react";
import { useState } from "react";

import { companyUrl, sentenceCase } from "@/lib/format";
import { type EndTone, countNodes } from "@/lib/ownershipView";
import { displayPersonName } from "@/lib/people";
import type { OwnershipNode } from "@/lib/types";
import { cn } from "@/lib/utils";

import { ControlSummary } from "./ControlSummary";

export interface TreeItem {
  node: OwnershipNode;
  country: string | null;
  end: { label: string; tone: EndTone } | null;
  children: TreeItem[];
}

const TONE: Record<EndTone, { Icon: typeof Globe; chip: string; box: string }> = {
  person: { Icon: UserRound, chip: "bg-info-soft text-info-text", box: "border-info-border" },
  listed: { Icon: Landmark, chip: "bg-low-soft text-low-text", box: "border-low-border" },
  overseas: { Icon: Globe, chip: "bg-medium-soft text-medium-text", box: "border-medium-border" },
  secrecy: { Icon: ShieldAlert, chip: "bg-high-soft text-high-text", box: "border-high-border" },
  unexplained: { Icon: CircleHelp, chip: "bg-high-soft text-high-text", box: "border-high-border" },
  loop: { Icon: Repeat, chip: "bg-medium-soft text-medium-text", box: "border-medium-border" },
  neutral: { Icon: CircleHelp, chip: "bg-muted text-foreground", box: "border-border" },
};

function Box({ item, open, onToggle }: { item: TreeItem; open: boolean; onToggle: () => void }) {
  const { node, country, end } = item;
  const tone = end ? TONE[end.tone] : null;
  const name = (node.end === "person" ? displayPersonName(node.company_name) : node.company_name) || "Name not available";
  const hidden = item.children.reduce((n, c) => n + countNodes(c.node), 0);
  return (
    <div className={cn("org-box rounded-xl border bg-card p-3 text-left shadow-xs print:shadow-none", tone?.box ?? "border-border")}>
      <div className="flex items-start gap-2">
        <span aria-hidden="true" className="mt-0.5 text-muted-foreground">
          {node.end === "person" ? <UserRound className="size-4" /> : <Building2 className="size-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-snug text-foreground">{name}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {node.company_number && (
              <a href={companyUrl(node.company_number)} target="_blank" rel="noopener noreferrer" className="underline">
                {node.company_number}<span className="sr-only"> on Companies House (opens in a new tab)</span>
              </a>
            )}
            {country && (
              <span className="rounded border px-1.5 py-px font-medium text-foreground">
                <span className="sr-only">Country: </span>{country}
              </span>
            )}
            {node.status && node.status !== "active" && (
              <span className="rounded bg-muted px-1.5 py-px font-medium text-foreground">{sentenceCase(node.status.replace(/-/g, " "))}</span>
            )}
          </p>
        </div>
      </div>
      <ControlSummary codes={node.control} className="mt-2 text-xs" />
      {end && tone && (
        <p className={cn("mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold", tone.chip)}>
          <tone.Icon aria-hidden="true" className="size-3.5" />
          <span className="sr-only">Ends at: </span>{end.label}
        </p>
      )}
      {item.children.length > 0 && (
        <button type="button" onClick={onToggle} aria-expanded={open}
          className="mt-2 flex items-center gap-1 text-xs font-medium text-primary hover:underline print:hidden">
          <ChevronDown aria-hidden="true" className={cn("size-3.5 transition-transform", !open && "-rotate-90")} />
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
    <li>
      <Box item={item} open={open} onToggle={() => setOpen((o) => !o)} />
      {item.children.length > 0 && open && (
        <ul>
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
    <div className="org-scroll -mx-4 overflow-x-auto px-4 pb-2">
      <ul className="org-tree" aria-label="Ownership chain, from this company up to its owners">
        <Branch item={root} />
      </ul>
    </div>
  );
}
