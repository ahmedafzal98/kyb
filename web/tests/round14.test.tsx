import { act, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ReportView } from "@/components/ReportView";
import { BusinessCard } from "@/components/report/BusinessCard";
import { expandForPrint } from "@/components/report/ReportActions";
import { reportMetadata } from "@/lib/metadata";
import { summaryText } from "@/lib/summary";
import type { Report } from "@/lib/types";

import { BUSINESS, HIGH_HARD_STOP, LOW, MEDIUM } from "./fixtures";

afterEach(() => vi.restoreAllMocks());

const withBusiness = (name: string): Report => ({ ...LOW, business: BUSINESS[name] });
const card = (container: HTMLElement) => container.querySelector("[data-business]") as HTMLElement;

describe("what this company does", () => {
  it("is at the very top of the report, before the verdict, with its own heading", () => {
    const { container } = render(<ReportView report={LOW} />);
    const sections = [...container.querySelectorAll("section[id]")].map((s) => s.id);
    expect(sections.slice(0, 2)).toEqual(["business", "verdict"]);
    expect(within(card(container)).getByRole("heading", { level: 2 })).toHaveTextContent("What this company does");
  });

  it.each(Object.keys(BUSINESS))("the %s case shows the engine's sentence and the source note", (name) => {
    const b = BUSINESS[name];
    const { container } = render(<ReportView report={withBusiness(name)} />);
    const el = card(container);
    expect(el.querySelector("[data-business-sentence]")!.textContent).toBe(b.sentence);
    expect(el).toHaveTextContent("As described by the company to Companies House. Companies House does not check this.");
    if (b.sector) expect(el.querySelector("[data-sector]")).toHaveTextContent(b.sector);
    else expect(el.querySelector("[data-sector]")).toBeNull();
  });

  it("the sector is a theme chip, and nothing in the card uses risk colours", () => {
    const { container } = render(<ReportView report={withBusiness("vague")} />);
    const el = card(container);
    expect(el.querySelector("[data-sector]")!.className).toMatch(/bg-tint/);
    expect(el.innerHTML).not.toMatch(/(bg|text|border)-(low|medium|high)/);
  });

  it("the vague, dormant and no-code sentences say so", () => {
    expect(BUSINESS.vague.sentence).toMatch(/^It describes its work only in very general terms \(“Provides other business support services”\), so this doesn't tell you much/);
    expect(BUSINESS.dormant.sentence).toMatch(/^It says it is dormant: not trading\./);
    expect(BUSINESS.no_sic.sentence).toMatch(/^It hasn't given a business activity\./);
    expect(BUSINESS.previous_name.sentence).toMatch(/Previously called NGX TRADING LTD until September 2025\.$/);
  });

  it("'Show the business codes' lists code, plain phrase and official description, the main one first", async () => {
    render(<BusinessCard business={BUSINESS.four_codes} />);
    const button = screen.getByRole("button", { name: "Show the business codes" });
    const details = button.closest("details")!;
    await act(async () => { details.open = true; details.dispatchEvent(new Event("toggle")); });
    expect(screen.getByRole("button", { name: "Hide the business codes" })).toBeInTheDocument();
    const items = within(screen.getByRole("list", { name: /Business \(SIC\) codes/ })).getAllByRole("listitem");
    expect(items).toHaveLength(4);
    expect(items[0]).toHaveTextContent("41202MainBuilds homes");
    expect(items[0]).toHaveTextContent("Official description: Construction of domestic buildings");
  });

  it("an old 2003 code shows its official description only; an unknown code says so", () => {
    const { rerender } = render(<BusinessCard business={BUSINESS.sic_2003} />);
    const item = () => within(screen.getByRole("list", { name: /Business \(SIC\) codes/ })).getAllByRole("listitem")[0];
    expect(item()).toHaveTextContent("7487Official description: Other business activities");
    rerender(<BusinessCard business={BUSINESS.unknown} />);
    expect(item()).toHaveTextContent("12345Official description: not a code Companies House lists");
  });

  it("without any code there is no expander", () => {
    render(<BusinessCard business={BUSINESS.no_sic} />);
    expect(screen.queryByRole("button", { name: /business codes/ })).toBeNull();
  });

  it("a report made before Round 14 (no business) still renders, without the card", () => {
    const { container } = render(<ReportView report={{ ...MEDIUM, business: undefined }} />);
    expect(card(container)).toBeNull();
    expect(container.querySelector("#verdict")).not.toBeNull();
  });
});

describe("copy summary, print and link previews", () => {
  it("the copied summary includes the sentence and the source note, after the company line", () => {
    const lines = summaryText(HIGH_HARD_STOP).split("\n");
    expect(lines[1]).toBe(`What it does: ${BUSINESS.dissolved.sentence} (${BUSINESS.dissolved.source_note})`);
    expect(summaryText({ ...LOW, business: undefined })).not.toContain("What it does");
  });

  it("is printed, with the codes opened", () => {
    const { container } = render(<ReportView report={withBusiness("four_codes")} />);
    const el = card(container);
    expect(el.className).not.toContain("print:hidden");
    const details = el.querySelector("details")!;
    expect(details).not.toHaveAttribute("open");
    const restore = expandForPrint();
    expect(details).toHaveAttribute("open");
    restore();
    expect(details).not.toHaveAttribute("open");
  });

  it("is not in the link preview", () => {
    const meta = JSON.stringify(reportMetadata(LOW.company, LOW.company.company_number));
    expect(meta).not.toContain(BUSINESS.normal.sentence);
    expect(meta).not.toMatch(/supermarkets|Runs |What it does/);
  });
});
