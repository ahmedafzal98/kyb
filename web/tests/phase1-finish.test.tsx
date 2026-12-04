import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ReportView } from "@/components/ReportView";
import { expandForPrint } from "@/components/report/ReportActions";
import { plainWording } from "@/lib/format";
import { DISCLAIMER, summaryText } from "@/lib/summary";
import type { Flag, Officer, Report } from "@/lib/types";

import { HIGH_HARD_STOP, LOW, MEDIUM } from "./fixtures";

const ALL_FLAGS: Flag[] = JSON.parse(readFileSync("tests/fixtures/all_flags.json", "utf8"));

afterEach(() => vi.restoreAllMocks());

describe("copy summary", () => {
  it("is plain text with everything an analyst needs", () => {
    const text = summaryText(HIGH_HARD_STOP);
    for (const part of [
      "Company check: ASHRAF ECOMMERCE LTD (company number 16630719)",
      "Risk: High (score 15 of 100; bands 0-24 Low, 25-49 Medium, 50+ High)",
      "Hard stop: the company is dissolved",
      "Suggested next step: This company is not active and cannot be onboarded.",
      "Explanation: High risk: it is dissolved and Companies House moved it to its default address.",
      "Key findings:", "- Fail: Company status: Dissolved", "- Pass: UK Sanctions List:",
      "Report made:", "Data source: Companies House (fetched", "and the UK Sanctions List (published 26 Nov 2026)",
      DISCLAIMER,
    ]) expect(text).toContain(part);
    expect(text).not.toMatch(/<|its status is '/);
  });

  it("the button copies it and says so", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText: write } });
    render(<ReportView report={LOW} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy summary" })); });
    expect(write).toHaveBeenCalledWith(summaryText(LOW));
    expect(screen.getByText("Summary copied")).toBeInTheDocument();
  });
});

describe("print / save as PDF", () => {
  it("the button prints, and printing opens every section", () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    render(<ReportView report={MEDIUM} />);
    fireEvent.click(screen.getByRole("button", { name: "Print / Save as PDF" }));
    expect(print).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("opens closed <details> before printing and closes them afterwards", () => {
    render(<ReportView report={MEDIUM} />);
    const details = [...document.querySelectorAll("details")];
    expect(details.length).toBeGreaterThan(0);
    expect(details.some((d) => !d.open)).toBe(true);
    const restore = expandForPrint();
    expect(details.every((d) => d.open)).toBe(true);
    restore();
    expect(details.every((d) => !d.open)).toBe(true);
  });

  it("Cmd/Ctrl+P (the browser's beforeprint event) opens them too", () => {
    render(<ReportView report={MEDIUM} />);
    act(() => { window.dispatchEvent(new Event("beforeprint")); });
    expect([...document.querySelectorAll("details")].every((d) => d.open)).toBe(true);
    act(() => { window.dispatchEvent(new Event("afterprint")); });
  });

  it("the print stylesheet hides navigation and buttons and shows closed evidence", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toMatch(/@media print/);
    const { container } = render(<ReportView report={MEDIUM} />);
    // the section tabs and the action buttons are not printed
    expect(screen.getByRole("navigation", { name: "Report sections" }).className).toContain("print:hidden");
    expect(screen.getByRole("button", { name: "Copy summary" }).closest(".print\\:hidden")).not.toBeNull();
    // every flag's details are in a print-only copy, so printing shows them open
    const printed = container.querySelector("[data-print-details]")!;
    expect(printed.className).toContain("hidden print:block");
    expect(printed).toHaveAttribute("aria-hidden", "true");
  });
});

describe("top bar actions", () => {
  it("copy, save as PDF and refresh are always in the top bar", () => {
    render(<ReportView report={LOW} />);
    // The header band at the top of the page (the compact bar that follows it is tested in round15)
    const bar = screen.getByRole("navigation", { name: "Report sections" }).closest("[data-report-header]") as HTMLElement;
    expect(within(bar).getByRole("button", { name: "Copy summary" })).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: "Print / Save as PDF" })).toBeInTheDocument();
    expect(within(bar).getByRole("link", { name: "Refresh data from Companies House" })).toHaveAttribute("href", "/company/00445790?refresh=1");
  });

  it("key findings are chips that wrap, each at least 44px tall", () => {
    render(<ReportView report={LOW} />);
    const list = screen.getByRole("list", { name: "Checks" });
    expect(list.className).toMatch(/flex-wrap/);
    for (const chip of within(list).getAllByRole("button")) expect(chip.className).toContain("min-h-11");
  });
});

describe("plain wording", () => {
  it.each([
    ["High risk: its status is 'dissolved' and x.", "High risk: it is dissolved and x."],
    ["Company status is 'liquidation', not active", "The company is in liquidation"],
    ["PARENT LTD (1), a company in the ownership chain, has status 'administration'", "PARENT LTD (1), a company in the ownership chain, is in administration"],
    ["type 'converted-closed' here", "type converted closed here"],
    ["published on 2026-11-26.", "published on 26 Nov 2026."],
  ])("%s", (raw, plain) => {
    expect(plainWording(raw)).toBe(plain);
  });

  it("no report shows raw engine wording, quoted codes or snake_case", () => {
    const report: Report = { ...HIGH_HARD_STOP, red_flags: ALL_FLAGS };
    const { container } = render(<ReportView report={report} />);
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/status is '|has status '|'[a-z]+-[a-z-]+'|\b[a-z]+_[a-z_]+\b/);
  });
});

describe("one card per person", () => {
  it("takes nationality and residence from whichever record has them (15844177)", () => {
    const base = LOW.active_officers[0];
    const officers: Officer[] = [
      { ...base, name: "SMITH, Jane", role: "secretary", officer_id: "S", nationality: null, country_of_residence: null, date_of_birth: null },
      { ...base, name: "SMITH, Jane", role: "director", officer_id: "D", nationality: "Pakistani", country_of_residence: "Pakistan", date_of_birth: { month: 12, year: 2004 } },
    ];
    render(<ReportView report={{ ...LOW, active_officers: officers }} />);
    const card = screen.getAllByText("Jane Smith")[0].closest("li")!;
    expect(card).toHaveTextContent("Pakistani");
    expect(card).toHaveTextContent(/lives in Pakistan/i);
  });
});


describe("findings for a company that has ended", () => {
  const dissolved: Report = { ...HIGH_HARD_STOP, company: { ...HIGH_HARD_STOP.company, dissolution: {
    kind: "compulsory_strike_off", date: "2026-09-01", link: "https://find-and-update.company-information.service.gov.uk/x",
    description: "Companies House struck the company off the register (compulsory strike-off)" } } };

  it("filings are 'not applicable', not 'up to date'", async () => {
    const { keyFindings } = await import("@/lib/findings");
    const filings = keyFindings(dissolved).find((f) => f.id === "filings")!;
    expect(filings).toMatchObject({ status: "na", detail: "None due: the company is dissolved" });
    render(<ReportView report={dissolved} />);
    expect(screen.getByText(/1 not applicable/)).toBeInTheDocument();
    expect(screen.getByText("Not applicable:")).toBeInTheDocument();
  });

  it("keeps 'Companies House' capitalised in the status line", async () => {
    const { keyFindings } = await import("@/lib/findings");
    expect(keyFindings(dissolved).find((f) => f.id === "status")!.detail).toBe(
      "Dissolved: struck off by Companies House");
  });

  it("overdue filings on a company that has ended still show as a warning", async () => {
    const { keyFindings } = await import("@/lib/findings");
    const report: Report = { ...dissolved, red_flags: [...dissolved.red_flags, ALL_FLAGS.find((f) => f.code === "OVERDUE_FILINGS")!] };
    expect(keyFindings(report).find((f) => f.id === "filings")!.status).toBe("warn");
  });
});


describe("small print and mobile details", () => {
  it("limitations show readable dates, and the footer refresh button is not printed", () => {
    const report: Report = { ...LOW, limitations: ["Jurisdiction list v1 (last reviewed 2026-11-26) is a judgement."] };
    render(<ReportView report={report} />);
    expect(screen.getByText("Jurisdiction list v1 (last reviewed 26 Nov 2026) is a judgement.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Refresh data from Companies House" }).closest(".print\\:hidden")).not.toBeNull();
  });

  it("the risk badge never wraps inside itself", async () => {
    const { RiskBadge } = await import("@/components/report/RiskBadge");
    const { container } = render(<RiskBadge level="High" size="sm" short />);
    expect(container.firstElementChild!.className).toMatch(/whitespace-nowrap/);
    expect(container).toHaveTextContent("High risk");   // "risk" is for screen readers on small screens
  });
});
