import { fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Home from "@/app/page";
import { BETA_TITLE } from "@/components/BetaNotice";
import { CompanyReport } from "@/components/CompanyReport";
import { errorText } from "@/components/ErrorPanel";
import { DISCLAIMER, ReportView } from "@/components/ReportView";
import { BETA_KEY, resetBetaForTests } from "@/lib/beta";
import { checkedLine, formatUkDateTime } from "@/lib/format";
import { resetLimiters } from "@/lib/kyb";
import { NOT_COVERED } from "@/lib/priorities";
import { summaryText } from "@/lib/summary";

import { HIGH_HARD_STOP, LOW, MEDIUM } from "./fixtures";
import { apiError, mockApi } from "./helpers";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ push: vi.fn() }),
  redirect: (url: string) => { throw new Error(`REDIRECT ${url}`); },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }) }));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/components/LiveStatus", () => ({
  HeroPill: () => <p>Live status</p>, TileListDate: () => null, FooterStatus: () => null, LiveDot: () => null,
}));

beforeEach(() => {
  window.localStorage.clear();
  resetBetaForTests();
  vi.stubEnv("KYB_API_URL", "http://api.test");
  vi.stubEnv("KYB_API_KEY", "kyb_test_key");
  resetLimiters();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const SUMMER = { ...LOW, generated_at: "2026-07-15T12:30:00+00:00" };

describe("1. checked on, in UK time, with the sanctions list date", () => {
  it("writes the time as UK clock time: GMT in winter, BST in summer", () => {
    expect(formatUkDateTime("2026-11-27T10:00:00+00:00")).toBe("27 Nov 2026, 10:00 GMT");
    expect(formatUkDateTime("2026-07-15T12:30:00+00:00")).toBe("15 Jul 2026, 13:30 BST");
    expect(formatUkDateTime(null)).toBe("not available");
  });

  it("says when the report was made and how old the sanctions list is", () => {
    expect(checkedLine(LOW)).toBe("Checked on 27 Nov 2026, 10:00 GMT · Sanctions list dated 26 Nov 2026");
    expect(checkedLine(SUMMER)).toBe("Checked on 15 Jul 2026, 13:30 BST · Sanctions list dated 26 Nov 2026");
  });

  it("does not claim a list date when the sanctions list was not checked", () => {
    const unchecked = { ...LOW, sanctions: { ...LOW.sanctions, checked: false, list_published_on: null } };
    expect(checkedLine(unchecked)).toBe("Checked on 27 Nov 2026, 10:00 GMT · Sanctions list not checked");
  });

  it("is on the report, in the verdict card at the top", () => {
    const { container } = render(<ReportView report={LOW} />);
    const line = container.querySelector("[data-checked-on]")!;
    expect(line).toHaveTextContent(checkedLine(LOW));
    expect(line.closest("#verdict")).not.toBeNull();
  });

  it("is printed at the top of page one, under the company name, with the number", () => {
    const { container } = render(<ReportView report={MEDIUM} />);
    const heading = container.querySelector("[data-print-heading]")!;
    expect(heading.className).toContain("print:block");
    expect(heading).toHaveTextContent(`Company number ${MEDIUM.company.company_number} · ${checkedLine(MEDIUM)}`);
    // the screen line is not printed a second time
    expect(container.querySelector("[data-checked-on]")!.className).toContain("print:hidden");
  });
});

describe("2. Print / Save as PDF", () => {
  it("has one button, called Print / Save as PDF, that opens the browser's print window", () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    render(<ReportView report={LOW} />);
    expect(screen.queryByRole("button", { name: /Download/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Print / Save as PDF" }));
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("prints the name, number, check date, sanctions list date, findings, the Not covered note and the disclaimer", () => {
    const { container } = render(<ReportView report={HIGH_HARD_STOP} />);
    const printed = (el: Element | null) => {
      expect(el).not.toBeNull();
      for (let node = el; node && node !== container; node = node.parentElement) {
        // never print:hidden, and never "hidden" on screen without being shown again in print
        const classes = node.className.split(/\s+/);
        expect(classes).not.toContain("print:hidden");
        if (classes.includes("hidden")) expect(classes.some((c) => c.startsWith("print:") && c !== "print:hidden")).toBe(true);
      }
    };
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(HIGH_HARD_STOP.company.company_name);
    expect(container.querySelector("[data-print-heading]")).toHaveTextContent(HIGH_HARD_STOP.company.company_number);
    expect(container.querySelector("[data-print-heading]")).toHaveTextContent("Sanctions list dated 26 Nov 2026");
    printed(container.querySelector("[data-print-heading]"));
    printed(container.querySelector("[data-not-covered]"));
    expect(container.querySelector("[data-not-covered]")).toHaveTextContent(NOT_COVERED);
    expect(NOT_COVERED).toBe("Not covered: PEP and adverse media. Check these separately.");
    printed(container.querySelector("[data-disclaimer]"));
    // every finding is printed: the list shown only in print, one line per red flag
    const findings = container.querySelector("[data-print-findings]")!;
    expect(findings.className).toContain("print:block");
    expect(container.querySelector("#flags")).not.toBeNull();
  });

  it("hides the navigation, the header buttons and the beta notice when printing", () => {
    const { container } = render(<ReportView report={LOW} />);
    expect(screen.getByRole("button", { name: "Print / Save as PDF" }).closest(".print\\:hidden")).not.toBeNull();
    expect(container.querySelector("[data-beta-notice]")!.className).toContain("print:hidden");
    expect(container.querySelector("[data-compact-bar]")!.className).toContain("print:hidden");
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toMatch(/\[data-compact-bar\], \[data-beta-notice\], \[data-feedback\] \{ display: none !important; \}/);
    expect(css).toMatch(/body > header nav, a\[href="#main"\] \{ display: none !important; \}/);
  });
});

describe("3. Beta: test version notice", () => {
  it("shows on the home page and on the report", () => {
    const home = render(<Home />);
    expect(home.container.querySelector("[data-beta-notice]")).toHaveTextContent(BETA_TITLE);
    home.unmount();
    const report = render(<ReportView report={LOW} />);
    expect(report.container.querySelector("[data-beta-notice]")).toHaveTextContent(BETA_TITLE);
  });

  it("is small: one line, and a note rather than an alert", () => {
    const { container } = render(<ReportView report={LOW} />);
    const notice = container.querySelector("[data-beta-notice]")!;
    expect(notice).toHaveAttribute("role", "note");
    expect(notice.className).toContain("w-fit");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("can be dismissed, and stays dismissed on the next page and the next visit", () => {
    const first = render(<ReportView report={LOW} />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss the beta notice" }));
    expect(first.container.querySelector("[data-beta-notice]")).toBeNull();
    expect(window.localStorage.getItem(BETA_KEY)).toBe("1");
    first.unmount();
    // a new page in the same browser: still gone, on the report and on the home page
    expect(render(<ReportView report={MEDIUM} />).container.querySelector("[data-beta-notice]")).toBeNull();
    expect(render(<Home />).container.querySelector("[data-beta-notice]")).toBeNull();
  });

  it("still closes when the browser blocks storage", () => {
    const blocked = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    const { container } = render(<ReportView report={LOW} />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss the beta notice" }));
    expect(container.querySelector("[data-beta-notice]")).toBeNull();
    blocked.mockRestore();
  });

  it("is described on the privacy page, which keeps its own date", () => {
    const privacy = readFileSync("src/app/privacy/page.tsx", "utf8");
    expect(privacy).toMatch(/Beta: test version/);
    expect(privacy).toMatch(/src\/lib\/beta\.ts/);
  });
});

describe("4. Companies House failures", () => {
  async function renderReport(number = "00445790") {
    const ui = await CompanyReport({ params: Promise.resolve({ number }), searchParams: Promise.resolve({}) });
    return render(ui);
  }

  it.each([
    [apiError(429, "rate_limited", "raw: too many", 30), "We are busy", "try again in 30 seconds"],
    [apiError(503, "companies_house_rate_limited", "raw: limit", 42), "We are busy", "try again in 42 seconds"],
    [apiError(502, "companies_house_error", "raw: boom"), "Companies House is not responding", "try again shortly"],
  ])("says what happened in plain English (%#)", async (answer, title, hint) => {
    mockApi(answer);
    await renderReport();
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(title);
    expect(alert).toHaveTextContent("Companies House");
    expect(alert).toHaveTextContent(hint);
    expect(alert).not.toHaveTextContent(/raw:|rate_limited|companies_house_error|\b50\d\b|\b429\b/);
    expect(alert).not.toHaveTextContent("Service unavailable");
    expect(screen.getByRole("link", { name: "Search for another company" })).toHaveAttribute("href", "/");
  });

  it("a Companies House failure never reads like the generic message", () => {
    for (const code of ["rate_limited", "companies_house_rate_limited", "companies_house_error"]) {
      const text = errorText({ ok: false, status: 502, code, message: "x", retryAfter: null });
      expect(text.title).not.toBe(errorText({ ok: false, status: 500, code: "other", message: "x", retryAfter: null }).title);
    }
  });

  it("does not keep the failure: the next visit asks again and gets the report", async () => {
    const calls = mockApi(apiError(502, "companies_house_error", "x"), { body: LOW });
    const failed = await renderReport();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    failed.unmount();
    const worked = await renderReport();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(worked.container.querySelector("#verdict")).not.toBeNull();
    // two real requests, and neither may be answered from a cache
    expect(calls).toHaveLength(2);
    for (const call of calls) expect(call.init?.cache).toBe("no-store");
  });

  it("shows no error page and no half report when the service cannot be reached", async () => {
    mockApi(new Error("connect ECONNREFUSED"));
    await renderReport();
    expect(screen.getByRole("alert")).toHaveTextContent("Service unavailable");
    expect(screen.queryByRole("article")).toBeNull();
  });
});

describe("5. The disclaimer", () => {
  it("says public-data screening, not legal advice and not a full AML check", () => {
    expect(DISCLAIMER).toMatch(/public-data screening/);
    expect(DISCLAIMER).toMatch(/not legal advice/);
    expect(DISCLAIMER).toMatch(/not legal advice or a full AML check/);
    expect(DISCLAIMER).toMatch(/Companies House/);
    expect(DISCLAIMER).toMatch(/UK Sanctions List/);
  });

  it("is on every report and in the copied summary", () => {
    const { container } = render(<ReportView report={MEDIUM} />);
    expect(container.querySelector("[data-disclaimer]")).toHaveTextContent(DISCLAIMER);
    expect(summaryText(MEDIUM)).toContain(DISCLAIMER);
  });
});
