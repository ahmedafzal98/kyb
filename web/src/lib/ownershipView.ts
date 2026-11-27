import type { OwnershipNode, Psc, Report } from "./types";

export type EndTone = "person" | "listed" | "overseas" | "secrecy" | "unexplained" | "loop" | "neutral";

/** How a branch ends: words, a tone (colour and icon) and a short explanation. */
export const END: Record<string, { label: string; tone: EndTone }> = {
  person: { label: "Real person found", tone: "person" },
  exemption: { label: "Listed company", tone: "listed" },
  statement: { label: "Statement: no owner identified", tone: "unexplained" },
  non_uk: { label: "Registered outside the UK", tone: "overseas" },
  high_risk_jurisdiction: { label: "Secrecy or high-risk jurisdiction", tone: "secrecy" },
  uk_no_number: { label: "UK owner without a company number", tone: "unexplained" },
  jurisdiction_unclear: { label: "Place of registration unclear", tone: "unexplained" },
  number_mismatch: { label: "Name and number do not match", tone: "unexplained" },
  not_found: { label: "Company number not found", tone: "unexplained" },
  legal_person: { label: "Legal person (for example a public body)", tone: "neutral" },
  protected: { label: "Details protected", tone: "neutral" },
  circular: { label: "Loop back into the chain", tone: "loop" },
  depth_limit: { label: "Not followed further (depth limit)", tone: "neutral" },
  unexplained: { label: "Unexplained: no owner, statement or exemption", tone: "unexplained" },
  other: { label: "Other kind of owner", tone: "neutral" },
};

const LEGAL_PERSON: Record<string, { label: string; tone: EndTone }> = {
  high_risk: { label: "Legal person in a secrecy or high-risk jurisdiction", tone: "secrecy" },
  non_uk: { label: "Legal person outside the UK", tone: "overseas" },
  unclear: { label: "Legal person: country not given", tone: "unexplained" },
};

export function endOf(node: OwnershipNode) {
  if (node.end === "legal_person" && node.jurisdiction && LEGAL_PERSON[node.jurisdiction]) return LEGAL_PERSON[node.jurisdiction];
  return node.end ? END[node.end] ?? { label: node.end.replace(/_/g, " "), tone: "neutral" as const } : null;
}

/** "Belize", "UK", "United States" ... or null when we do not know. */
export function countryOf(node: OwnershipNode, report: Report): string | null {
  if (node.end === "legal_person" && (node.jurisdiction === "non_uk" || node.jurisdiction === "high_risk")) return node.detail;
  if (node.end === "legal_person" && node.jurisdiction === "uk") return "UK";
  if (node.end === "non_uk" || node.end === "high_risk_jurisdiction") {
    const place = node.detail ?? "";
    return place.includes(",") ? place.split(",").at(-1)!.trim() : place || null;
  }
  if (node.company_number) return "UK";
  if (node.end === "person" && node.depth === 1) {
    const psc = directPsc(node, report);
    return psc?.country_of_residence ?? psc?.nationality ?? null;
  }
  return null;
}

export function directPsc(node: OwnershipNode, report: Report): Psc | undefined {
  return report.active_pscs.find((p) => p.name === node.company_name);
}

export function countNodes(node: OwnershipNode): number {
  return 1 + node.children.reduce((n, c) => n + countNodes(c), 0);
}
