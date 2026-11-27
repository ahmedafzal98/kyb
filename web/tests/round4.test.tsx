import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { evidenceLines } from "@/lib/evidenceText";
import { keyFindings } from "@/lib/findings";
import { headline } from "@/lib/headlines";
import { badgesFor } from "@/lib/personFlags";
import type { Flag, Report } from "@/lib/types";
import { WHY_IT_MATTERS } from "@/lib/whyItMatters";

import { LOW } from "./fixtures";

const ALL_FLAGS: Flag[] = JSON.parse(readFileSync("tests/fixtures/all_flags.json", "utf8"));
const byCode = (code: string) => ALL_FLAGS.find((f) => f.code === code)!;
const withFlags = (flags: Flag[]): Report => ({ ...LOW, red_flags: flags });
const directors = (r: Report) => keyFindings(r).find((f) => f.id === "directors")!;

function officerFlag(code: string, people: { name: string; role?: string; jurisdiction?: string }[]): Flag {
  return {
    code, severity: "medium", points: 15, reason: "x",
    evidence: people.map((p) => ({ field: "officer", value: { role: "director", country_of_residence: p.jurisdiction, ...p } })),
  };
}

describe("DIRECTOR_LIVES_HIGH_RISK", () => {
  const flag = byCode("DIRECTOR_LIVES_HIGH_RISK");

  it("is in the fixture and has every kind of wording", () => {
    expect(flag).toBeTruthy();
    expect(headline(flag)).toBe("A director lives in a high-risk or secrecy jurisdiction (Iran)");
    expect(WHY_IT_MATTERS.DIRECTOR_LIVES_HIGH_RISK).toBeTruthy();
    expect(evidenceLines(flag).map((l) => l.text)).toEqual(["KARIMI, Reza, director, lives in Iran, a high-risk or secrecy jurisdiction."]);
  });

  it("shows on the directors line of the key findings", () => {
    expect(directors(withFlags([flag])).detail).toBe("A director lives in Iran");
    const two = officerFlag("DIRECTOR_LIVES_HIGH_RISK", [{ name: "A", jurisdiction: "Iran" }, { name: "B", jurisdiction: "Panama" }]);
    expect(headline(two)).toBe("2 directors live in high-risk or secrecy jurisdictions (Iran and Panama)");
    expect(directors(withFlags([two])).detail).toBe("2 directors live in Iran and Panama");
  });

  it("words LLP members as members", () => {
    const llp = officerFlag("DIRECTOR_LIVES_HIGH_RISK", [{ name: "A", role: "llp-member", jurisdiction: "Iran" }]);
    expect(headline(llp)).toBe("A member lives in a high-risk or secrecy jurisdiction (Iran)");
    expect(directors(withFlags([llp])).detail).toBe("A member lives in Iran");
  });

  it("puts a badge on the director's card", () => {
    expect(badgesFor(withFlags([flag]), ["KARIMI, Reza"], "officer", "Reza Karimi").map((b) => b.text))
      .toEqual(["Lives in a high-risk or secrecy jurisdiction"]);
  });
});

describe("IDV_INCOMPLETE for owners", () => {
  const flag = byCode("IDV_INCOMPLETE");
  const ownerOnly: Flag = { ...flag, evidence: flag.evidence.filter((e) => e.field === "ownership") };
  const directorOnly: Flag = { ...flag, evidence: flag.evidence.filter((e) => e.field === "officer") };

  it("the fixture has a director and an owner in one flag", () => {
    expect(flag.evidence.map((e) => e.field)).toEqual(["officer", "ownership"]);
    expect(headline(flag)).toBe("Identity verification of a director and an owner is past its due date");
  });

  it("says owner for owners and director for directors", () => {
    expect(headline(ownerOnly)).toBe("An owner's identity verification is past its due date");
    expect(headline(directorOnly)).toBe("A director's identity verification is past its due date");
    const twoOwners: Flag = { ...flag, evidence: [...flag.evidence, flag.evidence[1]] };
    expect(headline(twoOwners)).toBe("Identity verification of a director and 2 owners is past its due date");
    expect(WHY_IT_MATTERS.IDV_INCOMPLETE).toMatch(/owners/);
  });

  it("explains the owner's evidence in plain words", () => {
    expect(evidenceLines(ownerOnly).map((l) => l.text)).toEqual([
      "Mr Omar Example, an owner of EXAMPLE TRADING LTD (00000001): identity verification was due by 1 Feb 2026 and is not complete.",
    ]);
  });

  it("puts the badge on the owner's card as well as the director's", () => {
    const report = withFlags([flag]);
    expect(badgesFor(report, ["Mr Omar Example"], "owner", "Omar Example").map((b) => b.text)).toEqual(["Identity verification overdue"]);
    expect(badgesFor(report, ["SMITH, Jane Anne, Mrs"], "officer", "Jane Anne Smith").map((b) => b.text))
      .toContain("Identity verification overdue");
    expect(directors(withFlags([ownerOnly])).detail).toBe("Identity verification overdue");
  });
});
