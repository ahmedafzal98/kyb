import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ReportView } from "@/components/ReportView";
import { OtherCompaniesBar, groupLabel } from "@/components/report/PeopleCards";
import { middleTruncate } from "@/components/report/StickyHeader";
import { summaryText } from "@/lib/summary";

import { LOW } from "./fixtures";

// A Tesco-like director: 117 other companies, 110 of them in the same group
const TESCO_LIKE = { total: 117, active: 61, dissolved: 52, other: 4, same_group: 110, short_appointments: 3,
  outside_group: { new_last_12_months: 0, total: 7, active: 4, dissolved: 3, other: 0 } };

describe("other companies: same group first", () => {
  it("says how many are in the same group, and splits the rest", () => {
    const { container } = render(<OtherCompaniesBar a={TESCO_LIKE} group="Tesco" />);
    expect(container).toHaveTextContent(
      "117 other companies: 110 in the same group (Tesco), 7 outside it (4 active, 3 dissolved)");
  });

  it("the bar puts the same group first in a calm colour; only dissolved companies outside the group stand out", () => {
    const { container } = render(<OtherCompaniesBar a={TESCO_LIKE} group="Tesco" />);
    const segments = [...container.querySelectorAll("[data-segment]")] as HTMLElement[];
    expect(segments.map((s) => s.dataset.segment)).toEqual(["group", "active", "dissolved"]);
    expect(segments[0].style.background).toBe("var(--tint-strong)");
    expect(segments[0].style.width).toBe(`${(110 / 117) * 100}%`);
    // the 52 dissolved companies inside the group are not singled out; risk colours are for risk only
    expect(segments.filter((s) => s.style.background === "var(--midnight)").map((s) => s.style.width)).toEqual([`${(3 / 117) * 100}%`]);
    expect(segments.some((s) => /--(low|medium|high)/.test(s.style.background))).toBe(false);
    expect(container).toHaveTextContent("same group (Tesco)");
    expect(container).toHaveTextContent("outside, dissolved");
  });

  it("without same-group companies the legend just says active and dissolved", () => {
    const a = { ...TESCO_LIKE, same_group: 0, outside_group: { new_last_12_months: 0, total: 117, active: 61, dissolved: 52, other: 4 } };
    const { container } = render(<OtherCompaniesBar a={a} group="Tesco" />);
    expect(container).toHaveTextContent("117 other companies (61 active, 52 dissolved, 4 closed or in insolvency)");
    expect(container).not.toHaveTextContent("outside");
  });

  it("the group is named after the company", () => {
    expect(groupLabel("TESCO PLC")).toBe("Tesco");
    expect(groupLabel("THE PRIESTGATE DENTAL LAB LTD")).toBe("Priestgate");
  });

  it("is used on the report's people cards", () => {
    const report = { ...LOW, active_officers: [{ ...LOW.active_officers[0], appointments: TESCO_LIKE }] };
    render(<ReportView report={report} />);
    expect(within(document.getElementById("people")!).getByText(/110 in the same group \(Tesco\)/)).toBeInTheDocument();
  });
});

describe("mobile top bar", () => {
  it("puts the three actions in a labelled 'More actions' menu", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText: write } });
    render(<ReportView report={LOW} />);
    const more = screen.getByRole("button", { name: "More actions" });
    expect(more).toHaveAttribute("aria-haspopup", "menu");
    // Radix opens menus on pointer down or keyboard
    await act(async () => { fireEvent.keyDown(more, { key: "Enter" }); });
    const menu = await screen.findByRole("menu");
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent?.trim())).toEqual(
      ["Copy summary", "Print / Save as PDFChoose “Save as PDF”", "Refresh data", "Watch this company (coming soon)"]);
    await act(async () => { fireEvent.click(within(menu).getByRole("menuitem", { name: "Copy summary" })); });
    expect(write).toHaveBeenCalledWith(summaryText(LOW));
  });

  it("the section tabs show how many red flags there are", () => {
    render(<ReportView report={{ ...LOW, red_flags: [{ code: "X", severity: "medium", points: 15, reason: "r", evidence: [] }] }} />);
    expect(screen.getByRole("link", { name: "Red flags 1 red flag" })).toHaveAttribute("href", "#flags");
  });

  it.each([
    ["TESCO PLC", 24, "TESCO PLC"],
    ["JOHN LEWIS PARTNERSHIP TRUST LIMITED", 24, "JOHN LEWIS PAR…T LIMITED"],
    ["THE NATIONAL GUILD OF SPAR LIMITED", 24, "THE NATIONAL G…R LIMITED"],
  ])("a long name is shortened in the middle, never to one letter: %s", (name, max, shown) => {
    const result = middleTruncate(name, max);
    expect(result).toBe(shown);
    expect(result.length).toBeLessThanOrEqual(max);
    expect(result.split("…")[0].length).toBeGreaterThan(5);
  });
});
