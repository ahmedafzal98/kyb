import type { Officer, Psc, Report } from "./types";

const TITLES = new Set(["mr", "mrs", "ms", "miss", "mx", "dr", "sir", "dame", "lord", "lady", "prof", "professor", "rev", "revd"]);

function isTitle(word: string): boolean {
  return TITLES.has(word.replace(/\./g, "").toLowerCase());
}

/** "SMITH" -> "Smith", "O'BRIEN-JONES" -> "O'Brien-Jones". Mixed-case words are kept. */
function tidyCase(word: string): string {
  if (word !== word.toUpperCase() || !/[A-Z]/.test(word)) return word;
  return word.toLowerCase().replace(/(^|[-'’\s])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

/** A person's name as "Taha Syed": first names, then surname, without a title.
 * Handles "SYED, Taha, Mr." (officers) and "Mr. Taha Syed" (owners). */
export function displayPersonName(raw: string | null | undefined): string {
  const text = (raw ?? "").trim();
  if (!text) return "";
  let words: string[];
  if (text.includes(",")) {
    const [surname, forenames = "", ...rest] = text.split(",").map((p) => p.trim());
    const extra = rest.filter((p) => !isTitle(p));
    words = [...forenames.split(/\s+/), surname, ...extra].filter(Boolean);
  } else {
    words = text.split(/\s+/);
  }
  return words.filter((w) => !isTitle(w)).map(tidyCase).join(" ");
}

export function isCompanyRole(role: string | null | undefined): boolean {
  return (role ?? "").startsWith("corporate-");
}

export function isIndividualKind(kind: string | null | undefined): boolean {
  return (kind ?? "").startsWith("individual");
}

export interface PersonCard {
  name: string;
  roles: string[];
  officers: Officer[];
}

const ROLE_ORDER = ["director", "llp-designated-member", "llp-member", "secretary"];

function roleLabel(role: string | null): string {
  const text = (role ?? "officer").replace(/^corporate-/, "").replace(/-/g, " ");
  return text.replace(/\bllp\b/g, "LLP");
}

/** "Director and Secretary" */
function joinRoles(roles: string[]): string {
  const labels = roles.map((r) => {
    const label = roleLabel(r);
    return label.charAt(0).toUpperCase() + label.slice(1);
  });
  return labels.length > 1 ? `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}` : labels[0] ?? "";
}

function sameBirth(a: Officer, b: Officer): boolean {
  // Companies House does not publish secretaries' dates of birth: a missing date can match
  if (!a.date_of_birth || !b.date_of_birth) return true;
  return a.date_of_birth.year === b.date_of_birth.year && a.date_of_birth.month === b.date_of_birth.month;
}

/** One card per person: the same officer ID, or the same name and a matching birth date. */
export function groupOfficers(officers: Officer[]): (PersonCard & { label: string })[] {
  const cards: PersonCard[] = [];
  for (const officer of officers) {
    const name = isCompanyRole(officer.role) ? officer.name ?? "" : displayPersonName(officer.name);
    const card = cards.find((c) =>
      c.officers.some((o) =>
        (officer.officer_id && o.officer_id === officer.officer_id) ||
        (c.name.toLowerCase() === name.toLowerCase() && sameBirth(o, officer) && isCompanyRole(o.role) === isCompanyRole(officer.role)),
      ),
    );
    if (card) {
      card.officers.push(officer);
      if (officer.role && !card.roles.includes(officer.role)) card.roles.push(officer.role);
    } else {
      cards.push({ name, roles: officer.role ? [officer.role] : [], officers: [officer] });
    }
  }
  return cards.map((c) => {
    const roles = [...c.roles].sort((a, b) => (ROLE_ORDER.indexOf(a) + 99) % 99 - (ROLE_ORDER.indexOf(b) + 99) % 99);
    return { ...c, roles, label: joinRoles(roles) };
  });
}

export function pscName(psc: Psc): string {
  return isIndividualKind(psc.kind) ? displayPersonName(psc.name) : psc.name ?? "";
}

/** Raw names of the people in this report, with how the website shows them. */
export function nameMap(report: Report): Map<string, string> {
  const map = new Map<string, string>();
  for (const o of report.active_officers) {
    if (o.name && !isCompanyRole(o.role)) map.set(o.name, displayPersonName(o.name));
  }
  for (const p of report.active_pscs) {
    if (p.name && isIndividualKind(p.kind)) map.set(p.name, displayPersonName(p.name));
  }
  return map;
}

/** Shows the people's names in a text in the website's format. */
export function withDisplayNames(text: string, names: Map<string, string>): string {
  let out = text;
  for (const [raw, shown] of [...names].sort((a, b) => b[0].length - a[0].length)) {
    if (raw !== shown) out = out.split(raw).join(shown);
  }
  return out;
}
