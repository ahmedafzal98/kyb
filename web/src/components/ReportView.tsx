import { BetaNotice } from "./BetaNotice";
import { BusinessCard } from "./report/BusinessCard";
import { FlagGroups } from "./report/FlagGroups";
import { KeepDigging } from "./report/KeepDigging";
import { OwnershipTree, TreeLegend, type TreeItem } from "./report/OwnershipTree";
import { PeopleCards } from "./report/PeopleCards";
import { SanctionsPanel, groupByEntry } from "./report/SanctionsPanel";
import { TimelineView } from "./report/TimelineView";
import { Reveal } from "./report/Reveal";
import { StickyHeader } from "./report/StickyHeader";
import { Term } from "./report/Term";
import { VerdictCard } from "./report/VerdictCard";
import { ReportFeedback } from "./report/ReportFeedback";
import { WaitlistForm } from "./report/WaitlistForm";
import { RememberCompany } from "./RecentSearches";
import { StatusChip } from "./StatusChip";
import { Expander } from "./Expander";
import { companyTypeName } from "@/lib/companyType";
import { countryOf, endOf } from "@/lib/ownershipView";
import { summaryText } from "@/lib/summary";
import { Fact, Section } from "./Section";
import {
  ceasedLabel, checkedLine, checkedSummary, plainWording, companyUrl, formatAge, formatDate, formatDateTime,
  formatTimeRange, isLimitedPartnership, sortFlags, statusLabel,
} from "@/lib/format";
import { groupOfficers, nameMap } from "@/lib/people";
import type { OwnershipNode, Report } from "@/lib/types";

export { DISCLAIMER } from "@/lib/summary";
export const WATCH_TITLE = "Watch this company: join the waitlist for alerts";
export const WATCH_INTRO = "Email alerts when a company's owners, directors or status change are coming soon. "
  + "Join the waitlist and we will tell you when they start.";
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
    <Section id="summary" title="Company facts" compact className="@container">
      <dl>
        <Fact label="Status">{c.company_status ? statusLabel(c.company_status) : "not available"}</Fact>
        <Fact label="Type">{companyTypeName(c.type)}</Fact>
        <Fact label="Created">{formatDate(c.date_of_creation)} ({formatAge(c.age_months)} old)</Fact>
        {c.date_of_cessation && <Fact label={ceasedLabel(c.company_status)}>{formatDate(c.date_of_cessation)}</Fact>}
        {c.dissolution && (
          <Fact label={c.dissolution.kind === "compulsory_strike_off" ? <Term id="compulsoryStrikeOff">How it ended</Term>
            : c.dissolution.kind === "voluntary_strike_off" ? <Term id="voluntaryStrikeOff">How it ended</Term> : "How it ended"}>
            {c.dissolution.description}.{" "}
            <a href={c.dissolution.link} className="link font-semibold" target="_blank" rel="noopener noreferrer">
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
      <p className="mt-3 text-sm">
        <a href={companyUrl(c.company_number)} className="link font-semibold" target="_blank" rel="noopener noreferrer">
          See this company on Companies House<span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
    </Section>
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
    <Section id="timeline" title={`What changed in the last ${report.timeline.months} months`}>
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
    <section aria-labelledby="source-title" className="rounded-[18px] border bg-card p-5 text-sm print:rounded-none print:border-0 print:p-0">
      <h2 id="source-title" className="font-semibold text-foreground">Data source</h2>
      <p className="mt-2 text-muted-foreground">
        Companies House, fetched {formatTimeRange(d?.oldest_fetched_at, d?.newest_fetched_at)}
        {d && d.cached_responses > 0 && " (some from our 24-hour cache)"}.
        {s.checked && s.list_published_on && ` UK Sanctions List, published ${formatDate(s.list_published_on)}.`}
      </p>
      <a href={companyUrl(report.company.company_number)} target="_blank" rel="noopener noreferrer"
        className="link mt-3 inline-block font-semibold">
        View this company on Companies House<span className="sr-only"> (opens in a new tab)</span>
      </a>
    </section>
  );
}

function Footer({ report }: { report: Report }) {
  return (
    <footer className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]" data-report-footer>
      <p className="rounded-xl bg-secondary px-4 py-3.5 text-[13px] text-slate-700 print:bg-white print:p-0 print:text-black" data-disclaimer>{DISCLAIMER}</p>
      <Expander label="about this report and its limits">
        <p className="text-muted-foreground">Report made {formatDateTime(report.generated_at)}.</p>
        <h2 className="mt-3 font-semibold text-foreground">Limitations</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">{report.limitations.map((l) => <li key={l}>{plainWording(l)}</li>)}</ul>
      </Expander>
    </footer>
  );
}

export function ReportView({ report }: { report: Report }) {
  const c = report.company;
  const counted = report.red_flags.filter((f) => f.severity !== "info").length;
  const counts = {
    flags: counted,
    people: groupOfficers(report.active_officers).length,
    changes: report.timeline.events.length,
    sanctions: report.sanctions.checked ? groupByEntry(report.sanctions.matches).length : null,
  };
  return (
    <article>
      <StickyHeader name={c.company_name} number={c.company_number} status={c.company_status} type={companyTypeName(c.type)}
        level={report.risk.level} counts={counts} summary={summaryText(report)}
        ended={c.date_of_cessation ? `${ceasedLabel(c.company_status)} ${formatDate(c.date_of_cessation)}` : null}
        refreshHref={`/company/${c.company_number}?refresh=1`} checked={checkedLine(report)} />
      <div className="mx-auto max-w-[1240px] space-y-6 px-4 pb-16 pt-6 sm:px-8 sm:pt-7 print:px-0">
        {/* On phones the header band is short, so these chips show here */}
        <div className="flex flex-wrap items-center gap-2 text-sm md:hidden print:hidden">
          <span className="text-muted-foreground">No. {c.company_number}</span>
          <StatusChip status={c.company_status} />
          {c.date_of_cessation && <span className="text-muted-foreground">{ceasedLabel(c.company_status)} {formatDate(c.date_of_cessation)}</span>}
          <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground">{companyTypeName(c.type)}</span>
        </div>
        <BetaNotice />
        {/* What the company says it does: before the verdict, and never part of the score */}
        {report.business && <BusinessCard business={report.business} />}
        <VerdictCard report={report} />
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_21.5rem]">
          <div className="min-w-0 space-y-6">
            {/* Also the order in print and in the copied summary */}
            <Reveal><Flags report={report} /></Reveal>
            <Reveal><Ownership report={report} /></Reveal>
            <Reveal><Sanctions report={report} /></Reveal>
            <Reveal><People report={report} /></Reveal>
            <Reveal><Timeline report={report} /></Reveal>
            <Reveal><Summary report={report} /></Reveal>
          </div>
          <aside className="min-w-0 space-y-4" aria-label="More about this company">
            <KeepDigging report={report} />
            {/* Alerts do not exist yet: this is a waitlist, and says so */}
            <WaitlistForm id="watch" tone="tint" initialInterest="monitoring" title={WATCH_TITLE} intro={WATCH_INTRO} />
            <ReportFeedback companyType={c.type} riskLevel={report.risk.level} stacked />
            <DataSource report={report} />
          </aside>
        </div>
        <Footer report={report} />
        <RememberCompany name={c.company_name} number={c.company_number} />
      </div>
    </article>
  );
}
