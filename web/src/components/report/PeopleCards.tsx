import { Building2, Globe, MapPin, OctagonX, TriangleAlert } from "lucide-react";

import { Term } from "./Term";
import { ControlSummary } from "./ControlSummary";
import { formatDate, isLimitedPartnership, officersHeading, ownersHeading, sentenceCase, words } from "@/lib/format";
import { type PersonBadge, badgesFor, initials } from "@/lib/personFlags";
import { groupOfficers, isCompanyRole, isIndividualKind, pscName } from "@/lib/people";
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

/** Other companies as a small stacked bar (active, dissolved, other), with the numbers in words. */
export function OtherCompaniesBar({ a }: { a: Appointments | null }) {
  if (!a) return <p className="mt-3 text-xs text-muted-foreground">Other companies: not checked</p>;
  const parts = [
    { key: "active", n: a.active, colour: "var(--primary)" },
    { key: "dissolved", n: a.dissolved, colour: "#94a3b8" },
    { key: "other", n: a.other, colour: "#cbd5e1" },
  ];
  const text = `${a.total} other ${a.total === 1 ? "company" : "companies"}` +
    (a.total ? ` (${parts.filter((p) => p.n).map((p) => `${p.n} ${p.key}`).join(", ")})` : "") +
    (a.same_group ? `, ${a.same_group} in the same group` : "");
  return (
    <div className="mt-3">
      <p className="text-xs text-foreground">{sentenceCase(text)}</p>
      {a.total > 0 && (
        <div className="mt-1 flex h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
          {parts.map((p) => p.n > 0 && (
            <span key={p.key} style={{ width: `${(p.n / a.total) * 100}%`, background: p.colour }} />
          ))}
        </div>
      )}
    </div>
  );
}

function Place({ nationality, residence }: { nationality?: string | null; residence?: string | null }) {
  if (!nationality && !residence) return null;
  return (
    <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
      {nationality && <span className="inline-flex items-center gap-1"><Globe aria-hidden="true" className="size-3.5" />{nationality.split(/\s*,\s*/).join(", ")}</span>}
      {residence && <span className="inline-flex items-center gap-1"><MapPin aria-hidden="true" className="size-3.5" />Lives in {residence}</span>}
    </p>
  );
}

export function PeopleCards({ report }: { report: Report }) {
  const status = report.company.company_status;
  const cards = groupOfficers(report.active_officers);
  const partnership = isLimitedPartnership(report.company);
  return (
    <>
      <h3 className="mb-3 font-semibold text-foreground">
        {partnership && cards.length === 0 ? "Partners" : `${officersHeading(status)} (${cards.length})`}
      </h3>
      {cards.length === 0 && (
        <p className="text-foreground">
          {partnership
            ? "A limited partnership has general and limited partners, not directors, and Companies House lists no officers for it here. The people and companies with significant control are shown below."
            : "No officers are listed."}
        </p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {cards.map((card, i) => {
          const company = isCompanyRole(card.officers[0].role);
          const nationality = card.officers.find((o) => o.nationality)?.nationality;
          const residence = card.officers.find((o) => o.country_of_residence)?.country_of_residence;
          const appointments = card.officers.find((o) => o.appointments)?.appointments ?? null;
          const badges = badgesFor(report, card.officers.map((o) => o.name), "officer", card.name);
          const due = card.officers.find((o) => o.identity_verification === "not_yet_due")?.identity_verification_due_on;
          return (
            <li key={i} className="rounded-xl border bg-card p-4 shadow-xs print:break-inside-avoid print:shadow-none">
              <div className="flex gap-3">
                <Avatar name={card.name} company={company} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-foreground">{card.name}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {card.label.split(/, | and /).map((role) => <Chip key={role}>{role}</Chip>)}
                    {company && <Chip>A company</Chip>}
                  </div>
                  <Place nationality={nationality} residence={residence} />
                  <p className="mt-1 text-xs text-muted-foreground">
                    {card.officers.map((o) => `${sentenceCase(words(o.role).replace(/^corporate /, ""))} since ${formatDate(o.appointed_on)}`).join(" · ")}
                  </p>
                  {due && <p className="mt-1 text-xs text-muted-foreground">Identity verification due by {formatDate(due)}</p>}
                </div>
              </div>
              <OtherCompaniesBar a={appointments} />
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
      <ul className="grid gap-3 sm:grid-cols-2">
        {report.active_pscs.map((p, i) => {
          const individual = isIndividualKind(p.kind);
          const name = pscName(p);
          const kind = individual ? "Individual" : (p.kind ?? "").startsWith("legal-person") ? "Legal person" : "Company";
          const registered = p.identification?.country_registered;
          return (
            <li key={i} className="rounded-xl border bg-card p-4 shadow-xs print:break-inside-avoid print:shadow-none">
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
                    : registered && <p className="mt-1 text-xs text-muted-foreground">Registered in {registered}</p>}
                  <ControlSummary codes={p.natures_of_control} className="mt-2 text-sm" />
                </div>
              </div>
              <Badges badges={badgesFor(report, [p.name], "owner", name)} />
            </li>
          );
        })}
      </ul>
    </>
  );
}
