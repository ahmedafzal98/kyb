import { plainWording } from "./format";
import type { Flag } from "./types";

type Values = Record<string, unknown>;

function values(flag: Flag): Values[] {
  return flag.evidence.map((e) => (typeof e.value === "object" && e.value ? (e.value as Values) : { value: e.value }));
}

/** What was compared: companies have no birth date, so only their name. */
function disqualifiedBasis(f: Flag): string {
  const kinds = new Set(f.evidence.map((e) => (e.value as Record<string, unknown> | null)?.subject_kind === "company"));
  if (kinds.size > 1) return "same name, and birth month/year for people";
  return kinds.has(true) ? "same name" : "same name and birth month/year";
}

function count(n: number, one: string, many: string): string {
  return n === 1 ? one : many.replace("{}", String(n));
}

/** LLP members are not directors: word the flag for who they are. */
export function membersOrDirectors(flag: Flag): { one: string; many: string } {
  const roles = values(flag).map((v) => String(v.role ?? ""));
  return roles.length && roles.every((r) => /^(corporate-)?llp-/.test(r))
    ? { one: "member", many: "members" } : { one: "director", many: "directors" };
}

function places(flag: Flag): string {
  const list = [...new Set(values(flag).map((v) => String(v.jurisdiction ?? "")).filter(Boolean))];
  return list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0] ?? "another country";
}

type OwnerKind = "company" | "person" | "legal_person";

function kinds(flag: Flag): Set<OwnerKind> {
  return new Set(values(flag).map((v) => (v.owner_kind as OwnerKind) ?? "company"));
}

/** "is registered in", "lives in" or "is governed by law in", by the kind of owner. */
function ownerVerb(flag: Flag, many: boolean): string | null {
  const all = kinds(flag);
  if (all.size !== 1) return null;
  const kind = [...all][0];
  if (kind === "person") return many ? "live in" : "lives in";
  if (kind === "legal_person") {
    const fromAddress = values(flag).every((v) => v.country_source);
    return fromAddress ? (many ? "are based in" : "is based in") : (many ? "are governed by law in" : "is governed by law in");
  }
  return many ? "are registered in" : "is registered in";
}

function ownerSubject(flag: Flag): string {
  return count(flag.evidence.length, "An owner", "{} owners");
}

/** The UK Sanctions List gives a company number: worded as a fact about the list. */
export function companyNumberSanctions(flag: Flag): Values | undefined {
  return values(flag).find((v) => v.matched_on === "company_number");
}

const HEADLINES: Record<string, (f: Flag) => string> = {
  NOT_ACTIVE: (f) => plainWording(f.reason),
  HIGH_RISK_JURISDICTION_PSC: (f) => {
    const many = f.evidence.length > 1;
    const verb = ownerVerb(f, many);
    if (!verb) return `${ownerSubject(f)} are linked to high-risk or secrecy jurisdictions (${places(f)})`;
    return `${ownerSubject(f)} ${verb} ${places(f)}, ${many && places(f).includes(" and ") ? "high-risk or secrecy jurisdictions" : "a high-risk or secrecy jurisdiction"}`;
  },
  NON_UK_PSC: (f) => {
    const many = f.evidence.length > 1;
    const verb = ownerVerb(f, many);
    const outside = verb ? verb.replace(/ in$/, "") : "are linked to countries";
    return `${ownerSubject(f)} ${outside} outside the UK (${places(f)})`;
  },
  OWNER_LIVES_OVERSEAS: (f) => `${count(f.evidence.length, "An owner lives", "{} owners live")} outside the UK (${places(f)})`,
  STATE_OWNER: (f) => `${count(f.evidence.length, "An owner is a state or government body", "{} owners are state or government bodies")}`,
  UK_PSC_NO_NUMBER: (f) => `${count(f.evidence.length, "A UK owner has", "{} UK owners have")} no usable company number`,
  JURISDICTION_UNCLEAR: (f) => `${count(f.evidence.length, "An owner's", "{} owners'")} place of registration is unclear`,
  PSC_NAME_MISMATCH: (f) => `${count(f.evidence.length, "An owner's name does", "{} owners' names do")} not match the company number given`,
  PSC_NAME_NEAR_MATCH: () => "An owner's name is slightly different from the company with that number",
  OWNER_NOT_FOUND: (f) => `${count(f.evidence.length, "An owner's company number was", "{} owners' company numbers were")} not found`,
  PARENT_NOT_ACTIVE: (f) => `${count(f.evidence.length, "A company", "{} companies")} in the ownership chain ${f.evidence.length === 1 ? "is" : "are"} not active`,
  CIRCULAR_OWNERSHIP: (f) => (f.severity === "low"
    ? "The ownership chain contains a loop, but a real owner was still found"
    : "The ownership chain loops back on itself, so the real owner cannot be found"),
  NO_PSC_UNEXPLAINED: (f) => {
    const first = values(f)[0];
    return first && Number(first.depth) > 0
      ? "A company in the ownership chain has no owner, statement or exemption on record"
      : "No owner, statement or exemption is on record";
  },
  NOMINEE_DIRECTOR_PATTERN: (f) => {
    const v = values(f);
    return v.length > 1
      ? `${v.length} directors have many other appointments, mostly dissolved; this pattern is often seen with nominee directors`
      : `A director has ${v[0].total} other appointments, ${v[0].dissolved} dissolved; this pattern is often seen with nominee directors`;
  },
  MANY_DIRECTORSHIPS: (f) => count(f.evidence.length, `A director has ${values(f)[0]?.current} current appointments at other companies`,
    "{} directors have many current appointments at other companies"),
  MANY_NEW_APPOINTMENTS: (f) => count(f.evidence.length, `A director started ${values(f)[0]?.new_last_12_months} other appointments in the last 12 months`,
    "{} directors started several other appointments in the last 12 months"),
  CORPORATE_DIRECTOR: (f) => count(f.evidence.length, "An officer is a company, not a person", "{} officers are companies, not people"),
  IDV_INCOMPLETE: (f) => {
    const officers = f.evidence.filter((e) => e.field === "officer").length;
    const owners = f.evidence.filter((e) => e.field === "ownership").length;
    const who = membersOrDirectors({ ...f, evidence: f.evidence.filter((e) => e.field === "officer") });
    if (officers + owners === 1) return `${officers ? `A ${who.one}` : "An owner"}'s identity verification is past its due date`;
    const parts = [
      officers && (officers === 1 ? `a ${who.one}` : `${officers} ${who.many}`),
      owners && (owners === 1 ? "an owner" : `${owners} owners`),
    ].filter(Boolean);
    return `Identity verification of ${parts.join(" and ")} is past its due date`;
  },
  DIRECTOR_LIVES_HIGH_RISK: (f) => {
    const who = membersOrDirectors(f);
    return count(f.evidence.length, `A ${who.one} lives in a high-risk or secrecy jurisdiction (${places(f)})`,
      `{} ${who.many} live in high-risk or secrecy jurisdictions (${places(f)})`);
  },
  ALL_DIRECTORS_OVERSEAS: (f) => `All the ${membersOrDirectors(f).many} live outside the UK`,
  RAPID_CHANGES: (f) => `${f.evidence.length} significant changes within 90 days${f.severity === "info" ? " (listed group)" : ""}`,
  SANCTIONS_MATCH: (f) => {
    const byNumber = companyNumberSanctions(f);
    if (!byNumber) return "Strong possible match on the UK Sanctions List; a person must confirm";
    const whose = byNumber.who === "the company" ? "this company's number" : `the company number of ${byNumber.who}`;
    return `The UK Sanctions List gives ${whose} (entry ${byNumber.list_entry_id}); a person must confirm`;
  },
  SANCTIONS_POSSIBLE_MATCH: (f) => `${count(f.evidence.length, "A possible match", "{} possible matches")} on the UK Sanctions List; a person must confirm`,
  DIRECTOR_DISQUALIFIED: (f) => `${count(f.evidence.length, "Possible match", "{} possible matches")} for a currently disqualified director: ${disqualifiedBasis(f)}`,
  DIRECTOR_PREVIOUSLY_DISQUALIFIED: (f) => `${count(f.evidence.length, "Possible match", "{} possible matches")} for a director whose disqualification ended: ${disqualifiedBasis(f)}`,
  REGULATED_SIC: () => "It lists a financial services activity",
  HIGH_RISK_ACTIVITY: () => "It lists a higher-risk activity",
  CASH_INTENSIVE_ACTIVITY: () => "It lists a cash-intensive activity",
};

/** A short headline. The full reason (with names) goes in the evidence. */
export function headline(flag: Flag): string {
  const make = HEADLINES[flag.code];
  if (make) return make(flag);
  const reason = plainWording(flag.reason);
  return reason.length <= 100 ? reason : `${reason.split(/[;:(]/)[0].trim()}`;
}

export function hasLongerReason(flag: Flag): boolean {
  return headline(flag) !== flag.reason;
}
