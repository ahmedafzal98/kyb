import { render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { EvidenceItems } from "@/components/Evidence";
import { ReportView } from "@/components/ReportView";
import { FlagGroups } from "@/components/report/FlagGroups";
import { OTHER_STATUS, OtherCompaniesBar, PeopleCards, roleSince } from "@/components/report/PeopleCards";
import { SanctionsPanel, groupByEntry } from "@/components/report/SanctionsPanel";
import { TimelineView, quietTimelineText } from "@/components/report/TimelineView";
import { evidenceLines } from "@/lib/evidenceText";
import { MAX_DETAIL, keyFindings } from "@/lib/findings";
import { controlSentence, formatDate, hardStopText, plainWording, roleName, statusLabel, tidyTitle } from "@/lib/format";
import { headline } from "@/lib/headlines";
import { endOf, countryOf } from "@/lib/ownershipView";
import type { Flag, Officer, Report, SanctionsMatch } from "@/lib/types";
import { WHY_IT_MATTERS, whyItMatters } from "@/lib/whyItMatters";

import { LOW, MEDIUM } from "./fixtures";

const ALL_FLAGS: Flag[] = JSON.parse(readFileSync("tests/fixtures/all_flags.json", "utf8"));
const byCode = (code: string) => ALL_FLAGS.find((f) => f.code === code)!;
const finding = (r: Report, id: string) => keyFindings(r).find((f) => f.id === id)!;

const RAW = [
  /\b\d{4}-\d{2}-\d{2}\b/,                       // ISO dates
  /\b[a-z]+(?:_[a-z]+)+\b/,                      // snake_case keys
  /\b[a-z]+\.[a-z_]+\b/,                         // dotted keys such as accounts.overdue
  /llp-designated-member|corporate-secretary/,  // role codes
  /: (yes|no|true|false)\b/,                     // raw booleans
  /country of residence/,                        // a raw key
];

function ownerFlag(code: string, kind: "company" | "person" | "legal_person", place: string, extra = {}): Flag {
  return {
    code, severity: code === "HIGH_RISK_JURISDICTION_PSC" ? "high" : code === "NON_UK_PSC" ? "medium" : "low",
    points: code === "HIGH_RISK_JURISDICTION_PSC" ? 30 : code === "NON_UK_PSC" ? 15 : 5,
    reason: `Owner X, an owner of EXAMPLE LTD (00000001), is somewhere (${place})`,
    evidence: [{ field: "ownership", value: {
      company_number: "00000001", company_name: "EXAMPLE LTD", depth: 0, owner_name: "Owner X", owner_kind: kind,
      jurisdiction: place, ...(kind === "person" ? { country_of_residence: place } : {}), ...extra,
    } }],
  };
}

function withFlags(report: Report, flags: Flag[], extra: Partial<Report> = {}): Report {
  return { ...report, red_flags: flags, ...extra };
}

// ---------- 6. Readable evidence ----------

describe("6. readable evidence in every flag", () => {
  it.each(ALL_FLAGS.filter((f) => !f.code.startsWith("SANCTIONS")).map((f) => [f.code, f] as const))(
    "%s evidence is plain sentences with no raw keys, codes or ISO dates", (_, flag) => {
      const lines = evidenceLines(flag, LOW.company);
      expect(lines.length).toBeGreaterThan(0);
      for (const { text } of lines) {
        for (const pattern of RAW) expect(text, `${flag.code}: ${text}`).not.toMatch(pattern);
        expect(text).toMatch(/[.]$/);
      }
    });

  it("September is written Sep, like the other months", () => {
    expect(formatDate("2026-09-16")).toBe("16 Sep 2026");
  });

  it("overdue accounts give the due date in words", () => {
    const flag: Flag = { code: "OVERDUE_FILINGS", severity: "medium", points: 15, reason: "Accounts are overdue",
      evidence: [{ field: "accounts.next_accounts.overdue", value: true }] };
    const company = { ...LOW.company, accounts: { overdue: true, next_due: "2026-09-16", last_made_up_to: null } };
    expect(evidenceLines(flag, company)[0].text).toBe("The accounts are overdue: they were due by 16 Sep 2026.");
  });

  it("an LLP designated member's role is in words", () => {
    const flag: Flag = { code: "ALL_DIRECTORS_OVERSEAS", severity: "low", points: 5, reason: "All active members (1) live outside the UK",
      evidence: [{ field: "officer", value: { name: "A Member", role: "llp-designated-member", country_of_residence: "Russia" } }] };
    expect(evidenceLines(flag)[0].text).toBe("A Member, LLP designated member, lives in Russia.");
  });

  it("dates and role codes in the full reason read as words", () => {
    expect(plainWording("Identity verification of X is not complete (was due by 2026-01-15)")).toBe(
      "Identity verification of X is not complete (was due by 15 Jan 2026)");
    expect(plainWording("EXAMPLE NOMINEES LIMITED (corporate-secretary) is a company")).toBe(
      "EXAMPLE NOMINEES LIMITED (secretary (a company)) is a company");
    expect(plainWording("X (llp-designated-member)")).toBe("X (LLP designated member)");
  });

  it("an owner's country taken from its address says so", () => {
    const flag = ownerFlag("HIGH_RISK_JURISDICTION_PSC", "legal_person", "Cayman Islands",
      { address_country: "Cayman Islands", country_source: "country taken from the owner's address" });
    const text = evidenceLines(flag).map((l) => l.text).join(" ");
    expect(text).toContain("The country was taken from the owner's address");
    expect(headline(flag)).toBe("An owner is based in Cayman Islands, a high-risk or secrecy jurisdiction");
  });

  it("a duplicated filing in RAPID_CHANGES says two filings were found", () => {
    const flag: Flag = { code: "RAPID_CHANGES", severity: "medium", points: 15, reason: "x",
      evidence: [{ field: "event", value: { date: "2025-03-19", kind: "director_left", description: "Director left: A Person", link: "https://find-and-update.company-information.service.gov.uk/x", filings: 2 } }] };
    expect(evidenceLines(flag)[0].text).toBe(
      "19 Mar 2025: Director left: A Person (2 filings were found for this change; it is counted once).");
  });

  it("sanctions flags show the headline, why it matters and a link, not raw evidence", () => {
    const flag = byCode("SANCTIONS_MATCH");
    render(<FlagGroups flags={[flag]} names={[]} checked="" />);
    const card = screen.getByText(headline(flag)).closest("li")!;
    expect(within(card).getByText(/Why this matters:/)).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: "See the sanctions matches" })).toHaveAttribute("href", "#sanctions");
    expect(within(card).queryByRole("button", { name: /details and evidence/ })).not.toBeInTheDocument();
    expect(card).not.toHaveTextContent("RUS0001");
    const { container } = render(<EvidenceItems flag={flag} />);
    expect(within(container).getByRole("link", { name: "See the sanctions matches" })).toBeInTheDocument();
  });

  it("insolvency overdue filings are a note that explains why", () => {
    const flag: Flag = { code: "OVERDUE_FILINGS", severity: "info", points: 0,
      reason: "Accounts are overdue; accounts are not usually filed during insolvency (the company is in liquidation)",
      evidence: [{ field: "accounts.overdue", value: true }, { field: "company_status", value: "liquidation" }] };
    const text = evidenceLines(flag).map((l) => l.text).join(" ");
    expect(text).toContain('status as "In liquidation"');
    expect(text).toContain("not usually filed while a company is in an insolvency process");
    expect(whyItMatters(flag)).not.toMatch(/badly run/);
    const report = withFlags(LOW, [flag], { company: { ...LOW.company, company_status: "liquidation" } });
    expect(finding(report, "filings")).toMatchObject({ status: "na", detail: "Overdue: not usually filed during insolvency" });
  });
});

// ---------- New flags: owners of every kind ----------

describe("owner jurisdictions on the website", () => {
  it("an owner living in Russia shows in the overseas finding", () => {
    const report = withFlags(LOW, [ownerFlag("OWNER_LIVES_OVERSEAS", "person", "Russia")]);
    expect(finding(report, "overseas")).toMatchObject({ status: "warn", detail: "Owner lives in Russia" });
    expect(headline(report.red_flags[0])).toBe("An owner lives outside the UK (Russia)");
    expect(WHY_IT_MATTERS.OWNER_LIVES_OVERSEAS).toBeTruthy();
  });

  it("an owner living in Iran is high risk and worded as where they live", () => {
    const flag = ownerFlag("HIGH_RISK_JURISDICTION_PSC", "person", "Iran");
    expect(finding(withFlags(LOW, [flag]), "overseas")).toMatchObject({ status: "fail", detail: "Owner lives in Iran" });
    expect(headline(flag)).toBe("An owner lives in Iran, a high-risk or secrecy jurisdiction");
  });

  it("a government owner is worded as governed by law, and a company as registered", () => {
    const government = ownerFlag("HIGH_RISK_JURISDICTION_PSC", "legal_person", "Iran");
    expect(headline(government)).toBe("An owner is governed by law in Iran, a high-risk or secrecy jurisdiction");
    expect(finding(withFlags(LOW, [government]), "overseas").detail).toBe("Owner governed by law in Iran");
    const company = ownerFlag("HIGH_RISK_JURISDICTION_PSC", "company", "Belize");
    expect(headline(company)).toBe("An owner is registered in Belize, a high-risk or secrecy jurisdiction");
    expect(finding(withFlags(LOW, [company]), "overseas").detail).toBe("1 company in Belize");
  });

  it("with no owner abroad the finding covers all kinds of owner", () => {
    expect(finding(LOW, "overseas").detail).toBe("No owners outside the UK");
  });

  it("a state owner gets an information badge on the owner card and in the tree", () => {
    const report: Report = {
      ...LOW,
      active_pscs: [{ name: "Government Of Example", kind: "legal-person-person-with-significant-control", appointed_on: "2016-04-06",
        nationality: null, country_of_residence: null, natures_of_control: ["ownership-of-shares-75-to-100-percent"], state_owner: true,
        identification: { legal_form: "National Government", legal_authority: "Law Of The Islamic Republic Of Iran",
          country_registered: null, place_registered: null, registration_number: null } }],
    };
    render(<PeopleCards report={report} />);
    expect(screen.getByText("State or government owner")).toBeInTheDocument();
    expect(screen.getByText("Governed by: Law of the Islamic Republic of Iran")).toBeInTheDocument();
    const leaf = { company_number: null, company_name: "Government Of Example", status: null, depth: 1, control: [],
      end: "legal_person", detail: "Iran", jurisdiction: "high_risk", state_owner: true, children: [] };
    expect(endOf(leaf)).toEqual({ label: "Legal person in a secrecy or high-risk jurisdiction", tone: "secrecy" });
    expect(countryOf(leaf, report)).toBe("Iran");
  });
});

// ---------- 5. Sanctions by company number ----------

const NUMBER_MATCH: SanctionsMatch = {
  result: "match", who: "the company", subject_name: "MELLI BANK PLC", list_name: "MELLI BANK PLC", list_entry_id: "INU0308",
  regime: "Iran (Nuclear)", designated_on: "01/03/2020", similarity: 100, dob_comparison: "not_applicable", matched_on: "company_number",
};
const PREVIOUS_NAME: SanctionsMatch = { ...NUMBER_MATCH, who: "a previous name of the company", subject_name: "MELLI IRAN PLC",
  matched_on: "name" };

describe("5 and 7. sanctions matched on the company number", () => {
  const flag: Flag = { code: "SANCTIONS_MATCH", severity: "hard_stop", points: 0, reason: "x",
    evidence: [{ field: "sanctions", value: NUMBER_MATCH }, { field: "sanctions", value: PREVIOUS_NAME }] };

  it("is worded as what the list gives, and that a person must confirm", () => {
    expect(headline(flag)).toBe("The UK Sanctions List gives this company's number (entry INU0308); a person must confirm");
    expect(hardStopText(flag)).toBe("Hard stop: the UK Sanctions List gives this company's number (entry INU0308); a person must confirm");
    expect(finding(withFlags(LOW, [flag]), "sanctions").detail).toBe("Company number on the list: a person must confirm");
    for (const text of [headline(flag), hardStopText(flag)]) expect(text).not.toMatch(/is sanctioned|fraudulent/i);
  });

  it("groups matches for one list entry into one card", () => {
    expect(groupByEntry([NUMBER_MATCH, PREVIOUS_NAME, { ...NUMBER_MATCH, list_entry_id: "INU0001" }]).map((g) => g.length)).toEqual([2, 1]);
    const report: Report = { ...LOW, sanctions: { ...LOW.sanctions, matches: [NUMBER_MATCH, PREVIOUS_NAME] } };
    render(<SanctionsPanel report={report} names={new Map()} />);
    expect(screen.getAllByText("Entry INU0308", { exact: false })).toHaveLength(1);
    expect(screen.getByText("Company number and a previous name (MELLI IRAN PLC)")).toBeInTheDocument();
    expect(screen.getByText(/^A possible match: needs a person to confirm$/)).toBeInTheDocument();
  });
});

// ---------- 8. LLP and LP wording ----------

const MEMBER: Officer = {
  name: "SMITH, Anna", role: "llp-designated-member", appointed_on: "2019-05-01", nationality: "Citizen Of Usa",
  country_of_residence: "Russia", identity_verification: "complete", identity_verification_due_on: null, appointments: null,
};

describe("8. LLP members and partnerships", () => {
  const llp: Report = { ...LOW, company: { ...LOW.company, type: "llp" }, active_officers: [MEMBER, { ...MEMBER, name: "JONES, Ben" }] };

  it("the people section says members and 'LLP designated member since'", () => {
    render(<PeopleCards report={llp} />);
    expect(screen.getByRole("heading", { name: "Active members (2)" })).toBeInTheDocument();
    expect(screen.getAllByText("LLP designated member since 1 May 2019")).toHaveLength(2);
    expect(roleSince("corporate-llp-member", "2020-01-01")).toBe("LLP member since 1 Jan 2020");
    expect(roleName("llp-designated-member")).toBe("LLP designated member");
  });

  it("flags and key findings say members", () => {
    const flag: Flag = { code: "ALL_DIRECTORS_OVERSEAS", severity: "low", points: 5, reason: "All active members (2) live outside the UK",
      evidence: llp.active_officers.map((o) => ({ field: "officer", value: { name: o.name, role: o.role, country_of_residence: "Russia" } })) };
    expect(headline(flag)).toBe("All the members live outside the UK");
    expect(whyItMatters(flag)).toBe("With no member in the UK, the company is harder to contact and to hold to account.");
    const report = withFlags(llp, [flag]);
    expect(finding(report, "directors")).toMatchObject({ label: "Members' history", detail: "All members live outside the UK" });
  });

  it("a limited partnership needs no business activity", () => {
    const lp: Report = { ...LOW, company: { ...LOW.company, company_number: "SL027245", type: "limited-partnership", sic_descriptions: [] },
      active_officers: [] };
    expect(finding(lp, "activity")).toMatchObject({ status: "na", detail: "Not required for a partnership" });
  });
});

// ---------- 9. Empty timeline ----------

describe("9. an empty timeline does not always mean a stable company", () => {
  const quiet = (r: Report) => ({ ...r, timeline: { ...r.timeline, events: [] } });

  it("an active company with nothing wrong is called stable", () => {
    expect(quietTimelineText(quiet(LOW))).toMatch(/usually means a stable company/);
  });

  it.each([
    ["not active", { ...quiet(LOW), company: { ...LOW.company, company_status: "liquidation" } }],
    ["a hard stop", { ...quiet(LOW), red_flags: [byCode("SANCTIONS_MATCH")] }],
    ["overdue filings", { ...quiet(LOW), red_flags: [byCode("OVERDUE_FILINGS")] }],
  ])("%s: says only that no changes were filed", (_, report) => {
    render(<TimelineView report={report as Report} />);
    expect(screen.getByText(/No changes were filed in this period\./)).toBeInTheDocument();
    expect(screen.queryByText(/stable company/)).not.toBeInTheDocument();
  });

  it("a duplicated filing is shown once with both links", () => {
    const report: Report = { ...LOW, timeline: { ...LOW.timeline, events: [{ date: "2025-03-19", kind: "director_left",
      description: "Director left: A Person", link: "https://x/1", filings: 2, links: ["https://x/1", "https://x/2"] }] } };
    render(<TimelineView report={report} />);
    expect(screen.getByText("2 filings were found for this change; it is counted once.")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /View the filing/ })).toHaveLength(2);
  });
});

// ---------- 10. Raw words ----------

describe("10. raw words", () => {
  it("statuses read as words", () => {
    expect(statusLabel("active")).toBe("Active");
    expect(statusLabel("liquidation")).toBe("In liquidation");
    expect(finding({ ...LOW, company: { ...LOW.company, company_status: "liquidation" } }, "status").detail).toBe("In liquidation");
  });

  it("nationalities are tidied", () => {
    expect(tidyTitle("Citizen Of Usa")).toBe("Citizen of USA");
    expect(tidyTitle("Islamic Republic Of Iran")).toBe("Islamic Republic of Iran");
    render(<PeopleCards report={{ ...LOW, active_officers: [{ ...MEMBER, role: "director" }] }} />);
    expect(screen.getByText("Citizen of USA")).toBeInTheDocument();
  });

  it("'other' companies are explained", () => {
    const a = { total: 1, active: 0, dissolved: 0, other: 1, same_group: 0, short_appointments: 0,
      outside_group: { new_last_12_months: 0, total: 1, active: 0, dissolved: 0, other: 1 } };
    const { container } = render(<OtherCompaniesBar a={a} group="Example" />);
    expect(container).toHaveTextContent(`1 other company (1 ${OTHER_STATUS})`);
    expect(container).not.toHaveTextContent("(1 other)");
  });

  it("natures of control read as sentences", () => {
    expect(controlSentence("part-right-to-share-surplus-assets-25-to-50-percent-limited-liability-partnership"))
      .toBe("Has a right to 25-50% of the surplus assets if the partnership is wound up");
    expect(controlSentence("right-to-appoint-and-remove-members-limited-liability-partnership")).toBe("Can appoint and remove the members");
    expect(controlSentence("voting-rights-75-to-100-percent-as-trust")).toBe("Holds 75-100% of the votes (as a trustee)");
    expect(controlSentence("ownership-of-shares-25-to-50-percent")).toBe("Owns 25-50% of the shares");
  });
});

// ---------- 11. Recent changes count ----------

describe("11. recent changes", () => {
  it("gives the number of changes when none are unusual", () => {
    const events = [1, 2, 3].map((d) => ({ ...LOW.timeline.events[0], date: `2026-0${d}-01` }));
    expect(finding({ ...LOW, timeline: { ...LOW.timeline, events } }, "changes").detail).toBe("3 changes, none unusual");
    expect(finding({ ...LOW, timeline: { ...LOW.timeline, events: events.slice(0, 1) } }, "changes").detail).toBe("1 change, none unusual");
    expect(finding({ ...LOW, timeline: { ...LOW.timeline, events: [] } }, "changes").detail).toBe("No changes in the last 24 months");
  });

  it("every key finding stays short", () => {
    for (const f of keyFindings(MEDIUM)) expect(f.detail.length).toBeLessThanOrEqual(MAX_DETAIL);
  });

  it("the whole report renders with the new flags", () => {
    render(<ReportView report={withFlags(MEDIUM, [...MEDIUM.red_flags, ownerFlag("OWNER_LIVES_OVERSEAS", "person", "Russia")])} />);
    expect(within(document.getElementById("flags")!).getByText("An owner lives outside the UK (Russia)")).toBeInTheDocument();
  });
});
