import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ReportView } from "@/components/ReportView";
import { InView } from "@/components/report/InView";
import { firstToShow } from "@/components/report/KeyFindings";
import { ownerCompanies, trailsFor } from "@/components/report/KeepDigging";
import { monthLabel, monthsCovered } from "@/components/report/TimelineView";
import { expandForPrint } from "@/components/report/ReportActions";
import { keyFindings } from "@/lib/findings";
import type { Report } from "@/lib/types";

import { HIGH_HARD_STOP, LOW, MEDIUM } from "./fixtures";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** High risk without a hard stop, with a UK company owner and changes in two months. */
const HIGH: Report = {
  ...MEDIUM,
  risk: { level: "High", score: 70, explanation: "High risk: an owner is registered in the British Virgin Islands and filings are overdue." },
  red_flags: [...MEDIUM.red_flags,
    { code: "OVERDUE_FILINGS", severity: "medium", points: 15, reason: "Confirmation statement overdue (due 2026-08-14)", evidence: [] }],
  ownership: { ...MEDIUM.ownership, children: [
    ...MEDIUM.ownership.children,
    { company_number: "01234567", company_name: "HOLDING UK LIMITED", status: "active", depth: 1, control: ["ownership-of-shares-25-to-50-percent"],
      end: null, detail: null, children: [] },
  ] },
  timeline: { months: 24, capped: false, events: [
    { date: "2026-07-12", kind: "address_changed", description: "Registered office address changed", link: "https://find-and-update.company-information.service.gov.uk/f/1" },
    { date: "2026-07-26", kind: "owner_changed", description: "Owner changed: Example", link: "https://find-and-update.company-information.service.gov.uk/f/2" },
    { date: "2025-09-09", kind: "director_appointed", description: "Director appointed: Example Person", link: "https://find-and-update.company-information.service.gov.uk/f/3" },
  ] },
};

const REPORTS: [string, Report][] = [["Low", LOW], ["Medium", MEDIUM], ["High", HIGH], ["High (hard stop)", HIGH_HARD_STOP]];
const css = readFileSync("src/app/globals.css", "utf8");

// ---------- Every section, from each fixture ----------

describe.each(REPORTS)("the %s report", (_, report) => {
  it("has the header band, the verdict and every section, in the design's order", () => {
    const { container } = render(<ReportView report={report} />);
    const header = container.querySelector("[data-report-header]")!;
    expect(header.className).toMatch(/bg-midnight/);
    expect(within(header as HTMLElement).getByRole("heading", { level: 1 })).toHaveTextContent(report.company.company_name);
    const ids = [...container.querySelectorAll("section[id]")].map((s) => s.id);
    // "What this company does" comes first, before the verdict (Round 14)
    // Red flags, Ownership, Sanctions, People, Changes, Company facts (Round 16)
    expect(ids).toEqual(["business", "verdict", "flags", "ownership", "sanctions", "people", "timeline", "summary", "watch"]);
    // The main column, then the side column
    const aside = screen.getByRole("complementary", { name: "More about this company" });
    for (const id of ["watch"]) expect(aside.querySelector(`#${id}`)).not.toBeNull();
    for (const id of ["flags", "ownership", "sanctions", "people", "timeline", "summary"]) expect(aside.querySelector(`#${id}`)).toBeNull();
    expect(within(aside).getByRole("heading", { name: "Keep digging" })).toBeInTheDocument();
    expect(within(aside).getByText("Was this report useful?")).toBeInTheDocument();
  });

  it("shows the real score, the next step and every check", () => {
    render(<ReportView report={report} />);
    const hardStop = report.red_flags.some((f) => f.severity === "hard_stop");
    const gauge = screen.getByRole("img", { name: hardStop ? /^Hard stop: always High\. Score/ : new RegExp(`^Score ${report.risk.score} of 100`) });
    if (!hardStop) expect(gauge).toHaveTextContent(`${report.risk.score}out of 100`);
    expect(screen.getByText("Suggested next step")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { pressed: false }).length + screen.getAllByRole("button", { pressed: true }).length)
      .toBeGreaterThanOrEqual(keyFindings(report).length);
    expect(within(screen.getByRole("list", { name: "Checks" })).getAllByRole("button")).toHaveLength(keyFindings(report).length);
  });

  it("keeps the engine's wording for every flag, and the 'not legal advice' line", () => {
    const { container } = render(<ReportView report={report} />);
    const flags = container.querySelector("#flags")!;
    const counted = report.red_flags.filter((f) => f.severity !== "info").length;
    expect(within(flags as HTMLElement).getByRole("heading", { level: 2 })).toHaveTextContent(`Red flags (${counted})`);
    expect(screen.getAllByText(/not legal or compliance advice/).length).toBeGreaterThan(0);
    expect(container.querySelector("[data-disclaimer]")).toHaveTextContent(/public-data screening, not legal advice or a full AML check/);
  });

  it("headings go in order: one h1, then h2s, with no level skipped", () => {
    const { container } = render(<ReportView report={report} />);
    const levels = [...container.querySelectorAll("h1, h2, h3, h4")].map((h) => Number(h.tagName[1]));
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    expect(levels[0]).toBe(1);
    levels.forEach((l, i) => { if (i > 0) expect(l - levels[i - 1]).toBeLessThanOrEqual(1); });
  });
});

describe("the verdict's checks", () => {
  it("open on the first failure, and choosing one shows its finding and a link to its section", () => {
    const findings = keyFindings(HIGH);
    expect(findings[firstToShow(findings)].status).toBe("fail");
    const { container } = render(<ReportView report={HIGH} />);
    const chips = within(screen.getByRole("list", { name: "Checks" })).getAllByRole("button");
    expect(chips.filter((c) => c.getAttribute("aria-pressed") === "true")).toHaveLength(1);
    fireEvent.click(chips[0]);
    const detail = container.querySelector("[data-finding-detail]")!;
    expect(detail).toHaveTextContent(`${findings[0].label}: ${findings[0].detail}`);
    expect(within(detail as HTMLElement).getByRole("link", { name: `Go to section: ${findings[0].label}` })).toHaveAttribute("href", `#${findings[0].section}`);
  });
});

describe("the header band", () => {
  it("has the actions, a 'Watch this company' link and tabs with counts", () => {
    render(<ReportView report={HIGH} />);
    const watch = screen.getByRole("link", { name: "Watch this company (coming soon)" });
    expect(watch).toHaveAttribute("href", "#watch");
    expect(watch).toHaveTextContent("Coming soon");
    expect(watch.className).toMatch(/\bmd:inline-flex\b/);       // from 768px; the phone menu has it below that
    expect(watch.className).toContain("whitespace-nowrap");
    const nav = screen.getByRole("navigation", { name: "Report sections" });
    expect(within(nav).getByRole("link", { name: "Red flags 2 red flags" })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Changes 3 changes" })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Sanctions 0 possible matches" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Print / Save as PDF" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More actions" })).toBeInTheDocument();
  });
});

describe("watch this company is a waitlist, not a live feature", () => {
  it("the card's heading and text say alerts are coming, and nothing promises live monitoring", () => {
    const { container } = render(<ReportView report={HIGH} />);
    const card = container.querySelector("#watch") as HTMLElement;
    expect(within(card).getByRole("heading", { level: 2 })).toHaveTextContent("Watch this company: join the waitlist for alerts");
    expect(card).toHaveTextContent(/coming soon/i);
    expect(within(card).getByRole("button", { name: "Join the waitlist" })).toBeInTheDocument();
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/Get an email if its owners/);
    expect(text).not.toMatch(/(we are|we're|now) (watching|monitoring)|monitoring is (on|active)|you will get an email if/i);
    // every "watch" control is marked as coming soon
    for (const link of container.querySelectorAll('a[href="#watch"]')) expect(link).toHaveAccessibleName(/coming soon/);
  });
});

describe("changes in the last 24 months", () => {
  it("covers 24 months ending with the report's month", () => {
    const months = monthsCovered("2026-11-27T10:00:00+00:00", 24);
    expect(months).toHaveLength(24);
    expect([months[0], months[23]]).toEqual(["2024-12", "2026-11"]);
    expect(monthLabel("2026-07")).toBe("Jul 2026");
  });

  it("a month chip shows only that month's changes; 'All changes' shows them all", () => {
    const { container } = render(<ReportView report={HIGH} />);
    const timeline = container.querySelector("#timeline") as HTMLElement;
    const items = () => [...timeline.querySelectorAll("ol > li")];
    const hidden = () => items().filter((li) => li.className.includes("hidden")).length;
    expect(hidden()).toBe(0);
    fireEvent.click(within(timeline).getByRole("button", { name: /^Jul 2026/ }));
    expect(hidden()).toBe(1);
    // Printing still shows every change
    for (const li of items()) if (li.className.includes("hidden")) expect(li.className).toContain("print:block");
    fireEvent.click(within(timeline).getByRole("button", { name: "All changes (3)" }));
    expect(hidden()).toBe(0);
  });

  it("the month strip uses theme colours, never risk colours, and is decorative", () => {
    const { container } = render(<ReportView report={HIGH} />);
    const strip = container.querySelector(".heat")!;
    expect(strip).toHaveAttribute("aria-hidden", "true");
    const cells = [...strip.querySelectorAll("[data-changes]")];
    expect(cells).toHaveLength(24);
    expect(cells.find((c) => c.getAttribute("data-month") === "2026-07")!.className).toContain("bg-signal");
    for (const c of cells) expect(c.className).not.toMatch(/bg-(low|medium|high)/);
  });
});

describe("keep digging", () => {
  it("only uses the report's own data: Companies House pages and UK owner companies", () => {
    expect(ownerCompanies(HIGH.ownership)).toEqual([{ name: "HOLDING UK LIMITED", number: "01234567" }]);
    expect(ownerCompanies(MEDIUM.ownership)).toEqual([]);   // an overseas owner has no UK number to check
    const trails = trailsFor(HIGH);
    expect(trails[0]).toMatchObject({ title: "Check HOLDING UK LIMITED", href: "/company/01234567", external: false });
    for (const t of trails.slice(1)) expect(t.href).toMatch(/^https:\/\/find-and-update\.company-information\.service\.gov\.uk\/company\/06898471\//);
  });

  it("is a Midnight card that is not printed", () => {
    const { container } = render(<ReportView report={HIGH} />);
    const card = container.querySelector("[data-keep-digging]")!;
    expect(card.className).toMatch(/bg-midnight/);
    expect(card.className).toContain("print:hidden");
    expect(within(card as HTMLElement).getByRole("link", { name: /Check HOLDING UK LIMITED/ })).toHaveAttribute("href", "/company/01234567");
  });
});

// ---------- Motion ----------

/** An IntersectionObserver that never fires on its own (next/link also uses one). */
class QuietObserver {
  constructor(public callback?: IntersectionObserverCallback) {}
  observe() {} unobserve() {} disconnect() {} takeRecords() { return []; }
}

describe("motion", () => {
  it("a section below the screen waits, then shows once it scrolls into view", () => {
    let callback: IntersectionObserverCallback = () => {};
    vi.stubGlobal("IntersectionObserver", class extends QuietObserver { constructor(cb: IntersectionObserverCallback) { super(cb); callback = cb; } });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ top: 5000 } as DOMRect);
    const { container } = render(<InView className="reveal">text</InView>);
    const el = container.firstElementChild as HTMLElement;
    expect(el.dataset.inview).toBe("false");
    act(() => callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(el.dataset.inview).toBe("true");
  });

  it("reduced motion turns it all off: nothing is hidden or waits", () => {
    vi.stubGlobal("IntersectionObserver", QuietObserver);
    vi.spyOn(window, "matchMedia").mockImplementation((q: string) => ({ matches: q.includes("reduce"), media: q } as MediaQueryList));
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ top: 5000 } as DOMRect);
    const { container } = render(<ReportView report={HIGH} />);
    expect(container.querySelectorAll("[data-inview]")).toHaveLength(0);
    // and in CSS: the count-up and the marker only run without "reduce motion"
    const noPreference = css.split("prefers-reduced-motion: no-preference").slice(1).join("");
    expect(noPreference).toMatch(/\.count-up \{ animation/);
    expect(noPreference).toMatch(/\.score-marker \{ animation/);
    const reduce = css.split("@media (prefers-reduced-motion: reduce)").slice(1).join("");
    expect(reduce).toMatch(/\.reveal \{ opacity: 1 !important; transform: none !important; \}/);
  });

  it("content already on screen never moves after the page loads", () => {
    vi.stubGlobal("IntersectionObserver", QuietObserver);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ top: 100 } as DOMRect);
    const { container } = render(<ReportView report={HIGH} />);
    expect(container.querySelectorAll("[data-inview]")).toHaveLength(0);
  });

  it("no report animation lasts longer than 0.6 seconds", () => {
    const report = css.slice(css.indexOf("/* ---------- Report page motion"), css.indexOf("/* Motion off under"));
    const durations = [...report.matchAll(/(?:animation|transition):[^;]*?(\d*\.?\d+)s/g)].map((m) => Number(m[1]));
    expect(durations.length).toBeGreaterThan(5);
    for (const d of durations) expect(d).toBeLessThanOrEqual(0.6);
  });

  it("nothing moves on hover in the report's reading cards", () => {
    const { container } = render(<ReportView report={HIGH} />);
    for (const card of container.querySelectorAll("#flags li, #people li, .org-box")) expect(card.className).not.toMatch(/\blift\b/);
  });

  it("the score's number is real text, so it shows without the animation", () => {
    const { container } = render(<ReportView report={HIGH} />);
    expect(container.querySelector(".count-up .count-value")).toHaveTextContent("70");
  });
});

// ---------- Print ----------

describe("print view", () => {
  it("every section is expanded: findings, flag details, owners, changes and expanders", () => {
    const { container } = render(<ReportView report={HIGH} />);
    // every check, as a list
    const findings = container.querySelector("[data-print-findings]")!;
    expect(findings.className).toContain("print:block");
    expect(findings.querySelectorAll("li")).toHaveLength(keyFindings(HIGH).length);
    // every flag's details
    expect(container.querySelectorAll("[data-print-details]").length).toBeGreaterThan(0);
    // a closed ownership branch still prints (CSS on data-closed)
    expect(css).toMatch(/@media print \{ \.org-children\[data-closed\] \{ display: block !important; \} \}/);
    // every change, whatever month is chosen
    fireEvent.click(within(container.querySelector("#timeline") as HTMLElement).getByRole("button", { name: /^Sep 2025/ }));
    for (const li of container.querySelectorAll("#timeline ol > li")) {
      if (li.className.includes("hidden")) expect(li.className).toContain("print:block");
    }
    // every <details> opens before printing
    const restore = expandForPrint();
    for (const d of container.querySelectorAll("details")) expect(d).toHaveAttribute("open");
    restore();
  });

  it("buttons, forms and the dark cards are not printed; the header prints black on white", () => {
    const { container } = render(<ReportView report={HIGH} />);
    const header = container.querySelector("[data-report-header]")!;
    expect(header.className).toMatch(/print:bg-white/);
    expect(header.className).toMatch(/print:text-black/);
    expect(screen.getByRole("navigation", { name: "Report sections" }).className).toContain("print:hidden");
    for (const sel of ["[data-keep-digging]", "[data-waitlist]", "[data-feedback]"]) {
      expect(container.querySelector(sel)!.className).toContain("print:hidden");
    }
    expect(screen.getByRole("list", { name: "Checks" }).className).toContain("print:hidden");
    expect(css).toMatch(/@media print \{\s*\*, \*::before, \*::after \{ animation: none !important; transition: none !important; \}/);
  });
});

// ---------- Accessibility ----------

describe("accessibility", () => {
  it("touch targets are at least 44px: checks, month chips, expanders, actions and form buttons", () => {
    const { container } = render(<ReportView report={HIGH} />);
    const targets = [
      ...within(screen.getByRole("list", { name: "Checks" })).getAllByRole("button"),
      ...within(container.querySelector("#timeline") as HTMLElement).getAllByRole("button"),
      ...screen.getAllByRole("button", { name: /details and evidence/ }),
      ...[...container.querySelectorAll("summary")],
      screen.getByRole("button", { name: "Print / Save as PDF" }), screen.getByRole("button", { name: "More actions" }),
      screen.getByRole("button", { name: "Join the waitlist" }), screen.getByRole("button", { name: "Yes" }),
    ];
    for (const t of targets) expect(t.className, t.textContent ?? "").toMatch(/\b(min-h-11|h-11|size-11)\b/);
  });

  it("the glossary '?' has a 44px tap area", () => {
    render(<ReportView report={HIGH} />);
    for (const b of screen.getAllByRole("button", { name: /^What does/ })) expect(b.className).toContain("before:-inset-3");
  });

  it("the people bar uses theme colours, not risk colours", () => {
    const report: Report = { ...HIGH, active_officers: [{ ...HIGH.active_officers[0], appointments: {
      total: 10, active: 4, dissolved: 6, other: 0, same_group: 0, short_appointments: 0, outside_group: { new_last_12_months: 0, total: 10, active: 4, dissolved: 6, other: 0 } } }] };
    const { container } = render(<ReportView report={report} />);
    const segments = [...container.querySelectorAll("[data-segment]")] as HTMLElement[];
    expect(segments.map((s) => s.style.background)).toEqual(["var(--signal)", "var(--midnight)"]);
  });
});
