import { fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

import { ReportView } from "@/components/ReportView";
import { evidenceLines } from "@/lib/evidenceText";
import { keyFindings } from "@/lib/findings";
import { headline } from "@/lib/headlines";
import { badgesFor } from "@/lib/personFlags";
import { summaryText } from "@/lib/summary";
import type { Flag, Report } from "@/lib/types";

import { LOW } from "./fixtures";

vi.mock("next/navigation", () => ({ usePathname: () => "/company/00445790", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn() }) }));

const ALL_FLAGS: Flag[] = JSON.parse(readFileSync("tests/fixtures/all_flags.json", "utf8"));
const flagOf = (code: string) => structuredClone(ALL_FLAGS.find((f) => f.code === code)!);

/** The fixture flag, about the LOW report's director. */
function aboutDirector(code: string): Flag {
  const flag = flagOf(code);
  const v = flag.evidence[0].value as Record<string, unknown>;
  Object.assign(v, { name: "EXAMPLE, Alex", display_name: "Alex EXAMPLE", register_name: "Alex EXAMPLE" });
  return flag;
}

const checked = { checked: true, people_checked: 3, notes: [] };
const withFlag = (code: string): Report => ({ ...LOW, disqualifications: checked, red_flags: [aboutDirector(code)] });
const finding = (r: Report) => keyFindings(r).find((f) => f.id === "disqualified")!;

describe("disqualified directors: 12th key finding", () => {
  it("passes with the number of people checked, right after directors' history", () => {
    const findings = keyFindings({ ...LOW, disqualifications: checked });
    expect(findings).toHaveLength(12);
    const i = findings.findIndex((f) => f.id === "disqualified");
    expect(findings[i - 1].id).toBe("directors");
    expect(findings[i]).toMatchObject({ label: "Disqualified directors", status: "pass", detail: "None found (3 names checked)" });
  });

  it("fails on a current disqualification and warns on an ended one", () => {
    expect(finding(withFlag("DIRECTOR_DISQUALIFIED"))).toMatchObject({ status: "fail", detail: "Possible match: currently disqualified" });
    expect(finding(withFlag("DIRECTOR_PREVIOUSLY_DISQUALIFIED")).detail).toBe("Possible match: disqualification ended");
  });

  it("warns when the register could not be searched, and is left out of reports saved before the check", () => {
    expect(finding({ ...LOW, disqualifications: { ...checked, checked: false } }).status).toBe("warn");
    expect(keyFindings(LOW)).toHaveLength(11);
  });
});

describe("disqualified directors: wording", () => {
  it("evidence says possible match, gives dates, reason and the Companies House link", () => {
    const [line] = evidenceLines(flagOf("DIRECTOR_DISQUALIFIED"));
    expect(line.text).toMatch(/^Possible match: same name and birth month\/year\./);
    expect(line.text).toContain("1 Mar 2020");
    expect(line.text).toContain("1 Mar 2030");
    expect(line.text).toContain("unfit conduct as a director of an insolvent company (CDDA 1986, s6)");
    expect(line.text).toContain("born May 1970");
    expect(line.link?.href).toBe("https://find-and-update.company-information.service.gov.uk/disqualified-officers/natural/abc123");
    for (const code of ["DIRECTOR_DISQUALIFIED", "DIRECTOR_PREVIOUSLY_DISQUALIFIED"]) {
      expect(headline(flagOf(code))).toMatch(/possible match.*same name and birth month\/year/i);
      expect(headline(flagOf(code))).not.toMatch(/same person|is disqualified\b/i);
    }
  });

  it("badges the person in People and shows the flag in Red flags", () => {
    const report = withFlag("DIRECTOR_DISQUALIFIED");
    expect(badgesFor(report, ["EXAMPLE, Alex"], "officer", "Alex Example").map((b) => b.text))
      .toContain("Possible match: disqualified director");
    expect(badgesFor(report, ["EXAMPLE, Alex"], "owner", "Alex Example")).toEqual([]);
    render(<ReportView report={report} />);
    expect(screen.getAllByText("Possible match: disqualified director").length).toBeGreaterThan(0);
    const card = screen.getByText(/Possible match for a currently disqualified director/).closest("li")!;
    fireEvent.click(within(card).getByRole("button", { name: /details and evidence/ }));
    expect(within(card).getByRole("link", { name: /register entry on Companies House/ })).toBeInTheDocument();
  });

  it("is in the copy summary", () => {
    expect(summaryText(withFlag("DIRECTOR_DISQUALIFIED")))
      .toContain("- Fail: Disqualified directors: Possible match: currently disqualified");
  });
});

describe("disqualified directors: companies", () => {
  /** The fixture flag, about a corporate director: no birth date, only the name compared. */
  function aboutCompany(code: string): Flag {
    const flag = flagOf(code);
    const v = flag.evidence[0].value as Record<string, unknown>;
    delete v.date_of_birth;
    Object.assign(v, { name: "ACME HOLDINGS LIMITED", display_name: "ACME HOLDINGS LIMITED", role: "a corporate director",
      subject_kind: "company", register_name: "ACME HOLDINGS LTD", match_basis: "possible match: same name",
      url: "https://find-and-update.company-information.service.gov.uk/disqualified-officers/corporate/corp9" });
    return flag;
  }

  it("says same name only, never birth month/year, and links to the corporate entry", () => {
    const flag = aboutCompany("DIRECTOR_DISQUALIFIED");
    expect(headline(flag)).toBe("Possible match for a currently disqualified director: same name");
    const [line] = evidenceLines(flag);
    expect(line.text).toMatch(/^Possible match: same name\. ACME HOLDINGS LIMITED \(a corporate director\) matches/);
    expect(line.text).not.toContain("birth");
    expect(line.link?.href).toContain("/disqualified-officers/corporate/corp9");
  });

  it("a flag about a person and a company names both bases", () => {
    const flag = flagOf("DIRECTOR_PREVIOUSLY_DISQUALIFIED");
    flag.evidence.push(aboutCompany("DIRECTOR_PREVIOUSLY_DISQUALIFIED").evidence[0]);
    expect(headline(flag)).toBe("2 possible matches for a director whose disqualification ended: same name, and birth month/year for people");
  });

  it("badges a corporate owner", () => {
    const flag = aboutCompany("DIRECTOR_DISQUALIFIED");
    Object.assign(flag.evidence[0].value as Record<string, unknown>, { role: "a corporate owner" });
    const report = { ...LOW, disqualifications: checked, red_flags: [flag] };
    expect(badgesFor(report, ["ACME HOLDINGS LIMITED"], "owner", "Acme Holdings Limited").map((b) => b.text))
      .toEqual(["Possible match: disqualified director"]);
    expect(badgesFor(report, ["ACME HOLDINGS LIMITED"], "officer", "Acme Holdings Limited")).toEqual([]);
  });
});
