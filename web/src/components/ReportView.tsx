import { RiskBadge, StatusBadge } from "./Badges";
import { EvidenceList } from "./Evidence";
import { Fact, Section } from "./Section";
import { summariseControl } from "@/lib/control";
import {
  SCORE_BANDS, ceasedLabel, checkedSummary, companyUrl, controlText, formatAge, formatDate, formatDateTime,
  formatTimeRange, hardStopText, isLimitedPartnership, officersHeading, ownersHeading, sentenceCase, sortFlags, words,
} from "@/lib/format";
import { hasLongerReason, headline } from "@/lib/headlines";
import { displayPersonName, groupOfficers, isCompanyRole, nameMap, pscName, withDisplayNames } from "@/lib/people";
import type { Appointments, Flag, OwnershipNode, Report } from "@/lib/types";

export const DISCLAIMER =
  "This report is based on public data from Companies House, which does not verify what companies file, " +
  "and on the UK Sanctions List. It is not legal or compliance advice.";

const SEVERITY_LABEL: Record<Flag["severity"], string> = {
  hard_stop: "Hard stop", high: "High", medium: "Medium", low: "Low", info: "Note",
};
const SEVERITY_STYLE: Record<Flag["severity"], string> = {
  hard_stop: "bg-red-700 text-white", high: "bg-red-100 text-red-900", medium: "bg-amber-100 text-amber-950",
  low: "bg-slate-200 text-slate-900", info: "bg-slate-100 text-slate-800",
};

const JUMP = [["flags", "Red flags"], ["ownership", "Ownership"], ["people", "People"], ["timeline", "Timeline"], ["sanctions", "Sanctions"]] as const;

function Header({ report }: { report: Report }) {
  const c = report.company;
  const hardStop = report.red_flags.find((f) => f.severity === "hard_stop");
  return (
    <header className="pb-8">
      <h1 className="text-3xl font-bold text-slate-900">{c.company_name}</h1>
      <p className="mt-2 flex flex-wrap items-center gap-3 text-slate-700">
        <span>Company number {c.company_number}</span>
        <StatusBadge status={c.company_status} />
        {c.date_of_cessation && <span>{ceasedLabel(c.company_status)} {formatDate(c.date_of_cessation)}</span>}
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <RiskBadge level={report.risk.level} />
        <div>
          <p className="text-lg font-medium text-slate-900">
            {hardStop ? hardStopText(hardStop, c) : `Score ${report.risk.score} of 100`}
          </p>
          <p className="text-sm text-slate-700">
            {hardStop ? `Score ${report.risk.score} of 100 · ` : ""}Score bands: {SCORE_BANDS}
            {hardStop && " · a hard stop is always High"}
          </p>
        </div>
      </div>
      <p className="mt-4 max-w-3xl text-lg text-slate-800">{report.risk.explanation}</p>
      <nav aria-label="Jump to" className="mt-6">
        <p className="text-sm font-semibold text-slate-700">Jump to</p>
        <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {JUMP.map(([id, label]) => (
            <li key={id}><a href={`#${id}`} className="underline">{label}</a></li>
          ))}
        </ul>
      </nav>
    </header>
  );
}

function Flags({ report }: { report: Report }) {
  const flags = sortFlags(report.red_flags);
  const counted = flags.filter((f) => f.severity !== "info");
  const names = nameMap(report);
  return (
    <Section id="flags" title={`Red flags (${counted.length})`}>
      {counted.length === 0 && <p className="text-slate-800">{checkedSummary(report)}</p>}
      <ul className="space-y-3">
        {flags.map((flag) => (
          <li key={flag.code} className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="flex flex-wrap items-center gap-2">
              <span className={`rounded px-2 py-0.5 text-sm font-semibold ${SEVERITY_STYLE[flag.severity]}`}>
                {SEVERITY_LABEL[flag.severity]}
              </span>
              <span className="text-sm text-slate-600">
                {flag.points} {flag.points === 1 ? "point" : "points"}
              </span>
            </p>
            <p className="mt-2 text-slate-900">{headline(flag)}</p>
            <EvidenceList evidence={flag.evidence} fullReason={hasLongerReason(flag) ? flag.reason : undefined} names={names} />
          </li>
        ))}
      </ul>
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
        <Fact label="Status"><span className="capitalize">{words(c.company_status) || "not available"}</span></Fact>
        <Fact label="Type">{words(c.type) || "not available"}</Fact>
        <Fact label="Created">{formatDate(c.date_of_creation)} ({formatAge(c.age_months)} old)</Fact>
        {c.date_of_cessation && <Fact label={ceasedLabel(c.company_status)}>{formatDate(c.date_of_cessation)}</Fact>}
        {c.dissolution && (
          <Fact label="How it ended">
            {c.dissolution.description}.{" "}
            <a href={c.dissolution.link} className="underline" target="_blank" rel="noopener noreferrer">
              Gazette notice<span className="sr-only"> on Companies House (opens in a new tab)</span>
            </a>
          </Fact>
        )}
        <Fact label="Activities (SIC)">
          {c.sic_descriptions.length ? (
            <ul>{c.sic_descriptions.map((s) => <li key={s.code}>{s.code} {s.description}</li>)}</ul>
          ) : isLimitedPartnership(c) ? "not required for this company type" : "not given"}
        </Fact>
        <Fact label="Last accounts made up to">{formatDate(c.accounts.last_made_up_to)}</Fact>
        <Fact label="Next accounts due">{due(c.accounts)}</Fact>
        <Fact label="Next confirmation statement due">{due(c.confirmation_statement)}</Fact>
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

function Ownership({ report }: { report: Report }) {
  return (
    <Section id="ownership" title="Ownership">
      <p className="mb-2 text-slate-800">{report.ownership_summary}</p>
      <ul aria-label="Ownership chain"><TreeNode node={report.ownership} /></ul>
    </Section>
  );
}

function appointmentsText(a: Appointments | null): string {
  if (!a) return "Other companies: not checked";
  const parts = (["active", "dissolved", "other"] as const).filter((k) => a[k]).map((k) => `${a[k]} ${k}`);
  let text = `Other companies: ${a.total}${parts.length ? ` (${parts.join(", ")})` : ""}`;
  if (a.same_group) text += `, ${a.same_group} in the same group`;
  if (a.outside_group.new_last_12_months) text += `, ${a.outside_group.new_last_12_months} new outside the group in 12 months`;
  if (a.short_appointments) text += `, ${a.short_appointments} short`;
  return text;
}

function People({ report }: { report: Report }) {
  const status = report.company.company_status;
  const cards = groupOfficers(report.active_officers);
  const partnership = isLimitedPartnership(report.company);
  return (
    <Section id="people" title="People">
      <h3 className="mb-2 font-semibold text-slate-900">
        {partnership && cards.length === 0 ? "Partners" : `${officersHeading(status)} (${cards.length})`}
      </h3>
      {cards.length === 0 && (
        <p className="text-slate-800">
          {partnership
            ? "A limited partnership has general and limited partners, not directors, and Companies House lists no officers for it here. The people and companies with significant control are shown below."
            : "No officers are listed."}
        </p>
      )}
      <ul className="space-y-2">
        {cards.map((card, i) => {
          const first = card.officers[0];
          const appointments = card.officers.find((o) => o.appointments)?.appointments ?? null;
          return (
            <li key={i} className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="font-medium text-slate-900">{card.name}</p>
              <p className="text-sm text-slate-700">
                {card.label}
                {isCompanyRole(first.role) && " (a company)"}
                {first.nationality && ` · ${first.nationality}`}
                {first.country_of_residence && ` · lives in ${first.country_of_residence}`}
              </p>
              <ul className="text-sm text-slate-700">
                {card.officers.map((o, j) => (
                  <li key={j}>{sentenceCase(words(o.role).replace(/^corporate /, ""))} since {formatDate(o.appointed_on)}</li>
                ))}
              </ul>
              <p className="text-sm text-slate-800">{appointmentsText(appointments)}</p>
              {card.officers.some((o) => o.identity_verification === "not_yet_due") && (
                <p className="text-sm text-slate-700">
                  Identity verification due by {formatDate(card.officers.find((o) => o.identity_verification_due_on)?.identity_verification_due_on)}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <h3 className="mb-2 mt-6 font-semibold text-slate-900">{ownersHeading(status)} ({report.active_pscs.length})</h3>
      {report.active_pscs.length === 0 && (
        <p className="text-slate-800">
          {report.exemptions.length
            ? `None: the company is exempt (${report.exemptions.map((e) => words(e.type)).join(", ")}).`
            : report.psc_statements.length
              ? `None: the company filed a statement (${report.psc_statements.map((s) => words(s.statement)).join(", ")}).`
              : "None filed."}
        </p>
      )}
      <ul className="space-y-2">
        {report.active_pscs.map((p, i) => (
          <li key={i} className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="font-medium text-slate-900">{pscName(p)}</p>
            <p className="text-sm text-slate-700">
              {sentenceCase(words((p.kind ?? "").replace(/-person-with-significant-control$/, "")))}, since {formatDate(p.appointed_on)}
              {p.nationality && ` · ${p.nationality}`}
              {p.country_of_residence && ` · lives in ${p.country_of_residence}`}
            </p>
            {p.natures_of_control.length > 0 && <Control codes={p.natures_of_control} />}
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Filings name people in several formats; show them like everywhere else. */
function eventText(e: { kind: string; description: string }): string {
  const [label, detail] = e.description.split(/: ([\s\S]*)/);
  const aboutPerson = /^(director|secretary|officer)_/.test(e.kind) || /\(individual\)$/.test(label);
  if (!detail || !aboutPerson) return e.description;
  if (e.kind.endsWith("_replaced")) {
    return `${label}: ${detail.replace(/(.+?) (left|joined)/g, (_, n: string, w: string) => `${displayPersonName(n)} ${w}`)}`;
  }
  return `${label}: ${displayPersonName(detail)}`;
}

function Timeline({ report }: { report: Report }) {
  const events = report.timeline.events;
  return (
    <Section id="timeline" title={`Changes in the last ${report.timeline.months} months`}>
      {events.length === 0 ? (
        <p className="text-slate-800">No significant changes (officers, owners, address or name).</p>
      ) : (
        <ol className="space-y-1">
          {events.map((e, i) => (
            <li key={i} className="sm:grid sm:grid-cols-[8rem_1fr] sm:gap-4">
              <time dateTime={e.date} className="font-medium text-slate-700">{formatDate(e.date)}</time>
              <span className="text-slate-900">
                {eventText(e)}{" "}
                <a href={e.link} className="text-sm underline" target="_blank" rel="noopener noreferrer">
                  filing<span className="sr-only"> on Companies House (opens in a new tab)</span>
                </a>
              </span>
            </li>
          ))}
        </ol>
      )}
      {report.timeline.capped && <p className="mt-2 text-sm text-slate-700">Only the most recent filings were read; older changes may be missing.</p>}
    </Section>
  );
}

const DOB_TEXT: Record<string, string> = {
  match: "month and year agree", year_only: "only the year agrees", not_available: "no date of birth to compare",
  not_applicable: "not applicable (a company)",
};

function Sanctions({ report }: { report: Report }) {
  const s = report.sanctions;
  const names = nameMap(report);
  return (
    <Section id="sanctions" title="Sanctions">
      <p className="text-slate-900">{s.summary}</p>
      {s.matches.length > 0 && (
        <ul className="mt-3 space-y-2">
          {s.matches.map((m, i) => (
            <li key={i} className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
              <p className="font-semibold text-slate-900">
                {m.result === "match" ? "Strong possible match" : "Possible match"} for {m.who}: a person must confirm
              </p>
              <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3">
                <dt className="text-slate-600">Name checked</dt><dd>{withDisplayNames(m.subject_name, names)}</dd>
                <dt className="text-slate-600">List entry</dt><dd>{m.list_name} ({m.list_entry_id})</dd>
                <dt className="text-slate-600">Regime</dt><dd>{m.regime}</dd>
                <dt className="text-slate-600">Matched on</dt>
                <dd>{m.matched_on === "company_number" ? "company number" : `name, ${m.similarity}% similar`}</dd>
                <dt className="text-slate-600">Date of birth</dt><dd>{DOB_TEXT[m.dob_comparison] ?? words(m.dob_comparison)}</dd>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Footer({ report }: { report: Report }) {
  const d = report.data_source;
  const fetched = formatTimeRange(d?.oldest_fetched_at, d?.newest_fetched_at);
  return (
    <footer className="border-t border-slate-200 py-8 text-sm text-slate-800">
      <p>
        Data fetched from Companies House: {fetched}
        {d && d.cached_responses > 0 && " (some from our 24-hour cache)"}. Report made {formatDateTime(report.generated_at)}.
      </p>
      <p className="mt-3">
        {/* A plain link: prefetching would fetch fresh data without the visitor asking */}
        <a href={`/company/${report.company.company_number}?refresh=1`} className="inline-block rounded-lg border border-slate-400 px-4 py-2 font-medium text-slate-900 hover:bg-slate-100">
          Refresh with the latest data
        </a>
      </p>
      <p className="mt-6 rounded bg-slate-100 p-3 text-slate-900">{DISCLAIMER}</p>
      <details className="mt-4">
        <summary className="cursor-pointer font-semibold text-slate-900">About this report</summary>
        <h2 className="mt-3 font-semibold text-slate-900">Limitations</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">{report.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
      </details>
    </footer>
  );
}

export function ReportView({ report }: { report: Report }) {
  return (
    <article>
      <Header report={report} />
      <Flags report={report} />
      <Summary report={report} />
      <Ownership report={report} />
      <People report={report} />
      <Timeline report={report} />
      <Sanctions report={report} />
      <Footer report={report} />
    </article>
  );
}
