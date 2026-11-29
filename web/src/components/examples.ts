import type { CheckStatus } from "@/lib/findings";

/** The example companies on the home page. Descriptions are worded carefully: they
 * describe public records, which can change.
 *
 * "Show what we found" lists lines from the report's own key findings: `check` is the id
 * of a card in keyFindings(), and `label` and `text` are that card's words, exactly. tests/design1
 * checks them against saved reports in tests/fixtures/examples/, and fails if they drift.
 * To refresh the saved reports: `.venv/bin/python scripts/make_example_fixtures.py`. */
export interface ExampleFinding { check: string; label: string; status: CheckStatus; text: string }

export const EXAMPLES = [
  { number: "00445790", label: "A large listed company", level: "low" as const, chip: "Low risk",
    text: "Clean record; ownership ends at the stock market.",
    tags: ["Listed company", "No red flags"],
    findings: [
      { check: "ownership", label: "Ownership identified", status: "pass", text: "Ends at a listed company" },
      { check: "directors", label: "Directors' history", status: "pass", text: "No unusual patterns" },
      { check: "sanctions", label: "UK Sanctions List", status: "pass", text: "No matches (14 names checked)" },
    ] as ExampleFinding[] },
  { number: "SL027245", label: "Owners in a secrecy jurisdiction", level: "high" as const, chip: "High risk",
    text: "Two owners in Belize, an overdue filing, and post returned.",
    tags: ["Belize", "Post returned", "Filing overdue"],
    findings: [
      { check: "overseas", label: "Overseas or secrecy-jurisdiction owners", status: "fail", text: "2 companies in Belize" },
      { check: "filings", label: "Filings", status: "warn", text: "Confirmation statement overdue" },
      { check: "address", label: "Registered address", status: "warn", text: "Cannot receive post" },
    ] as ExampleFinding[] },
  { number: "16630719", label: "A dissolved company", level: "stop" as const, chip: "Hard stop",
    text: "Struck off the register by Companies House.",
    tags: ["Dissolved", "Default address"],
    findings: [
      { check: "status", label: "Company status", status: "fail", text: "Dissolved: struck off by Companies House" },
      { check: "address", label: "Registered address", status: "warn", text: "Moved to the Companies House default address" },
      { check: "sanctions", label: "UK Sanctions List", status: "pass", text: "No matches (2 names checked)" },
    ] as ExampleFinding[] },
];
