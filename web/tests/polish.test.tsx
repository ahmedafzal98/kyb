import { fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { EvidenceList } from "@/components/Evidence";
import { ReportView } from "@/components/ReportView";
import { summariseControl } from "@/lib/control";
import { SCORE_BANDS, formatDate, formatDateTime, formatTimeRange, hardStopText } from "@/lib/format";
import { headline } from "@/lib/headlines";
import { displayPersonName, groupOfficers } from "@/lib/people";
import type { Flag, Officer, Report } from "@/lib/types";

import { LOW, MEDIUM } from "./fixtures";

// One example of every flag the engine raises, made by scripts/make_web_fixtures.py
const ALL_FLAGS: Flag[] = JSON.parse(readFileSync("tests/fixtures/all_flags.json", "utf8"));

const officer = (o: Partial<Officer>): Officer => ({
  name: null, role: "director", appointed_on: "2024-08-01", nationality: "Pakistani", country_of_residence: "Pakistan",
  identity_verification: "not_provided", identity_verification_due_on: null, appointments: null, officer_id: null,
  date_of_birth: null, ...o,
});

// Like 15844177: dissolved by Companies House; one person is both director and secretary,
// with two officer records (the secretary record has no date of birth)
const DISSOLVED: Report = {
  ...LOW,
  risk: { level: "High", score: 5, explanation: "High risk: its status is 'dissolved' and all its directors live outside the UK." },
  company: {
    ...LOW.company, company_number: "15844177", company_name: "EXAMPLE SOFT LTD", company_status: "dissolved", type: "ltd",
    date_of_creation: "2024-08-01", date_of_cessation: "2026-09-01", previous_company_names: [],
    dissolution: { kind: "compulsory_strike_off", date: "2026-09-01",
      description: "Companies House struck the company off the register (compulsory strike-off), usually because it did not file accounts or confirmation statements",
      link: "https://find-and-update.company-information.service.gov.uk/company/15844177/filing-history/X/document?format=pdf&download=0" },
  },
  active_officers: [
    officer({ name: "SMITH, Jane Anne, Mrs.", role: "secretary", officer_id: "SEC1" }),
    officer({ name: "SMITH, Jane Anne, Mrs.", role: "director", officer_id: "DIR1", date_of_birth: { month: 12, year: 2004 },
      appointments: { total: 0, active: 0, dissolved: 0, other: 0, same_group: 0, short_appointments: 0, outside_group: { new_last_12_months: 0, total: 0 } } }),
  ],
  active_pscs: [{ name: "Mrs. Jane Anne Smith", kind: "individual-person-with-significant-control", appointed_on: "2024-08-01",
    nationality: "Pakistani", country_of_residence: "Pakistan", natures_of_control: [
      "ownership-of-shares-75-to-100-percent", "voting-rights-75-to-100-percent", "right-to-appoint-and-remove-directors",
      "right-to-appoint-and-remove-directors-as-trust", "right-to-appoint-and-remove-directors-as-firm"] }],
  exemptions: [],
  red_flags: [
    { code: "NOT_ACTIVE", severity: "hard_stop", points: 0, reason: "Company status is 'dissolved', not active",
      evidence: [{ field: "company_status", value: "dissolved" }] },
    { code: "ALL_DIRECTORS_OVERSEAS", severity: "low", points: 5, reason: "All active directors (1) live outside the UK",
      evidence: [{ field: "officer", value: { name: "SMITH, Jane Anne, Mrs.", role: "director", country_of_residence: "Pakistan" } }] },
  ],
  ownership: { ...LOW.ownership, company_number: "15844177", company_name: "EXAMPLE SOFT LTD", end: null, detail: null,
    children: [{ company_number: null, company_name: "Mrs. Jane Anne Smith", status: null, depth: 1,
      control: ["ownership-of-shares-75-to-100-percent"], end: "person", detail: null, children: [] }] },
  data_source: { api_requests: 7, cached_responses: 0, oldest_fetched_at: "2026-11-27T09:00:05+00:00", newest_fetched_at: "2026-11-27T09:00:41+00:00" },
};

// Like SL027245: a Scottish limited partnership with no officers and no SIC codes
const PARTNERSHIP: Report = {
  ...MEDIUM,
  company: { ...MEDIUM.company, company_number: "SL027245", company_name: "EXAMPLE EXPORTS L.P.", type: "limited-partnership",
    sic_descriptions: [] },
  active_officers: [],
  active_pscs: [{ name: "Mr Ivan Example", kind: "individual-person-with-significant-control", appointed_on: "2019-12-10",
    nationality: null, country_of_residence: null,
    natures_of_control: ["voting-rights-75-to-100-percent-as-firm", "part-right-to-share-surplus-assets-75-to-100-percent", "right-to-appoint-and-remove-person"] }],
  red_flags: [{
    code: "HIGH_RISK_JURISDICTION_PSC", severity: "high", points: 30,
    reason: "Southabbey Example Ltd, an owner of EXAMPLE EXPORTS L.P. (SL027245), is registered in a high-risk or secrecy jurisdiction (Belize); Lakevale Example Ltd, an owner of EXAMPLE EXPORTS L.P. (SL027245), is registered in a high-risk or secrecy jurisdiction (Belize)",
    evidence: [
      { field: "ownership", value: { company_number: "SL027245", owner_name: "Southabbey Example Ltd", jurisdiction: "Belize" } },
      { field: "ownership", value: { company_number: "SL027245", owner_name: "Lakevale Example Ltd", jurisdiction: "Belize" } }],
  }],
};

/** The value next to a summary label (labels can contain a glossary button). */
function fact(label: string): HTMLElement {
  const dt = [...document.querySelectorAll("dt")].find((d) => d.textContent?.trim() === label);
  if (!dt) throw new Error(`No fact labelled ${label}`);
  return dt.nextElementSibling as HTMLElement;
}

// ---------- 1. Evidence ----------

describe("1. every flag's evidence renders", () => {
  it.each(ALL_FLAGS.map((f) => [f.code, f] as const))("%s has no empty evidence item", (_, flag) => {
    const { container } = render(<EvidenceList evidence={flag.evidence} fullReason={flag.reason} />);
    const items = container.querySelectorAll("li");
    expect(items.length).toBe(flag.evidence.filter((e) => e.value !== null && e.value !== "").length);
    for (const item of items) {
      const lines = (item.textContent ?? "").trim();
      expect(lines).not.toMatch(/:\s*$/);                   // no label without a value
      expect(lines.length).toBeGreaterThan(3);
      for (const dd of item.querySelectorAll("dd")) expect(dd.textContent?.trim()).not.toBe("");
    }
  });

  it("ALL_DIRECTORS_OVERSEAS shows the director as a group of facts, not a bare label", () => {
    const flag = DISSOLVED.red_flags[1];
    const { container } = render(<EvidenceList evidence={flag.evidence} names={new Map([["SMITH, Jane Anne, Mrs.", "Jane Anne Smith"]])} />);
    const item = container.querySelector("li")!;
    expect(item).toHaveTextContent("officer");
    expect(item).toHaveTextContent("nameJane Anne Smith");
    expect(item).toHaveTextContent("country of residencePakistan");
  });
});

// ---------- 2 and 3. Not active, and how it ended ----------

describe("2. a company that is not active", () => {
  it("labels officers and owners for the time of dissolution and shows the date", () => {
    render(<ReportView report={DISSOLVED} />);
    expect(screen.getByRole("heading", { name: "Officers at the time of dissolution (1)" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Owners at the time of dissolution \(1\)/ })).toBeInTheDocument();
    expect(screen.queryByText(/Active officers/)).not.toBeInTheDocument();
    // in the header band (and the chips shown on phones)
    expect(screen.getAllByText(`Dissolved on ${formatDate("2026-09-01")}`).length).toBeGreaterThan(0);
    expect(fact("Dissolved on")).toHaveTextContent(formatDate("2026-09-01"));
  });

  it("an active company keeps 'Active officers'", () => {
    render(<ReportView report={LOW} />);
    expect(screen.getByRole("heading", { name: /^Active officers/ })).toBeInTheDocument();
  });
});

describe("3. how a dissolved company ended", () => {
  const notActive = DISSOLVED.red_flags[0];
  it.each([
    ["compulsory_strike_off", "Hard stop: the company was struck off by Companies House on"],
    ["voluntary_strike_off", "Hard stop: the company applied to be struck off and was dissolved on"],
    ["after_liquidation", "Hard stop: the company was dissolved on"],
    ["unknown", "Hard stop: the company was dissolved on"],
  ] as const)("%s", (kind, text) => {
    const company = { ...DISSOLVED.company, dissolution: { ...DISSOLVED.company.dissolution!, kind } };
    expect(hardStopText(notActive, company)).toBe(`${text} ${formatDate("2026-09-01")}${kind === "after_liquidation" ? " after liquidation" : ""}`);
  });

  it("is shown in the header and the summary with a link to the notice", () => {
    render(<ReportView report={DISSOLVED} />);
    expect(screen.getByText(`Hard stop: the company was struck off by Companies House on ${formatDate("2026-09-01")}`)).toBeInTheDocument();
    const ended = fact("How it ended");
    expect(ended).toHaveTextContent("compulsory strike-off");
    expect(within(ended).getByRole("link")).toHaveAttribute("href", DISSOLVED.company.dissolution!.link);
  });

  it("without dissolution details the status wording is kept", () => {
    expect(hardStopText(notActive, { ...DISSOLVED.company, dissolution: null })).toBe("Hard stop: the company is dissolved");
  });
});

// ---------- 4. Limited partnerships ----------

describe("4. limited partnerships", () => {
  it("explains partners instead of 'Active officers (0)', and SIC codes are not required", () => {
    render(<ReportView report={PARTNERSHIP} />);
    expect(screen.getByText(/A limited partnership has general and limited partners, not directors/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Partners" })).toBeInTheDocument();
    expect(screen.queryByText(/Active officers \(0\)/)).not.toBeInTheDocument();
    expect(fact("Activities (SIC)")).toHaveTextContent("not required for this company type");
  });

  it("an ordinary company with no SIC codes says 'not given'", () => {
    render(<ReportView report={{ ...LOW, company: { ...LOW.company, sic_descriptions: [] } }} />);
    expect(fact("Activities (SIC)")).toHaveTextContent("not given");
  });
});

// ---------- 5 and 6. People ----------

describe("5. one card per person", () => {
  it("joins the director and secretary records of the same person (15844177)", () => {
    render(<ReportView report={DISSOLVED} />);
    const people = screen.getByRole("heading", { name: "People" }).closest("section")!;
    expect(within(people).getAllByText("Jane Anne Smith")).toHaveLength(2);   // one officer card, one owner card
    const card = within(people).getAllByText("Jane Anne Smith")[0].closest("li")!;
    expect(within(card).getByText("Director")).toBeInTheDocument();
    expect(within(card).getByText("Secretary")).toBeInTheDocument();
  });

  it.each([
    ["same officer ID", [officer({ name: "A, B", officer_id: "X", role: "director" }), officer({ name: "Other, Name", officer_id: "X", role: "secretary" })], 1],
    ["same name and birth date", [officer({ name: "A, B", date_of_birth: { month: 1, year: 1980 } }), officer({ name: "A, B", role: "secretary", date_of_birth: { month: 1, year: 1980 } })], 1],
    ["same name, different birth dates", [officer({ name: "A, B", date_of_birth: { month: 1, year: 1980 } }), officer({ name: "A, B", date_of_birth: { month: 2, year: 1990 } })], 2],
    ["a person and a company with the same name", [officer({ name: "A B" }), officer({ name: "A B", role: "corporate-secretary" })], 2],
  ])("%s", (_, officers, cards) => {
    expect(groupOfficers(officers as Officer[])).toHaveLength(cards as number);
  });

  it("lists roles in a readable order", () => {
    const [card] = groupOfficers([officer({ name: "A, B", role: "secretary" }), officer({ name: "A, B", role: "director" })]);
    expect(card.label).toBe("Director and Secretary");
  });
});

describe("6. names in one format", () => {
  it.each([
    ["SYED, Taha, Mr.", "Taha Syed"], ["TAYLOR, Christopher Jon", "Christopher Jon Taylor"], ["Mr. Taha Syed", "Taha Syed"],
    ["Mr Muhammad Ashraf", "Muhammad Ashraf"], ["O'BRIEN-JONES, Mary", "Mary O'Brien-Jones"], ["Dr Anna Novak", "Anna Novak"],
    ["Miss Jade Example", "Jade Example"], ["", ""],
  ])("%s -> %s", (raw, shown) => {
    expect(displayPersonName(raw)).toBe(shown);
  });

  it("are used for officers, owners, the ownership tree and flag details, and the API data is unchanged", () => {
    const { container } = render(<ReportView report={DISSOLVED} />);
    expect(container.textContent).not.toMatch(/SMITH, Jane|Mrs\. Jane/);
    expect(DISSOLVED.active_officers[0].name).toBe("SMITH, Jane Anne, Mrs.");
  });
});

// ---------- 7. Short headlines ----------

describe("7. flag headlines", () => {
  it("lead with a short headline and keep the full reason in the details", () => {
    const flag = PARTNERSHIP.red_flags[0];
    expect(headline(flag)).toBe("2 owners are registered in Belize, a high-risk or secrecy jurisdiction");
    render(<ReportView report={PARTNERSHIP} />);
    const flags = screen.getByRole("heading", { name: /^Red flags/ }).closest("section")!;
    const item = within(flags).getByText(headline(flag)).closest("li")!;
    fireEvent.click(within(item).getByRole("button", { name: /details and evidence/ }));
    // on screen once (the second copy is the print-only one)
    const shown = within(item).getAllByText(flag.reason).filter((el) => !el.closest("[data-print-details]"));
    expect(shown).toHaveLength(1);
  });

  it.each(ALL_FLAGS.map((f) => [f.code, f] as const))("%s has a short headline without wording problems", (_, flag) => {
    const text = headline(flag);
    expect(text.length).toBeLessThanOrEqual(120);
    expect(text).not.toMatch(/undefined|\[object|is sanctioned|fraud/i);
  });
});

// ---------- 8. Natures of control ----------

describe("8. control in plain English", () => {
  it.each([
    [["ownership-of-shares-75-to-100-percent", "voting-rights-75-to-100-percent", "right-to-appoint-and-remove-directors"],
      "owns 75-100% of shares and votes; can appoint the board"],
    [["ownership-of-shares-25-to-50-percent"], "owns 25-50% of shares"],
    [["voting-rights-75-to-100-percent-as-firm", "part-right-to-share-surplus-assets-75-to-100-percent", "right-to-appoint-and-remove-person"],
      "owns 75-100% of votes (through a firm); has a right to 75-100% of surplus assets (through a firm); can appoint the person who manages it"],
    [["right-to-appoint-and-remove-directors", "right-to-appoint-and-remove-directors-as-trust", "right-to-appoint-and-remove-directors-as-firm"],
      "can appoint the board (also as a trustee, through a firm)"],
    [["significant-influence-or-control"], "has significant influence or control"],
  ])("%j", (codes, text) => {
    expect(summariseControl(codes)).toBe(text);
  });

  it("shows the full list behind a details toggle", () => {
    render(<ReportView report={DISSOLVED} />);
    const people = document.getElementById("people")!;
    const owner = within(people).getByText("Owns 75-100% of shares and votes; can appoint the board (also as a trustee, through a firm)");
    const details = owner.closest("div")!.querySelector("details")!;
    expect(details).not.toHaveAttribute("open");
    expect(within(details).getAllByRole("listitem")).toHaveLength(5);
  });
});

// ---------- 9 to 12. Layout ----------

describe("9 to 12. layout", () => {
  it("9. shows the score bands with the score gauge", () => {
    render(<ReportView report={LOW} />);
    const gauge = screen.getByRole("img", { name: /^Score 0 of 100/ });
    expect(gauge.closest("figure")).toHaveTextContent("0-24 Low25-49 Medium50+ High");
    expect(SCORE_BANDS).toBe("0-24 Low, 25-49 Medium, 50+ High");
  });

  it("10. the section navigation links reach real sections", () => {
    const { container } = render(<ReportView report={LOW} />);
    const nav = screen.getByRole("navigation", { name: "Report sections" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["Overview", "Red flags", "Company", "Ownership", "People", "Timeline", "Sanctions"]);
    for (const link of links) expect(container.querySelector(link.getAttribute("href")!)).not.toBeNull();
  });

  it("11. one time when the fetch range is within a minute, otherwise a range", () => {
    expect(formatTimeRange("2026-11-27T09:00:05+00:00", "2026-11-27T09:00:41+00:00")).toBe(formatDateTime("2026-11-27T09:00:05+00:00"));
    expect(formatTimeRange("2026-11-27T09:00:05+00:00", "2026-11-27T09:02:00+00:00")).toContain(" to ");
    render(<ReportView report={DISSOLVED} />);
    expect(screen.getByRole("heading", { name: "Data source" }).closest("section")).not.toHaveTextContent(" to ");
  });

  it("12. limitations are collapsed under 'About this report'; the disclaimer is always visible", () => {
    render(<ReportView report={LOW} />);
    const about = screen.getByText("About this report").closest("details")!;
    expect(about).not.toHaveAttribute("open");
    expect(within(about).getByText(LOW.limitations[0])).toBeInTheDocument();
    expect(screen.getByText(/It is not legal or compliance advice\./).closest("details")).toBeNull();
  });
});
