import { act, fireEvent, render, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppBar } from "@/components/AppBar";
import { ReportView } from "@/components/ReportView";
import { summaryText } from "@/lib/summary";

import { HIGH_HARD_STOP, LOW, MEDIUM } from "./fixtures";

vi.mock("next/navigation", () => ({ usePathname: () => "/company/00445790", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn() }) }));

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const css = readFileSync("src/app/globals.css", "utf8");
const bar = (c: HTMLElement) => c.querySelector("[data-compact-bar]") as HTMLElement;
const header = (c: HTMLElement) => c.querySelector("[data-report-header]") as HTMLElement;

/** IntersectionObservers we can fire by hand, told apart by what they watch. */
function controllableObservers() {
  const watching: { el: Element; cb: IntersectionObserverCallback }[] = [];
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private cb: IntersectionObserverCallback) {}
    observe(el: Element) { watching.push({ el, cb: this.cb }); }
    unobserve() {} disconnect() {} takeRecords() { return []; }
  });
  return (el: Element, entry: Partial<IntersectionObserverEntry>) => {
    for (const w of watching.filter((x) => x.el === el)) w.cb([{ target: el, ...entry } as IntersectionObserverEntry], {} as IntersectionObserver);
  };
}

describe("compact sticky header", () => {
  it("at the top of the page the full header is live and the compact bar is hidden and inert", () => {
    const { container } = render(<ReportView report={MEDIUM} />);
    expect(bar(container)).toHaveAttribute("data-shown", "false");
    expect(bar(container)).toHaveAttribute("aria-hidden", "true");
    expect(bar(container).hasAttribute("inert")).toBe(true);
    expect(header(container).querySelector("h1")).toHaveTextContent(MEDIUM.company.company_name);
    // The full header's breadcrumb, number, chips and PDF hint are all there
    expect(within(header(container)).getAllByText(/Company number 06898471/).length).toBeGreaterThan(0);
    expect(within(header(container)).getByText(/Choose “Save as PDF”/)).toBeInTheDocument();
    expect(within(header(container)).getByRole("link", { name: "UK Company Check" })).toBeInTheDocument();
  });

  it("the full header scrolls away with the page: it is no longer sticky", () => {
    const { container } = render(<ReportView report={LOW} />);
    expect(header(container).className).not.toMatch(/\b(sticky|fixed)\b/);
    expect(bar(container).className).toMatch(/\bfixed\b/);
  });

  it("once the header has scrolled off, the compact bar is live and the full header's controls are inert", () => {
    const fire = controllableObservers();
    const { container } = render(<ReportView report={MEDIUM} />);
    act(() => fire(header(container), { isIntersecting: false, boundingClientRect: { bottom: -40 } as DOMRect }));
    expect(bar(container)).toHaveAttribute("data-shown", "true");
    expect(bar(container)).toHaveAttribute("aria-hidden", "false");
    expect(bar(container).hasAttribute("inert")).toBe(false);
    // One live set of tabs and actions at a time
    // (jsdom does not apply inert, so count the ones that are not inside an inert element)
    const live = () => [...container.querySelectorAll('nav[aria-label="Report sections"]')].filter((n) => !n.closest("[inert]"));
    expect(live()).toHaveLength(1);
    expect(live()[0].getAttribute("data-tabs")).toBe("compact");
    expect(within(bar(container)).getByRole("button", { name: "Copy summary" })).toBeInTheDocument();
    for (const el of header(container).querySelectorAll("nav, p[inert], div[inert]")) expect(el.closest("[inert]")).not.toBeNull();
    // Scrolling back up swaps them again
    act(() => fire(header(container), { isIntersecting: true, boundingClientRect: { bottom: 120 } as DOMRect }));
    expect(bar(container)).toHaveAttribute("data-shown", "false");
    expect(live()).toHaveLength(1);
    expect(live()[0].getAttribute("data-tabs")).toBe("full");
  });

  it("one row: the name (truncated), the risk chip, the tabs and the actions; nothing else", () => {
    const { container } = render(<ReportView report={HIGH_HARD_STOP} />);
    const b = bar(container);
    expect(within(b).getByText(HIGH_HARD_STOP.company.company_name)).toHaveClass("truncate");
    expect(within(b).getByText(/^High/)).toBeInTheDocument();           // the risk chip, with its icon and words
    expect(within(b).queryByRole("heading", { hidden: true })).toBeNull(); // the one h1 stays in the full header
    // No breadcrumb, number/status row or PDF hint in the compact bar
    for (const text of [/UK Company Check/, /Company number/, /Choose “Save as PDF”/, /Active|Dissolved/]) expect(b).not.toHaveTextContent(text);
    expect(b.querySelector("#pdf-hint")).toBeNull();
    // The same seven tabs, with counts
    const tabs = within(b).getAllByRole("link", { hidden: true }).filter((a) => a.getAttribute("href")?.startsWith("#") && a.getAttribute("href") !== "#watch");
    expect(tabs.map((a) => a.getAttribute("href"))).toEqual(["#verdict", "#flags", "#ownership", "#sanctions", "#people", "#timeline", "#summary"]);
  });

  it("is 56px on phones and 64px from 768px, in one row", () => {
    const { container } = render(<ReportView report={LOW} />);
    const row = bar(container).firstElementChild as HTMLElement;
    expect(row.className).toMatch(/\bh-14\b/);
    expect(row.className).toMatch(/\bmd:h-16\b/);
    expect(row.className).toMatch(/\bitems-center\b/);
    expect(row.className).not.toMatch(/flex-wrap/);
  });

  it("actions are icon buttons with names and tooltips from 1024px, and the 'More actions' menu below", async () => {
    const { container } = render(<ReportView report={LOW} />);
    const b = bar(container);
    const icons = (b.querySelector(".lg\\:flex") as HTMLElement);
    for (const name of ["Copy summary", "Print / Save as PDF", "Refresh data from Companies House", "Watch this company (coming soon)"]) {
      const control = within(icons).getByRole(name.startsWith("Refresh") || name.startsWith("Watch") ? "link" : "button", { name, hidden: true });
      expect(control.className, name).toMatch(/\bsize-11\b/);
      expect(control.textContent?.trim()).toBe("");                       // an icon only: the name is the aria-label
    }
    const more = within(b).getByRole("button", { name: "More actions", hidden: true });
    expect(b.querySelector(".lg\\:hidden")!).toContainElement(more);
    expect(more.className).toMatch(/\bsize-11\b/);
  });

  it("the compact bar's copy button copies the same summary", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText: write } });
    const { container } = render(<ReportView report={LOW} />);
    await act(async () => { fireEvent.click(within(bar(container)).getByRole("button", { name: "Copy summary", hidden: true })); });
    expect(write).toHaveBeenCalledWith(summaryText(LOW));
  });

  it("every tab and action in the bar is at least 44px tall", () => {
    const { container } = render(<ReportView report={LOW} />);
    const tabs = [...bar(container).querySelectorAll('nav a')];
    expect(tabs).toHaveLength(7);
    for (const a of tabs) expect(a.className).toMatch(/\bh-full\b/);       // the whole 56 or 64px bar
    for (const b of bar(container).querySelectorAll("button, a[aria-label]")) expect(b.className, b.getAttribute("aria-label") ?? "").toMatch(/\bsize-11\b/);
  });

  it("the site app bar is not sticky on a report page", () => {
    const { container } = render(<AppBar />);
    expect(container.querySelector("header")!.className).not.toMatch(/\b(sticky|fixed)\b/);
  });

  it("the slide takes at most 0.2s and is off with reduced motion; the bar is not printed", () => {
    const { container } = render(<ReportView report={LOW} />);
    const cls = bar(container).className;
    expect(cls).toMatch(/\bduration-200\b/);
    expect(cls).toMatch(/\bmotion-reduce:transition-none\b/);
    expect(cls).toMatch(/\bprint:hidden\b/);
    expect(cls).toMatch(/transition-\[transform,opacity\]/);
  });

  it("anchors land below the bar on a report: 72px on phones, 80px from 768px; nothing keeps the old 160px", () => {
    expect(css).toMatch(/html:has\(\[data-report-header\]\) \{ scroll-padding-top: 4\.5rem; \}/);
    expect(css).toMatch(/min-width: 768px\) \{ html:has\(\[data-report-header\]\) \{ scroll-padding-top: 5rem; \}/);
    expect(css).toMatch(/@media print \{\n  @page \{ margin: 14mm; \}\n  html \{ scroll-padding-top: 0; \}/);   // print unchanged
    const { container } = render(<ReportView report={MEDIUM} />);
    expect(container.innerHTML).not.toContain("scroll-mt-40");
  });

  it("print: the full header is plain black on white and nothing else of the bar prints", () => {
    const { container } = render(<ReportView report={LOW} />);
    expect(header(container).className).toMatch(/print:bg-white/);
    expect(header(container).className).toMatch(/print:text-black/);
    expect(container.querySelector("[data-print-heading]")!.className).toContain("print:block");
    expect(bar(container).className).toContain("print:hidden");
  });
});
