import { displayPersonName } from "./people";
import type { Flag, Report } from "./types";

/** A short badge for a flag that is about one person or owner. */
const BADGE: Record<string, string> = {
  NOMINEE_DIRECTOR_PATTERN: "Many short, dissolved appointments",
  MANY_DIRECTORSHIPS: "Many directorships",
  MANY_NEW_APPOINTMENTS: "Many new appointments",
  CORPORATE_DIRECTOR: "A company, not a person",
  IDV_INCOMPLETE: "Identity verification overdue",
  ALL_DIRECTORS_OVERSEAS: "Lives outside the UK",
  DIRECTOR_LIVES_HIGH_RISK: "Lives in a high-risk or secrecy jurisdiction",
  HIGH_RISK_JURISDICTION_PSC: "Secrecy or high-risk jurisdiction",
  NON_UK_PSC: "Registered outside the UK",
  OWNER_LIVES_OVERSEAS: "Lives outside the UK",
  SANCTIONS_MATCH: "Strong possible sanctions match",
  SANCTIONS_POSSIBLE_MATCH: "Possible sanctions match",
  DIRECTOR_DISQUALIFIED: "Possible match: disqualified director",
  DIRECTOR_PREVIOUSLY_DISQUALIFIED: "Possible match: previously disqualified",
};

export interface PersonBadge {
  code: string;
  text: string;
  severity: Flag["severity"];
}

function value(e: { value: unknown }): Record<string, unknown> {
  return typeof e.value === "object" && e.value ? (e.value as Record<string, unknown>) : {};
}

/** Badges for the flags that name this officer or owner. `names` are their raw names
 * as in the API data (one person can have several records). */
export function badgesFor(report: Report, names: (string | null)[], kind: "officer" | "owner",
  shownName: string): PersonBadge[] {
  const raw = new Set(names.filter(Boolean) as string[]);
  const out: PersonBadge[] = [];
  for (const flag of report.red_flags) {
    if (!BADGE[flag.code] || flag.severity === "info") continue;
    const hit = flag.evidence.some((e) => {
      const v = value(e);
      if (flag.code.startsWith("SANCTIONS")) {
        const who = String(v.who ?? "");
        const aboutRole = kind === "officer" ? who === "a director" || who === "an officer" : who === "an owner";
        return aboutRole && displayPersonName(String(v.subject_name ?? "")).toLowerCase() === shownName.toLowerCase();
      }
      if (e.field === "disqualification") {
        const role = String(v.role ?? "");
        const aboutRole = kind === "officer" ? /director|member/.test(role) : role.includes("owner");
        return aboutRole && (raw.has(String(v.name ?? ""))
          || displayPersonName(String(v.name ?? "")).toLowerCase() === shownName.toLowerCase());
      }
      if (kind === "officer") return e.field === "officer" && raw.has(String(v.name ?? ""));
      return e.field === "ownership" && Number(v.depth) === 0 && raw.has(String(v.owner_name ?? ""));
    });
    if (hit && !out.some((b) => b.code === flag.code)) out.push({ code: flag.code, text: BADGE[flag.code], severity: flag.severity });
  }
  return out;
}

export function initials(name: string): string {
  const words = name.replace(/[^\p{L}\s'-]/gu, " ").split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  const first = words[0][0];
  const last = words.length > 1 ? words.at(-1)![0] : "";
  return (first + last).toUpperCase();
}
