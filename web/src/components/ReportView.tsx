import { StatusBadge } from "./Badges";
import { FlagGroups } from "./report/FlagGroups";
import { KeyFindings } from "./report/KeyFindings";
import { OwnershipTree, TreeLegend, type TreeItem } from "./report/OwnershipTree";
import { PeopleCards } from "./report/PeopleCards";
import { SanctionsPanel } from "./report/SanctionsPanel";
import { TimelineView } from "./report/TimelineView";
import { Reveal } from "./report/Reveal";
import { StickyHeader } from "./report/StickyHeader";
import { Term } from "./report/Term";
import { VerdictCard } from "./report/VerdictCard";
import { ReportFeedback } from "./report/ReportFeedback";
import { WaitlistForm } from "./report/WaitlistForm";
import { RememberCompany } from "./RecentSearches";
import { StatusChip } from "./StatusChip";
import { companyTypeName } from "@/lib/companyType";
import { countryOf, endOf } from "@/lib/ownershipView";
import { summaryText } from "@/lib/summary";
import { Fact, Section } from "./Section";
import { summariseControl } from "@/lib/control";
import {
  ceasedLabel, checkedSummary, plainWording, companyUrl, controlText, formatAge, formatDate, formatDateTime,
  formatTimeRange, isLimitedPartnership, sentenceCase, sortFlags, statusLabel, words,
} from "@/lib/format";
import { displayPersonName, nameMap } from "@/lib/people";
import type { OwnershipNode, Report } from "@/lib/types";

export { DISCLAIMER } from "@/lib/summary";
import { DISCLAIMER } from "@/lib/summary";

function Flags({ report }: { report: Report }) {
  const counted = report.red_flags.filter((f) => f.severity !== "info");
  return (
    <Section id="flags" title={`Red flags (${counted.length})`}>
      <FlagGroups flags={sortFlags(report.red_flags)} names={[...nameMap(report)]} checked={checkedSummary(report)} company={report.company} />
    </Section>
  );
}

function Summary({ report }: { report: Report }) {
  const c = report.company;
  const due = (f: { next_due: string | null; overdue: boolean }) => (
    <>
      {formatDate(f.next_due)}
      {f.overdue && <strong className="ml-2 text-red-800">overdue</strong>}
    </>
  );
  return (
    <Section id="summary" title="Company summary">
      <dl>
        <Fact label="Status">{c.company_status ? statusLabel(c.company_status) : "not available"}</Fact>
        <Fact label="Type">{companyTypeName(c.type)}</Fact>
        <Fact label="Created">{formatDate(c.date_of_creation)} ({formatAge(c.age_months)} old)</Fact>
        {c.date_of_cessation && <Fact label={ceasedLabel(c.company_status)}>{formatDate(c.date_of_cessation)}</Fact>}
        {c.dissolution && (
          <Fact label={c.dissolution.kind === "compulsory_strike_off" ? <Term id="compulsoryStrikeOff">How it ended</Term>
            : c.dissolution.kind === "voluntary_strike_off" ? <Term id="voluntaryStrikeOff">How it ended</Term> : "How it ended"}>
            {c.dissolution.description}.{" "}
            <a href={c.dissolution.link} className="underline" target="_blank" rel="noopener noreferrer">
              Gazette notice<span className="sr-only"> on Companies House (opens in a new tab)</span>
            </a>
          </Fact>
        )}
        <Fact label={<Term id="sic">Activities (SIC)</Term>}>
          {c.sic_descriptions.length ? (
            <ul>{c.sic_descriptions.map((s) => <li key={s.code}>{s.code} {s.description}</li>)}</ul>
          ) : isLimitedPartnership(c) ? "not required for this company type" : "not given"}
        </Fact>
        <Fact label="Last accounts made up to">{c.accounts.last_made_up_to ? formatDate(c.accounts.last_made_up_to) : "None filed"}</Fact>
        <Fact label="Next accounts due">{due(c.accounts)}</Fact>
        <Fact label={<Term id="confirmationStatement">Next confirmation statement due</Term>}>{due(c.confirmation_statement)}</Fact>
        <Fact label="Registered office">{c.registered_office_address || "not available"}</Fact>
        <Fact label="Previous names">
          {c.previous_company_names.length ? (
            <ul>
              {c.previous_company_names.map((n) => (
                <li key={`${n.name}-${n.ceased_on}`}>{n.name} (until {formatDate(n.ceased_on)})</li>
              ))}
            </ul>
          ) : "none"}
        </Fact>
      </dl>
      <p className="mt-3">
        <a href={companyUrl(c.company_number)} className="underline" target="_blank" rel="noopener noreferrer">
          See this company on Companies House<span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
    </Section>
  );
}

const END_TEXT: Record<string, string> = {
  person: "an individual",
  exemption: "a listed company (exempt from the PSC register)",
  statement: "a statement that no owner can be identified",
  non_uk: "a company registered outside the UK",
  high_risk_jurisdiction: "a company in a high-risk or secrecy jurisdiction",
  uk_no_number: "a UK owner without a usable company number",
  jurisdiction_unclear: "an owner with an unclear place of registration",
  number_mismatch: "an owner whose name does not match its company number",
  not_found: "a company number that was not found",
  legal_person: "a legal person (for example a government body)",
  protected: "an owner whose details are protected",
  circular: "a loop back into the chain",
  depth_limit: "the depth limit (not followed further)",
  unexplained: "unexplained: no owner, statement or exemption",
  other: "another kind of owner",
};

function Control({ codes }: { codes: string[] }) {
  return (
    <div className="text-sm text-slate-700">
      <p>{sentenceCase(summariseControl(codes))}</p>
      <details>
        <summary className="cursor-pointer">details</summary>
        <ul className="list-disc pl-5">{codes.map((c) => <li key={c}>{controlText([c])}</li>)}</ul>
      </details>
    </div>
  );
}

function TreeNode({ node }: { node: OwnershipNode }) {
  return (
    <li className="mt-2">
      <div className="rounded border-l-4 border-slate-300 bg-white py-1.5 pl-3">
        <span className="font-medium text-slate-900">
          {(node.end === "person" ? displayPersonName(node.company_name) : node.company_name) || "name not available"}
        </span>
        {node.company_number && <span className="text-slate-600"> ({node.company_number})</span>}
        {node.status && node.status !== "active" && <span className="ml-2"><StatusBadge status={node.status} /></span>}
        {node.control.length > 0 && <Control codes={node.control} />}
        {node.end && (
          <p className="text-sm text-slate-800">
            Ends at {END_TEXT[node.end] ?? words(node.end)}
            {node.detail && `: ${words(node.detail)}`}
          </p>
        )}
      </div>
      {node.children.length > 0 && <ul className="ml-4 border-l border-dashed border-slate-300 pl-3">{node.children.map((child, i) => <TreeNode key={i} node={child} />)}</ul>}
    </li>
  );
}

function treeItems(node: OwnershipNode, report: Report): TreeItem {
  return { node, country: countryOf(node, report), end: endOf(node), children: node.children.map((c) => treeItems(c, report)) };
}

function Ownership({ report }: { report: Report }) {
  return (
    <Section id="ownership" title="Who owns it" aside={<TreeLegend />}>
      <p className="mb-4 text-muted-foreground">{report.ownership_summary}</p>
      <OwnershipTree root={treeItems(report.ownership, report)} />
    </Section>
  );
}

function People({ report }: { report: Report }) {
  return (
    <Section id="people" title="People">
      <PeopleCards report={report} />
    </Section>
  );
}

function Timeline({ report }: { report: Report }) {
  return (
    <Section id="timeline" title={`Changes in the last ${report.timeline.months} months`}>
      <TimelineView report={report} />
    </Section>
  );
}

function Sanctions({ report }: { report: Report }) {
  return (
    <Section id="sanctions" title="Sanctions">
      <SanctionsPanel report={report} names={nameMap(report)} />
    </Section>
  );
}

function DataSource({ report }: { report: Report }) {
  const d = report.data_source;
  const s = report.sanctions;
  return (
    <section aria-labelledby="source-title" className="rounded-2xl border bg-card p-5 text-sm shadow-xs print:shadow-none">
      <h2 id="source-title" className="font-semibold text-foreground">Data source</h2>
      <p className="mt-2 text-muted-foreground">
        Companies House, fetched {formatTimeRange(d?.oldest_fetched_at, d?.newest_fetched_at)}
        {d && d.cached_responses > 0 && " (some from our 24-hour cache)"}.
        {s.checked && s.list_published_on && ` UK Sanctions List, published ${formatDate(s.list_published_on)}.`}
      </p>
      <a href={companyUrl(report.company.company_number)} target="_blank" rel="noopener noreferrer"
        className="mt-3 inline-block font-medium text-primary underline">
        View this company on Companies House<span className="sr-only"> (opens in a new tab)</span>
      </a>
    </section>
  );
}

function Footer({ report }: { report: Report }) {
  return (
    <footer className="space-y-3 text-sm">
      <p className="rounded-xl bg-secondary p-4 text-foreground">{DISCLAIMER}</p>
      <details>
        <summary className="cursor-pointer font-semibold text-foreground">About this report</summary>
        <p className="mt-2 text-muted-foreground">Report made {formatDateTime(report.generated_at)}.</p>
        <h2 className="mt-3 font-semibold text-foreground">Limitations</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">{report.limitations.map((l) => <li key={l}>{plainWording(l)}</li>)}</ul>
      </details>
    </footer>
  );
}

export function ReportView({ report }: { report: Report }) {
  const c = report.company;
  const counted = report.red_flags.filter((f) => f.severity !== "info").length;
  return (
    <article>
      <StickyHeader name={c.company_name} number={c.company_number} status={c.company_status} type={companyTypeName(c.type)}
        level={report.risk.level} flags={counted} summary={summaryText(report)}
        ended={c.date_of_cessation ? `${ceasedLabel(c.company_status)} ${formatDate(c.date_of_cessation)}` : null}
        refreshHref={`/company/${c.company_number}?refresh=1`} generatedAt={formatDateTime(report.generated_at)} />
      <div className="mx-auto max-w-[1200px] space-y-6 px-4 py-6 sm:px-6">
        {/* On phones the header band is short, so these chips show here */}
        <div className="flex flex-wrap items-center gap-2 text-sm md:hidden print:hidden">
          <span className="text-muted-foreground">No. {c.company_number}</span>
          <StatusChip status={c.company_status} />
          {c.date_of_cessation && <span className="text-muted-foreground">{ceasedLabel(c.company_status)} {formatDate(c.date_of_cessation)}</span>}
          <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground">{companyTypeName(c.type)}</span>
        </div>
        <VerdictCard report={report} />
        <KeyFindings report={report} />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-6">
            <Reveal><Flags report={report} /></Reveal>
            <Reveal><Summary report={report} /></Reveal>
          </div>
          <aside className="min-w-0 space-y-6" aria-label="Sanctions and data source">
            <Reveal><Sanctions report={report} /></Reveal>
            <Reveal><DataSource report={report} /></Reveal>
          </aside>
        </div>
        <Reveal><Ownership report={report} /></Reveal>
        <div className="grid gap-6 lg:grid-cols-2">
          <Reveal><People report={report} /></Reveal>
          <Reveal><Timeline report={report} /></Reveal>
        </div>
        <ReportFeedback companyType={c.type} riskLevel={report.risk.level} />
        <WaitlistForm />
        <Footer report={report} />
        <RememberCompany name={c.company_name} number={c.company_number} />
      </div>
    </article>
  );
}
