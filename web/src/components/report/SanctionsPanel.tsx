import { ExternalLink, OctagonX, ShieldCheck, ShieldQuestion, TriangleAlert } from "lucide-react";

import { formatDate, plainWording, words } from "@/lib/format";
import { withDisplayNames } from "@/lib/people";
import type { Report, SanctionsMatch } from "@/lib/types";
import { cn } from "@/lib/utils";

export const SEARCH_TOOL = "https://search-uk-sanctions-list.service.gov.uk/";

const DOB_TEXT: Record<string, string> = {
  match: "Month and year of birth agree",
  year_only: "Only the year of birth can be compared, and it agrees",
  not_available: "No date of birth to compare",
  not_applicable: "Not applicable: this is a company",
};

/** "01/03/2022" (the list's own format) -> "1 Mar 2022" */
function listDate(value?: string | null): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value ?? "");
  return m ? formatDate(`${m[3]}-${m[2]}-${m[1]}`) : value || "not given";
}

function MatchCard({ m, names }: { m: SanctionsMatch; names: Map<string, string> }) {
  const strong = m.result === "match";
  return (
    <li className={cn("rounded-xl border p-4 print:break-inside-avoid", strong ? "border-high-border bg-high-soft" : "border-medium-border bg-medium-soft")}>
      <p className={cn("flex items-center gap-2 font-semibold", strong ? "text-high-text" : "text-medium-text")}>
        {strong ? <OctagonX aria-hidden="true" className="size-5" /> : <TriangleAlert aria-hidden="true" className="size-5" />}
        {strong ? "Strong possible match" : "Possible match"}: needs a person to confirm
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border bg-card p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Our record</p>
          <p className="mt-1 font-semibold text-foreground">{withDisplayNames(m.subject_name, names)}</p>
          <p className="text-sm text-muted-foreground">{words(m.who).replace(/^./, (c) => c.toUpperCase())}</p>
        </div>
        <div className="rounded-lg border bg-card p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">UK Sanctions List entry</p>
          <p className="mt-1 font-semibold text-foreground">{m.list_name ?? "Name not given"}</p>
          <p className="text-sm text-muted-foreground">Entry {m.list_entry_id}{m.designated_on && ` · designated ${listDate(m.designated_on)}`}</p>
        </div>
      </div>
      <dl className="mt-3 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[10rem_1fr]">
        <dt className="font-medium text-foreground">Matched on</dt>
        <dd>{m.matched_on === "company_number" ? "The company number is given in the list entry" : `Name, ${m.similarity}% similar`}</dd>
        <dt className="font-medium text-foreground">Date of birth</dt>
        <dd>{DOB_TEXT[m.dob_comparison] ?? words(m.dob_comparison)}</dd>
        <dt className="font-medium text-foreground">Regime</dt>
        <dd>{m.regime ?? "not given"}</dd>
      </dl>
    </li>
  );
}

export function SanctionsPanel({ report, names }: { report: Report; names: Map<string, string> }) {
  const s = report.sanctions;
  const strong = s.matches.some((m) => m.result === "match");
  const tone = !s.checked ? "medium" : s.matches.length ? (strong ? "high" : "medium") : "low";
  const Icon = !s.checked ? ShieldQuestion : s.matches.length ? (strong ? OctagonX : TriangleAlert) : ShieldCheck;
  const title = !s.checked ? "Sanctions not checked"
    : !s.matches.length ? "No matches on the UK Sanctions List"
      : `${s.matches.length === 1 ? "A possible match" : `${s.matches.length} possible matches`}: needs a person to confirm`;
  return (
    <>
      <div role="status" className={cn("flex items-start gap-4 rounded-xl border p-5",
        tone === "low" && "border-low-border bg-low-soft text-low-text",
        tone === "medium" && "border-medium-border bg-medium-soft text-medium-text",
        tone === "high" && "border-high-border bg-high-soft text-high-text")}>
        <Icon aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
        <div>
          <p className="text-lg font-semibold">{title}</p>
          <p className="mt-1 text-sm text-foreground">{plainWording(s.summary)}</p>
          {s.checked && (
            <p className="mt-1 text-sm text-foreground">
              We check the company, its previous names, its officers and its owners, including companies and people further up the ownership chain.
            </p>
          )}
        </div>
      </div>
      {s.matches.length > 0 && (
        <ul className="mt-4 space-y-3">{s.matches.map((m, i) => <MatchCard key={i} m={m} names={names} />)}</ul>
      )}
      <p className="mt-3 text-sm">
        <a href={SEARCH_TOOL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline">
          Search the UK Sanctions List on GOV.UK<ExternalLink aria-hidden="true" className="size-3.5" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
    </>
  );
}
