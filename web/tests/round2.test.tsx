import { render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { ReportView } from "@/components/ReportView";
import { ScoreGauge } from "@/components/report/ScoreGauge";
import { companyTypeName } from "@/lib/companyType";
import { MAX_DETAIL, keyFindings } from "@/lib/findings";
import type { Flag, Officer, OwnershipNode, Report } from "@/lib/types";

import { HIGH_HARD_STOP, LOW, MEDIUM } from "./fixtures";

const ALL_FLAGS: Flag[] = JSON.parse(readFileSync("tests/fixtures/all_flags.json", "utf8"));

describe("1. hard-stop gauge", () => {
  it("shows 'Hard stop' in the centre with the score small underneath, and highlights the High band", () => {
    const { container } = render(<ScoreGauge score={5} level="High" hardStop />);
    const gauge = screen.getByRole("img");
    expect(gauge).toHaveAccessibleName(/^Hard stop: always High\. Score 5 of 100\./);
    expect(gauge).toHaveTextContent("Hard stop");
    expect(gauge).toHaveTextContent("score 5 of 100");
    expect(gauge.querySelector("svg.lucide-octagon-x")).not.toBeNull();       // a stop icon
    expect(screen.queryByText("5")).not.toBeInTheDocument();                   // no big "5" that reads as low
    const high = within(container.querySelector("figcaption")!).getByText("50+ High");
    expect(high.className).toMatch(/bg-high/);
    expect(within(container.querySelector("figcaption")!).getByText("0-24 Low").className).not.toMatch(/bg-low /);
  });

  it("puts the marker at the end of the High band", () => {
    const { container } = render(<ScoreGauge score={5} level="High" hardStop />);
    expect(container.querySelector("[data-marker]")).toHaveAttribute("data-marker", "100");
    expect(container.querySelector("[data-score-bar]")!.className).toContain("score-bands");
  });

  it("other gauges show the score large, and highlight their own band", () => {
    const { container } = render(<ScoreGauge score={35} level="Medium" hardStop={false} />);
    expect(screen.getByRole("img")).toHaveTextContent("35out of 100");
    expect(within(container.querySelector("figcaption")!).getByText("25-49 Medium").className).toMatch(/bg-medium/);
    expect(container.querySelector(".count-up")!.closest("p")!.className).toContain("text-medium-text");
    expect(container.querySelector("[data-marker]")).toHaveAttribute("data-marker", "35");
  });
});

describe("4. key findings: one short line each", () => {
  const reports: Report[] = [LOW, MEDIUM, HIGH_HARD_STOP, { ...HIGH_HARD_STOP, red_flags: ALL_FLAGS },
    { ...LOW, red_flags: ALL_FLAGS.filter((f) => f.severity !== "hard_stop") }];
  it.each(reports.map((r, i) => [i, r] as const))("report %i: every line fits about 60 characters", (_, report) => {
    for (const f of keyFindings(report)) {
      expect(f.detail.length, `${f.id}: ${f.detail}`).toBeLessThanOrEqual(MAX_DETAIL);
      expect(f.detail).not.toMatch(/undefined|\[object/);
    }
  });

  it("a company struck off by Companies House", () => {
    const report: Report = { ...HIGH_HARD_STOP, company: { ...HIGH_HARD_STOP.company, dissolution: {
      kind: "compulsory_strike_off", date: "2026-09-01", description: "Companies House struck the company off the register (compulsory strike-off), usually because it did not file accounts or confirmation statements",
      link: "https://find-and-update.company-information.service.gov.uk/x" } } };
    expect(keyFindings(report).find((f) => f.id === "status")!.detail).toBe("Dissolved: struck off by Companies House");
  });

  it("short lines say what each problem is", () => {
    const by = (codes: string[], id: string) => keyFindings({ ...LOW, red_flags: ALL_FLAGS.filter((f) => codes.includes(f.code)) })
      .find((f) => f.id === id)!.detail;
    expect(by(["OVERDUE_FILINGS"], "filings")).toBe("Accounts and confirmation statement overdue");
    expect(by(["HIGH_RISK_JURISDICTION_PSC"], "overseas")).toBe("1 company in Belize");
    expect(by(["SANCTIONS_POSSIBLE_MATCH"], "sanctions")).toBe("Possible match: a person must confirm");
  });
});

describe("5. hard-stop flags", () => {
  it("say 'Always High' instead of '0 points'", () => {
    render(<ReportView report={HIGH_HARD_STOP} />);
    const card = within(document.getElementById("flags")!).getAllByText("The company is dissolved")
      .find((el) => !el.closest("[data-print-details]"))!.closest("li")!;
    expect(card).toHaveTextContent("Always High");
    expect(card).not.toHaveTextContent("0 points");
  });
});

const node = (o: Partial<OwnershipNode>): OwnershipNode => ({
  company_number: null, company_name: "X", status: "active", depth: 1, control: [], end: null, detail: null, children: [], ...o });

describe("6. ownership colours and legend", () => {
  const report: Report = { ...MEDIUM, ownership: node({ company_number: "00000001", company_name: "ROOT LTD", depth: 0, children: [
    node({ company_name: "Jane Example", end: "person" }),
    node({ company_name: "Listed Plc", company_number: "00000002", end: "exemption" }),
    node({ company_name: "Overseas Inc", end: "non_uk", detail: "France" }),
    node({ company_name: "Offshore Ltd", end: "high_risk_jurisdiction", detail: "Belize" }),
    node({ company_name: "Quiet Ltd", company_number: "00000003", end: "unexplained" }),
    node({ company_name: "ROOT LTD", company_number: "00000001", end: "circular" }),
  ] }) };
  const box = (name: string) => within(document.getElementById("ownership")!).getAllByText(name).at(-1)!.closest(".org-box")!;

  it.each([
    ["Jane Example", "border-t-low", "Real person found"],
    ["Listed Plc", "border-t-info", "Listed company"],
    ["Overseas Inc", "border-t-medium", "Registered outside the UK"],
    ["Offshore Ltd", "border-t-high", "Secrecy or high-risk jurisdiction"],
    ["Quiet Ltd", "border-t-high", "Unexplained"],
    ["ROOT LTD", "border-t-high", "Loop back into the chain"],
  ])("%s: %s, %s", (name, border, label) => {
    render(<ReportView report={report} />);
    expect(box(name).className).toContain(border);
    expect(box(name)).toHaveTextContent(label);
  });

  it("has a legend in words above the tree", () => {
    render(<ReportView report={report} />);
    const legend = screen.getByRole("list", { name: "What the colours mean" });
    // The words, without the glossary "?" that explains a secrecy jurisdiction
    expect(within(legend).getAllByRole("listitem").map((li) => li.childNodes[2].textContent)).toEqual(
      ["Real person found", "Listed company", "Overseas", "Secrecy jurisdiction, unexplained or loop"]);
    expect(within(legend).getByRole("button", { name: "What does “Secrecy jurisdiction” mean?" })).toBeInTheDocument();
  });
});

describe("7. plain English for the company type and accounts", () => {
  it.each([
    ["ltd", "Private limited company"], ["plc", "Public limited company"], ["llp", "Limited liability partnership"],
    ["limited-partnership", "Limited partnership"], ["private-limited-guarant-nsc", "Private company limited by guarantee"],
    ["registered-overseas-entity", "Registered overseas entity"], ["something-new", "Something new"], [null, "not available"],
  ])("%s -> %s", (type, name) => {
    expect(companyTypeName(type)).toBe(name);
  });

  it("the report uses it, and says 'None filed' when no accounts were ever filed", () => {
    const report: Report = { ...LOW, company: { ...LOW.company, type: "ltd", accounts: { ...LOW.company.accounts, last_made_up_to: null } } };
    render(<ReportView report={report} />);
    const fact = (label: string) => [...document.querySelectorAll("dt")].find((d) => d.textContent === label)!.nextElementSibling!;
    expect(fact("Type")).toHaveTextContent("Private limited company");
    expect(fact("Last accounts made up to")).toHaveTextContent("None filed");
    expect(screen.getAllByText("Private limited company").length).toBeGreaterThan(1);   // also in the header chips
  });
});

describe("8. one card for a person who is an officer and an owner", () => {
  const officer = (o: Partial<Officer>): Officer => ({ ...LOW.active_officers[0], name: "SYED, Taha, Mr.", ...o });
  const report: Report = {
    ...LOW,
    active_officers: [
      officer({ role: "secretary", officer_id: "S", date_of_birth: null }),
      officer({ role: "director", officer_id: "D", date_of_birth: { month: 12, year: 2004 } }),
    ],
    active_pscs: [{ name: "Mr. Taha Syed", kind: "individual-person-with-significant-control", appointed_on: "2024-07-17",
      nationality: "Pakistani", country_of_residence: "Pakistan", date_of_birth: { month: 12, year: 2004 },
      natures_of_control: ["ownership-of-shares-75-to-100-percent", "voting-rights-75-to-100-percent"] }],
    exemptions: [],
  };

  it("shows all their roles on one card", () => {
    render(<ReportView report={report} />);
    const people = document.getElementById("people")!;
    const card = within(people).getByText("Roles: Director, Secretary, Owner 75-100%").closest("li")!;
    expect(card.id).toBe("person-0");
    expect(card).toHaveTextContent("Owns 75-100% of shares and votes");
  });

  it("the owners list points to that card instead of repeating it", () => {
    render(<ReportView report={report} />);
    const people = document.getElementById("people")!;
    const link = within(people).getByRole("link", { name: "see their card above" });
    expect(link).toHaveAttribute("href", "#person-0");
    expect(link.closest("li")).toHaveTextContent("Taha Syed is also an officer");
    expect(within(people).getAllByText("Taha Syed")).toHaveLength(2);   // the card, and the pointer
  });

  it("a different birth date means a different person", () => {
    const other: Report = { ...report, active_pscs: [{ ...report.active_pscs[0], date_of_birth: { month: 1, year: 1970 } }] };
    render(<ReportView report={other} />);
    expect(within(document.getElementById("people")!).queryByRole("link", { name: "see their card above" })).not.toBeInTheDocument();
  });
});
