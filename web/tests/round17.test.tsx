import { render, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ReportView } from "@/components/ReportView";
import { BusinessCard } from "@/components/report/BusinessCard";
import { NOT_COVERED, priorities } from "@/lib/priorities";
import { summaryText } from "@/lib/summary";
import type { Flag, Report } from "@/lib/types";

import { BUSINESS, LOW, MEDIUM } from "./fixtures";

vi.mock("next/navigation", () => ({ usePathname: () => "/company/00445790", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn() }) }));

const LABELS = ["Real and active", "Who owns it", "Sanctions", "Who runs it", "Money trouble"];
const flag = (code: string, severity: Flag["severity"], points: number): Flag =>
  ({ code, severity, points, reason: code, evidence: [] });

describe("priority lines", () => {
  it("are five, in order, each linked to its section", () => {
    expect(priorities(LOW).map((p) => p.label)).toEqual(LABELS);
    expect(priorities(LOW).map((p) => p.section)).toEqual(["summary", "ownership", "sanctions", "people", "summary"]);
  });

  it("take the worst result of their checks, and that check's fact", () => {
    const report: Report = { ...LOW, red_flags: [flag("OVERDUE_FILINGS", "medium", 15), flag("INSOLVENCY_HISTORY", "high", 30)] };
    const money = priorities(report).find((p) => p.id === "money")!;
    expect(money.status).toBe("fail");
    expect(money.detail).not.toBe("No insolvency on record");
    const owners = priorities(MEDIUM).find((p) => p.id === "owners")!;
    expect(owners).toMatchObject({ status: "fail", detail: "1 company in British Virgin Islands" });
    expect(priorities(LOW).find((p) => p.id === "sanctions")!).toMatchObject({ status: "pass", detail: "No matches (14 names checked)" });
  });

  it("sit in the risk card under the summary sentence and above the chips, always visible", () => {
    const { container } = render(<ReportView report={MEDIUM} />);
    const card = container.querySelector("#verdict") as HTMLElement;
    const lines = card.querySelector("[data-priorities]") as HTMLElement;
    const explanation = within(card).getByText(MEDIUM.risk.explanation);
    const chips = card.querySelector("[data-findings]")!;
    expect(explanation.compareDocumentPosition(lines) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(lines.compareDocumentPosition(chips) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const items = [...lines.querySelectorAll("[data-priority]")] as HTMLElement[];
    expect(items.map((li) => li.querySelector(".font-bold")!.textContent)).toEqual(LABELS.map((l) => `${l}:`));
    expect(within(items[1]).getByText("Fail:")).toHaveClass("sr-only");
    expect(within(items[1]).getByRole("link", { name: "Go to section: Who owns it" })).toHaveAttribute("href", "#ownership");
    expect(lines.querySelector("[data-not-covered]")).toHaveTextContent(NOT_COVERED);
    expect(lines.closest("details, [hidden]")).toBeNull();
  });

  it("appear in Copy summary in the same order, with the not-covered line, before the key findings", () => {
    const text = summaryText(MEDIUM);
    const at = LABELS.map((l) => text.indexOf(`: ${l}: `));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(text).toContain("- Fail: Who owns it: 1 company in British Virgin Islands");
    expect(text.indexOf(NOT_COVERED)).toBeGreaterThan(at[4]);
    expect(text.indexOf("Key findings:")).toBeGreaterThan(text.indexOf(NOT_COVERED));
  });
});

describe("What this company does", () => {
  it("is more compact, with the same content", () => {
    const business = Object.values(BUSINESS)[0];
    const { container } = render(<BusinessCard business={business} />);
    const card = container.querySelector("[data-business]")!;
    expect(card.className).toMatch(/\bpy-3\.5\b/);
    expect(card.className).not.toMatch(/\bp-5\b/);
    expect(card).toHaveTextContent("What this company does");
    expect(card).toHaveTextContent(business.sentence);
  });
});
