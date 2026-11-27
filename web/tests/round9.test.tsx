import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { ReportView } from "@/components/ReportView";
import { EXPANDER_BUTTON, Expander } from "@/components/Expander";
import { ControlSummary } from "@/components/report/ControlSummary";
import { expandForPrint } from "@/components/report/ReportActions";
import { summariseControl } from "@/lib/control";
import type { Report } from "@/lib/types";

import { LOW, MEDIUM } from "./fixtures";

afterEach(() => localStorage.clear());

const CONTROL = ["ownership-of-shares-75-to-100-percent", "voting-rights-75-to-100-percent",
  "right-to-appoint-and-remove-directors", "right-to-appoint-and-remove-directors-as-trust",
  "right-to-appoint-and-remove-directors-as-firm"];

// MEDIUM with the owner in the tree and in the people cards holding control in three ways
const OWNER_REPORT: Report = {
  ...MEDIUM,
  ownership: { ...MEDIUM.ownership, children: MEDIUM.ownership.children.map((c) => ({ ...c, control: CONTROL })) },
};

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const path = join(dir, f);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

// ---------- 1. Control details ----------

describe("1. control details inside a tree box", () => {
  it("the tree's styles apply only to the tree's own lists, never to lists inside a box", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    // no descendant selectors that would also reach a list inside a box
    expect(css).not.toMatch(/\.org-tree\s+(ul|li)\b/);
    expect(css).not.toMatch(/\.org-tree ul|\.org-tree li|\.org-children li|\.org-children ul/);
    expect(css).toMatch(/\.org-children > \.org-node::before/);
    const { container } = render(<ReportView report={OWNER_REPORT} />);
    const tree = container.querySelector(".org-tree")!;
    const list = tree.querySelector("[data-control-list]")!;
    expect(list).not.toBeNull();
    // the box's list is a plain bullet list: not one of the tree's lists or items
    expect(list.classList.contains("org-children")).toBe(false);
    expect(list.className).toContain("list-disc");
    for (const item of list.querySelectorAll("li")) expect(item.classList.contains("org-node")).toBe(false);
    // the tree's own lists are marked
    expect(tree.querySelectorAll(".org-node").length).toBeGreaterThanOrEqual(2);
    expect(tree.querySelector(".org-children")).not.toBeNull();
  });

  it.each([
    [CONTROL, "owns 75-100% of shares and votes; can appoint the board: in person, as a trustee and through a firm"],
    [["right-to-appoint-and-remove-directors-as-trust"], "can appoint the board as a trustee"],
    [["right-to-appoint-and-remove-directors-as-trust", "right-to-appoint-and-remove-directors-as-firm"],
      "can appoint the board as a trustee and through a firm"],
    [["right-to-appoint-and-remove-directors", "right-to-appoint-and-remove-directors-as-firm"],
      "can appoint the board: in person and through a firm"],
    [["ownership-of-shares-25-to-50-percent-as-trust"], "owns 25-50% of shares as a trustee"],
    [["ownership-of-shares-75-to-100-percent", "voting-rights-75-to-100-percent"], "owns 75-100% of shares and votes"],
  ])("says each way of control plainly: %j", (codes, text) => {
    expect(summariseControl(codes)).toBe(text);
    expect(summariseControl(codes)).not.toMatch(/\(also|\(/);
  });

  it("the tree box and the people card use the same component and expander", () => {
    render(<ReportView report={OWNER_REPORT} />);
    const tree = document.querySelector(".org-tree") as HTMLElement;
    expect(within(tree).getByRole("button", { name: "Show how they control it" })).toBeInTheDocument();
    expect(within(tree).getByText("Owns 75-100% of shares and votes; can appoint the board: in person, as a trustee and through a firm"))
      .toBeInTheDocument();
    const source = readFileSync("src/components/report/PeopleCards.tsx", "utf8");
    expect(source).toMatch(/<ControlSummary /);
    expect(readFileSync("src/components/report/OwnershipTree.tsx", "utf8")).toMatch(/<ControlSummary /);
  });
});

// ---------- 2. One shared expander ----------

describe("2. expanders look and act like buttons", () => {
  it("shows 'Show ...', turns into 'Hide ...', with aria-expanded and a chevron", async () => {
    render(<ControlSummary codes={CONTROL} />);
    const button = screen.getByRole("button", { name: "Show how they control it" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button.querySelector("svg")).not.toBeNull();
    for (const name of ["min-h-10", "border", "rounded-lg", "hover:bg-secondary", "focus-visible:ring-3"]) {
      expect(button.className.split(" ")).toContain(name);
    }
    const details = button.closest("details")!;
    await act(async () => { details.open = true; details.dispatchEvent(new Event("toggle")); });
    expect(screen.getByRole("button", { name: "Hide how they control it" })).toHaveAttribute("aria-expanded", "true");
    expect(button.querySelector("svg")!.getAttribute("class")).toContain("rotate-180");
  });

  it("every expander in the report is the shared one, with clear names", () => {
    const { container } = render(<ReportView report={OWNER_REPORT} />);
    const all = [...container.querySelectorAll("details")];
    expect(all.length).toBeGreaterThan(0);
    for (const d of all) expect(d).toHaveAttribute("data-expander");
    expect(screen.getByRole("button", { name: "Show about this report and its limits" })).toBeInTheDocument();
    // the red flags use the same look
    const flagButton = screen.getAllByRole("button", { name: /Show details and evidence/ })[0];
    for (const name of EXPANDER_BUTTON.split(" ").filter((c) => c.startsWith("min-h") || c === "border")) {
      expect(flagButton.className.split(" ")).toContain(name);
    }
  });

  it("no other <details> or <summary> is left in the website's code", () => {
    const offenders = files("src").filter((f) => /\.tsx$/.test(f) && !f.endsWith("Expander.tsx"))
      // code only, not comments that mention the element
      .filter((f) => readFileSync(f, "utf8").split("\n").some((line) => !/^\s*(\/\/|\*|\/\*)/.test(line) && /<(details|summary)[\s>]/.test(line)));
    expect(offenders).toEqual([]);
  });

  it("printing still opens every expander, and the buttons themselves are not printed", () => {
    render(<ReportView report={LOW} />);
    const all = [...document.querySelectorAll("details")];
    expect(all.some((d) => !d.open)).toBe(true);
    const restore = expandForPrint();
    expect(all.every((d) => d.open)).toBe(true);
    restore();
    for (const d of all) expect(d.querySelector("summary")!.className).toContain("print:hidden");
  });

  it("long text wraps instead of pushing the page sideways (waitlist, disclaimer, limitations)", () => {
    const { container } = render(<ReportView report={{ ...LOW, limitations: ["x".repeat(400)] }} />);
    for (const selector of ["[data-report-footer]", "[data-waitlist]"]) {
      const el = container.querySelector(selector)!;
      expect(el.className).toContain("[overflow-wrap:anywhere]");
      expect(el.className).toContain("min-w-0");
    }
  });

  it("a stand-alone expander toggles by click", () => {
    render(<Expander label="the list">content</Expander>);
    const summary = screen.getByRole("button", { name: "Show the list" });
    fireEvent.click(summary);
    expect(summary.closest("details")!.open).toBe(true);
  });
});
