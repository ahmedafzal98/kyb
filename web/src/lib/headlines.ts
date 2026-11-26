import { plainWording } from "./format";
import type { Flag } from "./types";

type Values = Record<string, unknown>;

function values(flag: Flag): Values[] {
  return flag.evidence.map((e) => (typeof e.value === "object" && e.value ? (e.value as Values) : { value: e.value }));
}

function count(n: number, one: string, many: string): string {
  return n === 1 ? one : many.replace("{}", String(n));
}

function places(flag: Flag): string {
  const list = [...new Set(values(flag).map((v) => String(v.jurisdiction ?? "")).filter(Boolean))];
  return list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0] ?? "another country";
}

const HEADLINES: Record<string, (f: Flag) => string> = {
  NOT_ACTIVE: (f) => plainWording(f.reason),
  HIGH_RISK_JURISDICTION_PSC: (f) =>
    `${count(f.evidence.length, "An owner is", "{} owners are")} registered in ${places(f)}, a high-risk or secrecy jurisdiction`,
  NON_UK_PSC: (f) => `${count(f.evidence.length, "An owner is", "{} owners are")} registered outside the UK (${places(f)})`,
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
  IDV_INCOMPLETE: (f) => count(f.evidence.length, "A director's identity verification is past its due date",
    "{} directors' identity verification is past its due date"),
  ALL_DIRECTORS_OVERSEAS: () => "All the directors live outside the UK",
  RAPID_CHANGES: (f) => `${f.evidence.length} significant changes within 90 days${f.severity === "info" ? " (listed group)" : ""}`,
  SANCTIONS_MATCH: () => "Strong possible match on the UK Sanctions List; a person must confirm",
  SANCTIONS_POSSIBLE_MATCH: (f) => `${count(f.evidence.length, "A possible match", "{} possible matches")} on the UK Sanctions List; a person must confirm`,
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
