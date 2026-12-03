/** Every flag's evidence as plain sentences: no raw keys, codes or ISO dates. */
import { COMPANIES_HOUSE, companyUrl, formatDate, roleName, statusLabel, tidyTitle } from "./format";
import { eventText } from "./timeline";
import type { Evidence, Flag, Report } from "./types";

export interface EvidenceLine {
  text: string;
  link?: { href: string; label: string };
}

type Values = Record<string, unknown>;

const has = (v: unknown) => v !== null && v !== undefined && v !== "";
const str = (v: unknown) => String(v ?? "");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function asValues(e: Evidence): Values {
  return typeof e.value === "object" && e.value !== null && !Array.isArray(e.value) ? e.value as Values : {};
}

function company(v: Values): string {
  const name = str(v.company_name);
  return has(v.company_number) ? `${name} (${str(v.company_number)})` : name;
}

function companyLink(v: Values): EvidenceLine["link"] {
  return has(v.company_number)
    ? { href: companyUrl(str(v.company_number)), label: `${str(v.company_name) || str(v.company_number)} on Companies House` }
    : undefined;
}

/** Facts filed about an owner, each as a short sentence. */
function ownerFacts(v: Values): EvidenceLine[] {
  const out: EvidenceLine[] = [];
  const add = (key: string, text: (x: string) => string) => {
    if (has(v[key])) out.push({ text: text(str(v[key])) });
  };
  add("country_of_residence", (x) => `Country where the owner lives: ${tidyTitle(x)}.`);
  add("legal_form", (x) => `Legal form: ${tidyTitle(x)}.`);
  add("legal_authority", (x) => `Law that governs it: ${tidyTitle(x)}.`);
  add("country_registered", (x) => `Country of registration filed: ${tidyTitle(x)}.`);
  add("place_registered", (x) => `Place of registration filed: ${tidyTitle(x)}.`);
  add("registration_number", (x) => `Registration number filed: ${x}.`);
  add("address_country", (x) => `Country in the owner's address: ${tidyTitle(x)}.`);
  if (has(v.country_source)) out.push({ text: "The country was taken from the owner's address, because the law that governs it names no country." });
  const filedFields = ["country_of_residence", "legal_form", "legal_authority", "country_registered", "place_registered"];
  const shown = filedFields.map((k) => str(v[k]).toLowerCase());
  if (has(v.jurisdiction) && !shown.includes(str(v.jurisdiction).toLowerCase())) {
    out.push({ text: `We read this as: ${str(v.jurisdiction)}.` });
  }
  if (Number(v.depth) > 0) out.push({ text: `This is ${plural(Number(v.depth), "step")} up the ownership chain.` });
  return out;
}

function ownershipLines(flag: Flag, v: Values): EvidenceLine[] {
  const where = company(v);
  const owner = str(v.owner_name);
  const link = companyLink(v);
  switch (flag.code) {
    case "NO_PSC_UNEXPLAINED": {
      const lines: EvidenceLine[] = [{ text: `${where} has no owner, statement or exemption on record.`, link }];
      if (has(v.note)) lines.push({ text: `${str(v.note)}.`.replace(/\.\.$/, ".") });
      return lines;
    }
    case "OWNERSHIP_DEPTH_LIMIT":
      return [{ text: `We stopped following the ownership at ${where}, ${plural(Number(v.depth), "step")} up the chain.`, link }];
    case "PARENT_NOT_ACTIVE":
      return [{ text: `${where} is in the ownership chain. Its status is "${statusLabel(str(v.company_status))}".`, link }];
    case "PSC_NAME_MISMATCH":
    case "PSC_NAME_NEAR_MATCH": {
      const lines: EvidenceLine[] = [
        { text: `${where} lists ${owner} as an owner, with company number ${str(v.registration_number)}.`, link },
        { text: `At Companies House that number belongs to ${str(v.registered_name)}.`,
          link: { href: companyUrl(str(v.registration_number)), label: `${str(v.registered_name)} on Companies House` } },
      ];
      if (has(v.similarity)) lines.push({ text: `The two names are ${str(v.similarity)}% similar.` });
      return lines;
    }
    case "OWNER_NOT_FOUND":
      return [{ text: `${where} lists ${owner} as an owner, with company number ${str(v.registration_number)}. Companies House has no company with that number.`, link }];
    case "CIRCULAR_OWNERSHIP":
      return [{ text: `${where} lists ${owner} (${str(v.registration_number)}) as an owner, but that company is already in its own ownership chain.`, link }];
    case "IDV_INCOMPLETE":
      return [{ text: `${owner}, an owner of ${where}: identity verification was due by ${formatDate(str(v.due_on))} and is not complete.` }];
    case "STATE_OWNER":
      return [{ text: `${owner}, an owner of ${where}, is a state or government body.` }, ...ownerFacts(v)];
    default: {
      const kind = v.owner_kind === "person" ? "a person" : v.owner_kind === "legal_person" ? "a legal person (such as a government or a body set up by law)" : "a company";
      return [{ text: `${owner} is an owner of ${where}. The owner is ${kind}.`, link }, ...ownerFacts(v)];
    }
  }
}

function officerLines(flag: Flag, v: Values): EvidenceLine[] {
  const who = `${str(v.name)}, ${roleName(str(v.role))}`;
  switch (flag.code) {
    case "NOMINEE_DIRECTOR_PATTERN": {
      const parts = [
        has(v.current) && `${v.current} current`,
        has(v.dissolved) && `${v.dissolved} at companies now dissolved`,
        has(v.short_appointments) && `${v.short_appointments} short-lived`,
        has(v.resigned) && `${v.resigned} resigned`,
      ].filter(Boolean);
      return [{ text: `${who}, has ${plural(Number(v.total), "other appointment")}${parts.length ? `: ${parts.join(", ")}` : ""}.` }];
    }
    case "MANY_DIRECTORSHIPS":
      return [{ text: `${who}, has ${plural(Number(v.current), "current appointment")} at other companies.` }];
    case "MANY_NEW_APPOINTMENTS":
      return [{ text: `${who}, started ${plural(Number(v.new_last_12_months), "other appointment")} in the last 12 months.` }];
    case "CORPORATE_DIRECTOR":
      return [{
        text: `${who}, is a company, not a person${has(v.registration_number) ? ` (registration number ${str(v.registration_number)})` : ""}.`,
        link: has(v.registration_number) && /^[A-Z0-9]{8}$/.test(str(v.registration_number))
          ? { href: companyUrl(str(v.registration_number)), label: `${str(v.name)} on Companies House` } : undefined,
      }];
    case "IDV_INCOMPLETE":
      return [{ text: `${who}: identity verification was due by ${formatDate(str(v.due_on))} and is not complete.` }];
    case "DIRECTOR_LIVES_HIGH_RISK":
      return [{ text: `${who}, lives in ${has(v.jurisdiction) ? str(v.jurisdiction) : tidyTitle(str(v.country_of_residence))}, a high-risk or secrecy jurisdiction.` }];
    case "ALL_DIRECTORS_OVERSEAS":
      return [{ text: `${who}, lives in ${has(v.country_of_residence) ? tidyTitle(str(v.country_of_residence)) : "a country outside the UK"}.` }];
    default:
      return [{ text: `${who}.` }];
  }
}

const STATUS_FIELDS: Record<string, (c?: Report["company"]) => string> = {
  "accounts.overdue": (c) => `The accounts are overdue${c?.accounts.next_due ? `: they were due by ${formatDate(c.accounts.next_due)}` : ""}.`,
  "confirmation_statement.overdue": (c) =>
    `The confirmation statement is overdue${c?.confirmation_statement.next_due ? `: it was due by ${formatDate(c.confirmation_statement.next_due)}` : ""}.`,
  registered_office_is_in_dispute: () => "Companies House marks the registered office address as in dispute.",
  undeliverable_registered_office_address: () => "Companies House marks the registered office address as unable to receive post.",
  registered_office_address: () => "The registered office is now the Companies House default address.",
  has_insolvency_history: () => "Companies House records insolvency history for this company.",
  has_been_liquidated: () => "Companies House records that the company has been liquidated.",
};

function simpleLine(e: Evidence, company?: Report["company"]): EvidenceLine | null {
  const field = e.field.replace("accounts.next_accounts.overdue", "accounts.overdue");
  if (STATUS_FIELDS[field]) return { text: STATUS_FIELDS[field](company) };
  const value = e.value;
  switch (field) {
    case "company_status":
      if (value === null || value === undefined) return { text: "Companies House gives no status for this company." };
      return { text: `Companies House gives the company's status as "${statusLabel(str(value))}".` };
    case "date_of_creation":
      return { text: `The company was set up on ${formatDate(str(value))}.` };
    case "previous_company_names.ceased_on":
      return { text: `The previous name stopped being used on ${formatDate(str(value))}.` };
    case "links.insolvency":
      return { text: "The insolvency record is on Companies House.",
        link: { href: `${COMPANIES_HOUSE}${str(value)}`, label: "See the insolvency record" } };
    case "sic_codes": {
      const v = asValues(e);
      return { text: `SIC code ${str(v.code)}: ${str(v.description)}.` };
    }
    case "event": {
      const v = asValues(e);
      const filings = Number(v.filings ?? 1);
      const twice = filings > 1 ? ` (${filings} filings were found for this change; it is counted once)` : "";
      return { text: `${formatDate(str(v.date))}: ${eventText({ kind: str(v.kind), description: str(v.description) })}${twice}.`,
        link: has(v.link) ? { href: str(v.link), label: "View the filing" } : undefined };
    }
    default:
      return null;
  }
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September",
  "October", "November", "December"];

/** One sentence per disqualification of a possible match on the disqualified directors register. */
function disqualificationLines(v: Values): EvidenceLine[] {
  const born = asValues({ field: "", value: v.date_of_birth });
  const bornText = has(born.year) ? `, born ${MONTHS[Number(born.month) - 1] ?? ""} ${str(born.year)}`.replace("  ", " ") : "";
  const who = `${str(v.display_name) || str(v.name)} (${str(v.role)}${bornText})`;
  const periods = Array.isArray(v.disqualifications) ? v.disqualifications as Values[] : [];
  return periods.map((p) => {
    const companies = Array.isArray(p.company_names) && p.company_names.length
      ? ` Companies named: ${(p.company_names as string[]).map(tidyTitle).join(", ")}.` : "";
    const until = has(p.until) ? formatDate(str(p.until)) : "no end date given";
    return {
      text: `${v.subject_kind === "company" ? "Possible match: same name" : "Possible match: same name and birth month/year"}. ${who} matches ${str(v.register_name)} on the ` +
        `disqualified directors register, disqualified from ${formatDate(str(p.from))} until ${until}` +
        `${p.current ? " (in force)" : " (ended)"}${has(p.reason) ? `: ${str(p.reason)}` : ""}.${companies}`,
      link: has(v.url) ? { href: str(v.url), label: "View the register entry on Companies House" } : undefined,
    };
  });
}

/** The sentences shown under "Details and evidence". */
export function evidenceLines(flag: Flag, company?: Report["company"]): EvidenceLine[] {
  const out: EvidenceLine[] = [];
  for (const e of flag.evidence) {
    if (e.value === "" || (e.value === undefined)) continue;
    if (e.field === "ownership") out.push(...ownershipLines(flag, asValues(e)));
    else if (e.field === "officer") out.push(...officerLines(flag, asValues(e)));
    else if (e.field === "disqualification") out.push(...disqualificationLines(asValues(e)));
    else {
      const line = simpleLine(e, company);
      if (line) out.push(line);
    }
  }
  if (flag.code === "OVERDUE_FILINGS" && flag.severity === "info") {
    out.push({ text: "Accounts are not usually filed while a company is in an insolvency process, so this is shown as a note." });
  }
  return out;
}

/** Sanctions flags show the matches in their own section, not as raw evidence. */
export function isSanctionsFlag(flag: Flag): boolean {
  return flag.code === "SANCTIONS_MATCH" || flag.code === "SANCTIONS_POSSIBLE_MATCH";
}
