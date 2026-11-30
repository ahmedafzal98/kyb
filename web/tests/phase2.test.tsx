import { fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { ReportView } from "@/components/ReportView";
import { OtherCompaniesBar } from "@/components/report/PeopleCards";
import { END, countryOf } from "@/lib/ownershipView";
import { badgesFor, initials } from "@/lib/personFlags";
import type { Flag, OwnershipNode, Report } from "@/lib/types";

import { LOW, MEDIUM } from "./fixtures";

const ALL_FLAGS: Flag[] = JSON.parse(readFileSync("tests/fixtures/all_flags.json", "utf8"));

const node = (o: Partial<OwnershipNode>): OwnershipNode => ({
  company_number: null, company_name: "X", status: "active", depth: 1, control: [], end: null, detail: null, children: [], ...o,
});

// A group like 11771274: a UK parent, owned by a US company, plus a secrecy owner, a loop and an unexplained branch
const TREE: OwnershipNode = node({
  company_number: "00000001", company_name: "EXAMPLE HOLDINGS LIMITED", depth: 0, children: [
    node({ company_number: "00000002", company_name: "EXAMPLE GROUP LIMITED", control: ["ownership-of-shares-75-to-100-percent"], children: [
      node({ company_name: "Example Inc.", depth: 2, end: "non_uk", detail: "Delaware, United States", control: ["voting-rights-75-to-100-percent"] }),
      node({ company_name: "Example Parent Plc", company_number: "00000003", depth: 2, end: "exemption" }),
    ] }),
    node({ company_name: "Offshore Example Ltd", end: "high_risk_jurisdiction", detail: "Belize", control: ["significant-influence-or-control"] }),
    node({ company_name: "Mrs. Jane Example", end: "person", control: ["ownership-of-shares-25-to-50-percent"] }),
    node({ company_number: "00000001", company_name: "EXAMPLE HOLDINGS LIMITED", end: "circular", status: null }),
    node({ company_number: "00000004", company_name: "QUIET LTD", end: "unexplained" }),
  ],
});
const GROUP: Report = {
  ...MEDIUM, ownership: TREE,
  active_pscs: [{ name: "Mrs. Jane Example", kind: "individual-person-with-significant-control", appointed_on: "2020-01-01",
    nationality: "British", country_of_residence: "England", natures_of_control: ["ownership-of-shares-25-to-50-percent"] }],
};

function tree() {
  return screen.getByRole("list", { name: "Ownership chain, from this company up to its owners" });
}

describe("ownership tree", () => {
  it("is one nested list: the company at the top, its owners below", () => {
    render(<ReportView report={GROUP} />);
    const root = tree().querySelector(":scope > li") as HTMLElement;
    expect(within(root).getAllByText("EXAMPLE HOLDINGS LIMITED")[0]).toBeInTheDocument();
    const owners = root.querySelector(":scope > ul")!.querySelectorAll(":scope > li");
    expect(owners).toHaveLength(5);
    expect(owners[0].querySelector(":scope > ul")!.children).toHaveLength(2);   // the parent's own owners
  });

  it("each box shows name, number, country, control and how the branch ends, in words", () => {
    render(<ReportView report={GROUP} />);
    const box = (name: string) => within(tree()).getAllByText(name)[0].closest(".org-box") as HTMLElement;
    expect(box("EXAMPLE GROUP LIMITED")).toHaveTextContent("00000002");
    expect(box("EXAMPLE GROUP LIMITED")).toHaveTextContent("Country: UK");
    expect(box("EXAMPLE GROUP LIMITED")).toHaveTextContent("Control: Owns 75-100% of shares");
    expect(box("Example Inc.")).toHaveTextContent("Country: United States");
    expect(box("Example Inc.")).toHaveTextContent("Ends at: Registered outside the UK");
    expect(box("Offshore Example Ltd")).toHaveTextContent("Ends at: Secrecy or high-risk jurisdiction");
    expect(box("Example Parent Plc")).toHaveTextContent("Ends at: Listed company");
    expect(box("Jane Example")).toHaveTextContent("Ends at: Real person found");
    expect(box("Jane Example")).toHaveTextContent("Country: England");           // from the owner's record
    expect(box("QUIET LTD")).toHaveTextContent("Ends at: Unexplained");
    const loop = within(tree()).getAllByText("EXAMPLE HOLDINGS LIMITED")[1].closest(".org-box")!;
    expect(loop).toHaveTextContent("Ends at: Loop back into the chain");
  });

  it("every way a branch can end has words, a tone and an icon", () => {
    const { container } = render(<ReportView report={GROUP} />);
    for (const chip of container.querySelectorAll(".org-box p.rounded-full")) {
      expect(chip.querySelector("svg")).not.toBeNull();
      expect(chip.textContent?.replace("Ends at: ", "").trim().length).toBeGreaterThan(3);
    }
    for (const end of ["person", "exemption", "non_uk", "high_risk_jurisdiction", "unexplained", "circular"]) {
      expect(END[end].label).toBeTruthy();
    }
  });

  it("branches collapse and expand with a labelled button", () => {
    render(<ReportView report={GROUP} />);
    const button = within(tree()).getByRole("button", { name: "Hide owners of EXAMPLE GROUP LIMITED" });
    expect(button).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(button);
    // Hidden on screen (CSS on data-closed), still in the page so printing shows every owner
    expect(within(tree()).getByText("Example Inc.").closest("[data-closed]")).not.toBeNull();
    const again = within(tree()).getByRole("button", { name: "Show 2 owners of EXAMPLE GROUP LIMITED" });
    expect(again).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(again);
    expect(within(tree()).getByText("Example Inc.").closest("[data-closed]")).toBeNull();
  });

  it("is a list on phones and a top-down chart only on wide screens", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toMatch(/@media screen and \(min-width: 768px\) \{\s*\.org-tree \{ display: flex/);
    // the indented list uses the tree's own lists only (not lists inside a box)
    expect(css).toMatch(/\.org-children \{ margin-left: 1rem; padding-left: 1rem; border-left/);
  });

  it("country comes from the filing for overseas owners and is UK for Companies House numbers", () => {
    expect(countryOf(node({ end: "high_risk_jurisdiction", detail: "Belize" }), GROUP)).toBe("Belize");
    expect(countryOf(node({ end: "non_uk", detail: "Delaware, United States" }), GROUP)).toBe("United States");
    expect(countryOf(node({ company_number: "SC123456" }), GROUP)).toBe("UK");
    expect(countryOf(node({ end: "unexplained" }), GROUP)).toBeNull();
  });
});

describe("people cards", () => {
  it("initials for the avatar", () => {
    expect(initials("Jane Anne Smith")).toBe("JS");
    expect(initials("Taha Syed")).toBe("TS");
    expect(initials("Mary O'Brien-Jones")).toBe("MO");
    expect(initials("")).toBe("?");
  });

  it("show initials, role chips, nationality and residence", () => {
    render(<ReportView report={LOW} />);
    const card = within(document.getElementById("people")!).getByText("Alex Example").closest("li")!;
    expect(card).toHaveTextContent("AE");
    expect(within(card).getByText("Director")).toBeInTheDocument();
    expect(card).toHaveTextContent("British");
    expect(card).toHaveTextContent("Lives in United Kingdom");
  });

  it("dual nationality reads naturally", () => {
    const report: Report = { ...LOW, active_officers: [{ ...LOW.active_officers[0], nationality: "British,Irish" }] };
    render(<ReportView report={report} />);
    expect(within(document.getElementById("people")!).getByText("British, Irish")).toBeInTheDocument();
  });

  it("the other-companies bar matches its words", () => {
    const a = { total: 12, active: 8, dissolved: 4, other: 0, same_group: 0, short_appointments: 0,
      outside_group: { new_last_12_months: 0, total: 12, active: 8, dissolved: 4, other: 0 } };
    const { container } = render(<OtherCompaniesBar a={a} group="Example" />);
    expect(container).toHaveTextContent("12 other companies (8 active, 4 dissolved)");
    const segments = [...container.querySelectorAll("[data-segment]")] as HTMLElement[];
    expect(segments.map((s) => [s.dataset.segment, s.style.width])).toEqual([
      ["active", "66.66666666666666%"], ["dissolved", "33.33333333333333%"]]);
  });

  it("no appointments data says so", () => {
    const { container } = render(<OtherCompaniesBar a={null} group="Example" />);
    expect(container).toHaveTextContent("Other companies: not checked");
  });

  it("warning badges go to the person a flag is about, and only them", () => {
    const officer = (name: string) => ({ ...LOW.active_officers[0], name });
    const flags = ["NOMINEE_DIRECTOR_PATTERN", "IDV_INCOMPLETE", "ALL_DIRECTORS_OVERSEAS"].map((c) => ALL_FLAGS.find((f) => f.code === c)!);
    const report: Report = { ...LOW, active_officers: [officer("SMITH, Jane Anne, Mrs"), officer("OTHER, Person")], red_flags: flags };
    expect(badgesFor(report, ["SMITH, Jane Anne, Mrs"], "officer", "Jane Anne Smith").map((b) => b.text)).toEqual(
      ["Many short, dissolved appointments", "Identity verification overdue", "Lives outside the UK"]);
    expect(badgesFor(report, ["OTHER, Person"], "officer", "Person Other")).toEqual([]);
    render(<ReportView report={report} />);
    const card = within(document.getElementById("people")!).getByText("Jane Anne Smith").closest("li")!;
    expect(within(card).getByRole("list", { name: "Flags about this person" })).toHaveTextContent("Identity verification overdue");
  });

  it("owners get badges for their own jurisdiction flag, and companies show where they are registered", () => {
    const report: Report = { ...MEDIUM, active_pscs: [{ name: "Elite Mind Group Ltd", kind: "corporate-entity-person-with-significant-control",
      appointed_on: "2017-06-26", nationality: null, country_of_residence: null, natures_of_control: ["significant-influence-or-control"],
      identification: { legal_form: null, legal_authority: null, country_registered: "British Virgin Islands", place_registered: null, registration_number: null } }] };
    render(<ReportView report={report} />);
    const card = within(document.getElementById("people")!).getByText("Elite Mind Group Ltd").closest("li")!;
    expect(card).toHaveTextContent("Registered in British Virgin Islands");
    expect(within(card).getByText("Company")).toBeInTheDocument();
    expect(card).toHaveTextContent("Secrecy or high-risk jurisdiction");
  });

  it("possible sanctions matches are badged on the matching person", () => {
    const flag = ALL_FLAGS.find((f) => f.code === "SANCTIONS_POSSIBLE_MATCH")!;   // "a director", Jane Anne Smith
    const report: Report = { ...LOW, red_flags: [flag], active_officers: [{ ...LOW.active_officers[0], name: "SMITH, Jane Anne" }] };
    expect(badgesFor(report, ["SMITH, Jane Anne"], "officer", "Jane Anne Smith").map((b) => b.text)).toEqual(["Possible sanctions match"]);
  });
});
