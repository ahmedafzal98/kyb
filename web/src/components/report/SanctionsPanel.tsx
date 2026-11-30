import { ExternalLink, OctagonX, ShieldCheck, ShieldQuestion, TriangleAlert } from "lucide-react";

import { Expander } from "@/components/Expander";
import { formatDate, plainWording, sentenceCase, words } from "@/lib/format";
import { displayPersonName, withDisplayNames } from "@/lib/people";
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

/** One list entry can match on several things: the company number, the name, a previous name. */
export function groupByEntry(matches: SanctionsMatch[]): SanctionsMatch[][] {
  const groups = new Map<string, SanctionsMatch[]>();
  for (const m of matches) groups.set(m.list_entry_id, [...(groups.get(m.list_entry_id) ?? []), m]);
  return [...groups.values()];
}

/** "company number", "a previous name (MELLI IRAN PLC)", "the name of a director (Jane Smith, 91% similar)" */
export function matchedOnText(m: SanctionsMatch, names: Map<string, string> = new Map()): string {
  if (m.matched_on === "company_number") return m.who === "the company" ? "company number" : `the company number of ${m.who} (${m.subject_name})`;
  const name = withDisplayNames(m.subject_name, names) + (m.similarity < 100 ? `, ${m.similarity}% similar` : "");
  if (m.who === "a previous name of the company") return `a previous name (${name})`;
  if (m.who === "the company") return `the company name (${name})`;
  return `the name of ${m.who} (${name})`;
}

function joinAnd(parts: string[]): string {
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0] ?? "";
}

function MatchCard({ group, names }: { group: SanctionsMatch[]; names: Map<string, string> }) {
  const strong = group.some((m) => m.result === "match");
  const first = group[0];
  const records = [...new Map(group.map((m) => [`${m.who}|${m.subject_name}`, m])).values()];
  const people = group.filter((m) => m.dob_comparison !== "not_applicable" && m.matched_on !== "company_number");
  const listNames = [...new Set(group.map((m) => m.list_name).filter(Boolean))];
  return (
    <li className={cn("rounded-xl border p-4 print:break-inside-avoid", strong ? "border-high-border bg-high-soft" : "border-medium-border bg-medium-soft")}>
      <p className={cn("flex items-center gap-2 font-semibold", strong ? "text-high-text" : "text-medium-text")}>
        {strong ? <OctagonX aria-hidden="true" className="size-5" /> : <TriangleAlert aria-hidden="true" className="size-5" />}
        {strong ? "Strong possible match" : "Possible match"}: needs a person to confirm
      </p>
      <div className="mt-3 grid gap-3 @lg:grid-cols-2">
        <div className="rounded-lg border bg-card p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Our record</p>
          {records.map((m, i) => (
            <div key={i} className={cn(i > 0 && "mt-2")}>
              <p className="mt-1 font-semibold text-foreground">{withDisplayNames(m.subject_name, names)}</p>
              <p className="text-sm text-muted-foreground">{sentenceCase(m.who)}</p>
            </div>
          ))}
        </div>
        <div className="rounded-lg border bg-card p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">UK Sanctions List entry</p>
          <p className="mt-1 font-semibold text-foreground">{listNames.join(" / ") || "Name not given"}</p>
          <p className="text-sm text-muted-foreground">Entry {first.list_entry_id}{first.designated_on && ` · designated ${listDate(first.designated_on)}`}</p>
        </div>
      </div>
      <dl className="mt-3 grid gap-x-4 gap-y-1 text-sm @lg:grid-cols-[10rem_1fr]">
        <dt className="font-medium text-foreground">Matched on</dt>
        <dd>{sentenceCase(joinAnd(group.map((m) => matchedOnText(m, names))))}</dd>
        {people.length > 0 && (
          <>
            <dt className="font-medium text-foreground">Date of birth</dt>
            <dd>{DOB_TEXT[people[0].dob_comparison] ?? words(people[0].dob_comparison)}</dd>
          </>
        )}
        <dt className="font-medium text-foreground">Regime</dt>
        <dd>{first.regime ?? "not given"}</dd>
      </dl>
    </li>
  );
}

export function SanctionsPanel({ report, names }: { report: Report; names: Map<string, string> }) {
  const s = report.sanctions;
  const strong = s.matches.some((m) => m.result === "match");
  const groups = groupByEntry(s.matches);
  const tone = !s.checked ? "medium" : s.matches.length ? (strong ? "high" : "medium") : "low";
  const Icon = !s.checked ? ShieldQuestion : s.matches.length ? (strong ? OctagonX : TriangleAlert) : ShieldCheck;
  const title = !s.checked ? "Sanctions not checked"
    : !s.matches.length ? "No matches on the UK Sanctions List"
      : `${groups.length === 1 ? "A possible match" : `${groups.length} possible matches`}: needs a person to confirm`;
  return (
    <div className="@container">
      <div role="status" className={cn("flex items-start gap-3 rounded-xl border p-4",
        tone === "low" && "border-low-border bg-low-soft text-low-text",
        tone === "medium" && "border-medium-border bg-medium-soft text-medium-text",
        tone === "high" && "border-high-border bg-high-soft text-high-text")}>
        <Icon aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
        <div>
          <p className="text-lg font-semibold">{title}</p>
          <p className="mt-1 text-sm text-foreground">{plainWording(s.summary)}</p>

        </div>
      </div>
      {s.checked && (s.subjects?.length ?? 0) > 0 && (
        <Expander label={`the ${s.names_checked} names we checked`} className="mt-3" contentClassName="mt-2.5">
          <p className="sr-only">{s.names_checked} names checked:</p>
          <ul className="flex flex-wrap gap-1.5">
            {s.subjects!.map((x, i) => (
              <li key={i} className="rounded-full bg-secondary px-2.5 py-1 text-[13px] text-secondary-foreground">
                <span className="font-semibold">{x.kind === "person" ? displayPersonName(x.name) : x.name}</span>
                <span className="text-muted-foreground"> · {x.role}</span>
              </li>
            ))}
          </ul>
        </Expander>
      )}
      {s.matches.length > 0 && (
        <ul className="mt-4 space-y-3">{groups.map((g) => <MatchCard key={g[0].list_entry_id} group={g} names={names} />)}</ul>
      )}
      <p className="mt-3 text-sm">
        <a href={SEARCH_TOOL} target="_blank" rel="noopener noreferrer" className="link inline-flex items-center gap-1 font-semibold">
          Search the UK Sanctions List on GOV.UK<ExternalLink aria-hidden="true" className="size-3.5" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
    </div>
  );
}
