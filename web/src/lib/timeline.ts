import { displayPersonName } from "./people";
import type { TimelineEvent } from "./types";

/** Filings name people in several formats; show them like everywhere else. */
export function eventText(e: { kind: string; description: string }): string {
  const [label, detail] = e.description.split(/: ([\s\S]*)/);
  const aboutPerson = /^(director|secretary|officer)_/.test(e.kind) || /\(individual\)$/.test(label);
  if (!detail || !aboutPerson) return e.description;
  if (e.kind.endsWith("_replaced")) {
    // "A left, B joined": each part ends with "left" or "joined"; names may contain commas
    const parts = [...detail.matchAll(/(.+?) (left|joined)(?:, |$)/g)].map((m) => `${displayPersonName(m[1])} ${m[2]}`);
    return `${label}: ${parts.length ? parts.join(", ") : detail}`;
  }
  return `${label}: ${displayPersonName(detail)}`;
}

export type EventGroup = "officers" | "owners" | "address" | "name";

export function eventGroup(e: TimelineEvent): EventGroup {
  if (e.kind.startsWith("owner_")) return "owners";
  if (e.kind === "address_changed") return "address";
  if (e.kind === "name_changed") return "name";
  return "officers";
}

export const GROUP_LABEL: Record<EventGroup, string> = {
  officers: "Officers", owners: "Owners", address: "Registered address", name: "Company name",
};
