import { Building2, Globe, MapPin, OctagonX, TriangleAlert } from "lucide-react";

import { InView } from "./InView";
import { Term } from "./Term";
import { ControlSummary } from "./ControlSummary";
import { StateOwnerBadge } from "./StateOwnerBadge";
import { formatDate, isLimitedPartnership, officersHeading, ownersHeading, roleName, sentenceCase, tidyTitle, words } from "@/lib/format";
import { type PersonBadge, badgesFor, initials } from "@/lib/personFlags";
import { groupOfficers, isCompanyRole, isIndividualKind, ownerFor, ownerRole, pscName } from "@/lib/people";
import type { Appointments, Report } from "@/lib/types";
import { cn } from "@/lib/utils";

function Avatar({ name, company }: { name: string; company: boolean }) {
  return (
    <span aria-hidden="true" className={cn("flex size-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
      company ? "bg-muted text-muted-foreground" : "bg-accent text-accent-foreground")}>
      {company ? <Building2 className="size-5" /> : initials(name)}
    </span>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground">{children}</span>;
}

function Badges({ badges }: { badges: PersonBadge[] }) {
  if (!badges.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Flags about this person">
      {badges.map((b) => {
        const severe = b.severity === "hard_stop" || b.severity === "high";
        const Icon = b.severity === "hard_stop" ? OctagonX : TriangleAlert;
        return (
          <li key={b.code} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold",
            severe ? "bg-high-soft text-high-text" : "bg-medium-soft text-medium-text")}>
            <Icon aria-hidden="true" className="size-3.5" /> {b.text}
          </li>
        );
      })}
    </ul>
  );
}

/** "TESCO PLC" -> "Tesco": a short name for the company's group. */
export function groupLabel(companyName: string): string {
  const words = companyName.split(/\s+/).filter((w) => !/^the$/i.test(w));
  const first = words[0] ?? "";
  return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
}

/** Companies that are neither active nor dissolved: closed, or in liquidation,
 * administration or another insolvency process. */
export const OTHER_STATUS = "closed or in insolvency";

/** "LLP designated member since 1 Jan 2020" */
export function roleSince(role: string | null, appointed: string | null): string {
  return `${sentenceCase(roleName(role).replace(/ \(a company\)$/, ""))} since ${formatDate(appointed)}`;
}

/** Other companies as a stacked bar: the same group (calm), then companies outside the
 * group, where only dissolved ones use a warning colour. The numbers are also in words. */
export function OtherCompaniesBar({ a, group }: { a: Appointments | null; group: string }) {
  if (!a) return <p className="mt-3 text-xs text-muted-foreground">Other companies: not checked</p>;
  const out = a.outside_group;
  // Older reports may lack the outside-group split: then everything counts as outside
  const outActive = out.active ?? a.active;
  const outDissolved = out.dissolved ?? a.dissolved;
  const outOther = out.other ?? a.other;
  const outTotal = out.total ?? a.total;
  const outParts = [[outActive, "active"], [outDissolved, "dissolved"], [outOther, OTHER_STATUS]].filter(([n]) => n) as [number, string][];
  const outText = outParts.map(([n, w]) => `${n} ${w}`).join(", ");
  const total = `${a.total} other ${a.total === 1 ? "company" : "companies"}`;
  const text = !a.total ? "No other companies"
    : a.same_group
      ? `${total}: ${a.same_group} in the same group (${group})` + (outTotal ? `, ${outTotal} outside it (${outText})` : "")
      : `${total} (${outText})`;
  // "outside" only means something when some companies are in the same group
  const outside = a.same_group ? "outside, " : "";
  const segments = [
    { key: "group", n: a.same_group, colour: "var(--tint-strong)", label: `same group (${group})` },
    { key: "active", n: outActive, colour: "var(--signal)", label: `${outside}active` },
    { key: "dissolved", n: outDissolved, colour: "var(--midnight)", label: `${outside}dissolved` },
    { key: "other", n: outOther, colour: "#94a3b8", label: `${outside}${OTHER_STATUS}` },
  ].filter((s) => s.n > 0);
  return (
    <div className="mt-3">
      <p className="text-sm font-semibold text-foreground">{text}</p>
      {a.total > 0 && (
        <>
          <div className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true" data-testid="companies-bar">
            {segments.map((s) => (
              <span key={s.key} data-segment={s.key} style={{ width: `${(s.n / a.total) * 100}%`, background: s.colour }} />
            ))}
          </div>
          <p className="mt-1.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground" aria-hidden="true">
            {segments.map((s) => (
              <span key={s.key} className="inline-flex items-center gap-1">
                <span className="inline-block size-2 rounded-full" style={{ background: s.colour }} />{s.label}
              </span>
            ))}
          </p>
        </>
      )}
    </div>
  );
}

function Place({ nationality, residence }: { nationality?: string | null; residence?: string | null }) {
  if (!nationality && !residence) return null;
  return (
    <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
      {nationality && <span className="inline-flex items-center gap-1"><Globe aria-hidden="true" className="size-3.5" />{nationality.split(/\s*,\s*/).map(tidyTitle).join(", ")}</span>}
      {residence && <span className="inline-flex items-center gap-1"><MapPin aria-hidden="true" className="size-3.5" />Lives in {tidyTitle(residence)}</span>}
    </p>
  );
}

export function PeopleCards({ report }: { report: Report }) {
  const status = report.company.company_status;
  const cards = groupOfficers(report.active_officers);
  const partnership = isLimitedPartnership(report.company);
  const members = report.active_officers.length > 0 && report.active_officers.every((o) => /^(corporate-)?llp-/.test(o.role ?? ""));
  const heading = members ? officersHeading(status).replace("Officers", "Members").replace("officers", "members") : officersHeading(status);
  return (
    <InView className="grow-bars">
      <h3 className="mb-3 font-semibold text-foreground">
        {partnership && cards.length === 0 ? "Partners" : `${heading} (${cards.length})`}
      </h3>
      {cards.length === 0 && (
        <p className="text-foreground">
          {partnership
            ? "A limited partnership has general and limited partners, not directors, and Companies House lists no officers for it here. The people and companies with significant control are shown below."
            : "No officers are listed."}
        </p>
      )}
      <ul className="grid items-start gap-3.5 md:grid-cols-2">
        {cards.map((card, i) => {
          const company = isCompanyRole(card.officers[0].role);
          const owner = ownerFor(card, report.active_pscs);
          const nationality = card.officers.find((o) => o.nationality)?.nationality;
          const residence = card.officers.find((o) => o.country_of_residence)?.country_of_residence;
          const appointments = card.officers.find((o) => o.appointments)?.appointments ?? null;
          const badges = [...badgesFor(report, card.officers.map((o) => o.name), "officer", card.name),
            ...(owner ? badgesFor(report, [owner.name], "owner", card.name) : [])]
            .filter((b, j, all) => all.findIndex((x) => x.code === b.code) === j);
          const roles = [...card.label.split(/, | and /), ...(owner ? [ownerRole(owner)] : [])];
          const due = card.officers.find((o) => o.identity_verification === "not_yet_due")?.identity_verification_due_on;
          return (
            <li key={i} id={`person-${i}`} className="scroll-mt-40 rounded-[14px] border bg-card p-4 print:break-inside-avoid">
              <div className="flex gap-3">
                <Avatar name={card.name} company={company} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-foreground">{card.name}</p>
                  <p className="sr-only">Roles: {roles.join(", ")}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5" aria-hidden="true">
                    {roles.map((role) => <Chip key={role}>{role}</Chip>)}
                    {company && <Chip>A company</Chip>}
                  </div>
                  <Place nationality={nationality} residence={residence} />
                  <p className="mt-1 text-xs text-muted-foreground">
                    {card.officers.map((o) => roleSince(o.role, o.appointed_on)).join(" · ")}
                  </p>
                  {due && <p className="mt-1 text-xs text-muted-foreground">Identity verification due by {formatDate(due)}</p>}
                  {owner && <ControlSummary codes={owner.natures_of_control} className="mt-2 text-sm" />}
                </div>
              </div>
              <OtherCompaniesBar a={appointments} group={groupLabel(report.company.company_name)} />
              <Badges badges={badges} />
            </li>
          );
        })}
      </ul>

      <h3 className="mb-3 mt-8 font-semibold text-foreground">
        {ownersHeading(status)} ({report.active_pscs.length}) <Term id="psc"><span className="sr-only">PSC</span></Term>
      </h3>
      {report.active_pscs.length === 0 && (
        <p className="text-foreground">
          {report.exemptions.length
            ? `None: the company is exempt (${report.exemptions.map((e) => words(e.type)).join(", ")}).`
            : report.psc_statements.length
              ? `None: the company filed a statement (${report.psc_statements.map((s) => words(s.statement)).join(", ")}).`
              : "None filed."}
        </p>
      )}
      <ul className="grid items-start gap-3.5 md:grid-cols-2">
        {report.active_pscs.map((p, i) => {
          const merged = cards.findIndex((card) => ownerFor(card, report.active_pscs) === p);
          if (merged >= 0) {
            // Already shown with their officer roles: point to that card instead of repeating it
            return (
              <li key={i} className="flex items-center gap-3 rounded-[14px] border border-dashed bg-card px-4 py-3 text-sm">
                <Avatar name={cards[merged].name} company={false} />
                <span>
                  <span className="font-semibold text-foreground">{cards[merged].name}</span>
                  <span className="text-muted-foreground"> is also an officer: </span>
                  <a href={`#person-${merged}`} className="link font-semibold">see their card above</a>
                </span>
              </li>
            );
          }
          const individual = isIndividualKind(p.kind);
          const name = pscName(p);
          const kind = individual ? "Individual" : (p.kind ?? "").startsWith("legal-person") ? "Legal person" : "Company";
          const registered = p.identification?.country_registered;
          const law = (p.kind ?? "").startsWith("legal-person") ? p.identification?.legal_authority : null;
          return (
            <li key={i} className="rounded-[14px] border bg-card p-4 print:break-inside-avoid">
              <div className="flex gap-3">
                <Avatar name={name} company={!individual} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-foreground">{name}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <Chip>{kind}</Chip>
                    <Chip>Owner since {formatDate(p.appointed_on)}</Chip>
                  </div>
                  {individual
                    ? <Place nationality={p.nationality} residence={p.country_of_residence} />
                    : registered ? <p className="mt-1 text-xs text-muted-foreground">Registered in {tidyTitle(registered)}</p>
                      : law && <p className="mt-1 text-xs text-muted-foreground">Governed by: {tidyTitle(law)}</p>}
                  {p.state_owner && <StateOwnerBadge className="mt-2" />}
                  <ControlSummary codes={p.natures_of_control} className="mt-2 text-sm" />
                </div>
              </div>
              <Badges badges={badgesFor(report, [p.name], "owner", name)} />
            </li>
          );
        })}
      </ul>
    </InView>
  );
}
