import { fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { ReportView } from "@/components/ReportView";
import { RiskBadge } from "@/components/report/RiskBadge";
import { ScoreGauge } from "@/components/report/ScoreGauge";
import { Term } from "@/components/report/Term";
import { keyFindings } from "@/lib/findings";
import { GLOSSARY } from "@/lib/glossary";
import type { Flag, Report } from "@/lib/types";
import { NEXT_STEP, verdict } from "@/lib/verdict";
import { WHY_IT_MATTERS } from "@/lib/whyItMatters";

import { HIGH_HARD_STOP, LOW, MEDIUM } from "./fixtures";

const ALL_FLAGS: Flag[] = JSON.parse(readFileSync("tests/fixtures/all_flags.json", "utf8"));
const flag = (code: string) => ALL_FLAGS.find((f) => f.code === code)!;
const HIGH: Report = { ...MEDIUM, risk: { level: "High", score: 60, explanation: "High risk: x." } };
const SANCTIONED: Report = { ...LOW, risk: { level: "High", score: 10, explanation: "High risk: y." },
  red_flags: [flag("SANCTIONS_MATCH")] };

describe("suggested next step", () => {
  it.each([
    [LOW, "low", "Nothing stood out in the public data."],
    [MEDIUM, "medium", "Review the points below before onboarding."],
    [HIGH, "high", "Do not proceed without a senior review."],
    [HIGH_HARD_STOP, "stop_inactive", "This company is not active and cannot be onboarded."],
    [SANCTIONED, "stop_sanctions", "Stop and escalate: a possible sanctions match needs to be confirmed by a person."],
  ] as const)("%#: %s", (report, v, text) => {
    expect(verdict(report)).toBe(v);
    expect(NEXT_STEP[v]).toBe(text);
    render(<ReportView report={report} />);
    expect(within(document.getElementById("verdict")!).getByText(text)).toBeInTheDocument();
    expect(screen.getByText(/not legal or compliance advice\. The decision is yours\./)).toBeInTheDocument();
  });

  it("a sanctions match comes before being dissolved", () => {
    const both: Report = { ...HIGH_HARD_STOP, red_flags: [...HIGH_HARD_STOP.red_flags, flag("SANCTIONS_MATCH")] };
    expect(verdict(both)).toBe("stop_sanctions");
  });
});

describe("verdict card", () => {
  it("shows the hard-stop reason and labels the gauge", () => {
    render(<ReportView report={HIGH_HARD_STOP} />);
    const card = document.getElementById("verdict")!;
    expect(within(card).getByText(/^Hard stop: the company is dissolved/)).toBeInTheDocument();
    expect(within(card).getByRole("img", { name: /^Hard stop: always High/ })).toBeInTheDocument();
    expect(within(card).getByText("score 15 of 100")).toBeInTheDocument();
    // engine wording ("its status is 'dissolved'") is shown in plain English
    expect(within(card).getByText("High risk: it is dissolved and Companies House moved it to its default address.")).toBeInTheDocument();
  });

  it("the gauge describes the score and the bands for screen readers", () => {
    render(<ScoreGauge score={35} level="Medium" hardStop={false} />);
    expect(screen.getByRole("img")).toHaveAccessibleName(
      "Score 35 of 100. Bands: 0 to 24 Low, 25 to 49 Medium, 50 and over High. Medium risk.");
  });

  it.each(["Low", "Medium", "High"] as const)("the %s badge has an icon and words, not colour alone", (level) => {
    const { container } = render(<RiskBadge level={level} />);
    expect(container).toHaveTextContent(`${level} risk`);
    expect(container.querySelector("svg")).not.toBeNull();
  });
});

describe("key findings", () => {
  it("covers every required check, each linking to a section that exists", () => {
    const { container } = render(<ReportView report={MEDIUM} />);
    const list = screen.getByRole("heading", { name: "Key findings" }).closest("section")!;
    for (const label of ["Company status", "Age", "Filings", "Registered address", "Ownership identified",
      "Overseas or secrecy-jurisdiction owners", "Directors' history", "Recent changes", "UK Sanctions List"]) {
      // Each check is a chip; choosing it shows its finding and a link to its section
      const chip = within(list).getByRole("button", { name: new RegExp(`: ${label}$`) });
      fireEvent.click(chip);
      expect(chip).toHaveAttribute("aria-pressed", "true");
      const link = within(list).getByRole("link", { name: new RegExp(`^Go to section: ${label}`) });
      expect(container.querySelector(link.getAttribute("href")!)).not.toBeNull();
    }
  });

  it("marks pass, warning and fail with an icon and words for screen readers", () => {
    const report: Report = { ...MEDIUM, red_flags: [...MEDIUM.red_flags, flag("OVERDUE_FILINGS")] };
    const findings = keyFindings(report);
    const by = (id: string) => findings.find((f) => f.id === id)!;
    expect(by("overseas").status).toBe("fail");          // a high flag
    expect(by("filings").status).toBe("warn");           // a medium flag
    expect(by("status").status).toBe("pass");
    expect(by("overseas").detail).toBe("1 company in British Virgin Islands");
    render(<ReportView report={report} />);
    const chips = document.querySelector("[data-findings]") as HTMLElement;
    expect(within(chips).getAllByText(/^(Pass|Warning|Fail):$/).length).toBe(findings.length);
  });

  it("notes are not warnings, and an unchecked sanctions list is", () => {
    const report: Report = { ...LOW, red_flags: [flag("MANY_SIC_CODES")], sanctions: { ...LOW.sanctions, checked: false } };
    const findings = keyFindings(report);
    expect(findings.find((f) => f.id === "activity")!.status).toBe("pass");
    expect(findings.find((f) => f.id === "sanctions")!).toMatchObject({ status: "warn", detail: expect.stringContaining("Not checked") });
  });

  it("a dissolved company fails the status check", () => {
    expect(keyFindings(HIGH_HARD_STOP).find((f) => f.id === "status")!.status).toBe("fail");
  });
});

describe("red flags", () => {
  it("are grouped by severity, highest first", () => {
    const report: Report = { ...MEDIUM, red_flags: [flag("MANY_SIC_CODES"), flag("OVERDUE_FILINGS"), flag("NOT_ACTIVE"), flag("HIGH_RISK_JURISDICTION_PSC")] };
    render(<ReportView report={report} />);
    const section = document.getElementById("flags")!;
    const groups = within(section).getAllByRole("heading", { level: 3 }).map((h) => h.textContent?.trim());
    expect(groups).toEqual(["Hard stops (1)", "High (1)", "Medium (1)", "Notes (1)"]);
  });

  it("every flag code has a plain-English 'Why this matters'", () => {
    for (const f of ALL_FLAGS) {
      expect(WHY_IT_MATTERS[f.code], f.code).toBeTruthy();
      expect(WHY_IT_MATTERS[f.code]).not.toMatch(/is sanctioned|fraudulent|criminal company/i);
    }
  });

  it("shows why it matters, and the evidence only when asked", () => {
    render(<ReportView report={MEDIUM} />);
    const card = within(document.getElementById("flags")!).getByText(/a high-risk or secrecy jurisdiction$/).closest("li")!;
    expect(within(card).getByText(/Why this matters:/)).toBeInTheDocument();
    const button = within(card).getByRole("button", { name: /details and evidence/ });
    expect(button).toHaveAttribute("aria-expanded", "false");
    const onScreen = () => within(card).queryAllByText(/is an owner of .*The owner is a company\./).filter((el) => !el.closest("[data-print-details]"));
    expect(onScreen()).toHaveLength(0);
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(onScreen()).toHaveLength(1);
  });
});

describe("glossary", () => {
  it("a '?' button explains the term and works with the keyboard", () => {
    render(<p>Owners <Term id="psc" /></p>);
    const button = screen.getByRole("button", { name: "What does “PSC” mean?" });
    button.focus();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    expect(screen.getByText(GLOSSARY.psc.text)).toBeInTheDocument();
  });

  it("the report explains PSC, SIC code, hard stop, confirmation statement, secrecy jurisdiction and strike-off", () => {
    const dissolved: Report = { ...HIGH_HARD_STOP, company: { ...HIGH_HARD_STOP.company,
      dissolution: { kind: "compulsory_strike_off", date: "2026-03-03", description: "Struck off", link: "https://find-and-update.company-information.service.gov.uk/x" } } };
    render(<ReportView report={dissolved} />);
    for (const term of ["PSC", "SIC code", "Hard stop", "Confirmation statement", "Secrecy jurisdiction", "Compulsory strike-off"]) {
      expect(screen.getAllByRole("button", { name: `What does “${term}” mean?` }).length).toBeGreaterThan(0);
    }
  });

  it("has an entry for every listed term", () => {
    expect(Object.values(GLOSSARY).map((g) => g.term)).toEqual(expect.arrayContaining(
      ["PSC", "SIC code", "Hard stop", "Compulsory strike-off", "Voluntary strike-off", "Secrecy jurisdiction", "Confirmation statement"]));
  });
});

describe("navigation and motion", () => {
  it("the header band has section tabs that also work on phones", () => {
    render(<ReportView report={LOW} />);
    expect(screen.getByRole("navigation", { name: "Report sections" })).toBeInTheDocument();
    // on phones the same tabs scroll sideways
    expect(screen.getByRole("navigation", { name: "Report sections" }).className).toMatch(/overflow-x-auto/);
  });

  it("respects reduced motion in CSS and in animations", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
    expect(readFileSync("src/components/MotionProvider.tsx", "utf8")).toContain('reducedMotion="user"');
  });
});
