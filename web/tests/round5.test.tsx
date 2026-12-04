import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RecentSearches } from "@/components/RecentSearches";
import { ReportView } from "@/components/ReportView";
import { PurposeQuestion, UsefulQuestion, postFeedback } from "@/components/report/ReportFeedback";
import { cleanFeedback, PURPOSES } from "@/lib/feedback";
import { resetLimiters } from "@/lib/kyb";
import { NO_INDEX, REPORT_DESCRIPTION, reportMetadata } from "@/lib/metadata";
import { clearRecent, MAX_RECENT, readRecent, RECENT_KEY, rememberCompany } from "@/lib/recent";

import { LOW, MEDIUM } from "./fixtures";
import { mockApi } from "./helpers";

vi.mock("next/navigation", () => ({
  usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn() }),
  redirect: (url: string) => { throw new Error(`REDIRECT ${url}`); },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }) }));
vi.mock("next/server", () => ({ connection: async () => undefined }));

beforeEach(() => { localStorage.clear(); resetLimiters(); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const CONTEXT = { companyType: "ltd", riskLevel: "Medium" };
/** The bodies sent, without the two bot-check fields (tested in round10.test.tsx). */
const sentBodies = (calls: { init: RequestInit | undefined }[]) => calls.map((c) => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { website, elapsed_ms, ...rest } = JSON.parse(String(c.init?.body));
  return rest;
});
/** What a person's browser adds: an empty hidden field, and more than two seconds. */
const HUMAN = { website: "", elapsed_ms: 5000 };

// ---------- 1. Why are you checking this company? ----------

describe("why are you checking this company", () => {
  it("offers the five answers, sends one click, then thanks and hides", async () => {
    const calls = mockApi({ status: 201, body: { saved: true } });
    render(<PurposeQuestion {...CONTEXT} />);
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(PURPOSES.map(([, label]) => label));
    expect(buttons.map((b) => b.textContent)).toEqual([
      "New client (accountant or agent)", "Supplier or customer credit",
      "Working with them as a freelancer or agency", "Investment or buying", "Other"]);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Supplier or customer credit" })); });
    expect(screen.getByRole("status")).toHaveTextContent("Thank you");
    expect(screen.queryByText("Why are you checking this company?")).toBeNull();
    expect(calls[0].url).toBe("/api/feedback");
    expect(sentBodies(calls)).toEqual([{ kind: "purpose", answer: "credit", company_type: "ltd", risk_level: "Medium" }]);
  });

  it("a failed send never breaks the page", async () => {
    mockApi(new Error("offline"));
    await expect(postFeedback({ kind: "useful", answer: "yes" })).resolves.toBe(false);
    render(<PurposeQuestion {...CONTEXT} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Other" })); });
    expect(screen.getByRole("status")).toHaveTextContent("Thank you");
  });
});

// ---------- 2. Was this report useful? ----------

describe("was this report useful", () => {
  it("Yes or No is sent at once, then an optional comment of up to 300 characters", async () => {
    const calls = mockApi({ status: 201, body: { saved: true } });
    render(<UsefulQuestion {...CONTEXT} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "No" })); });
    expect(sentBodies(calls)).toEqual([{ kind: "useful", answer: "no", company_type: "ltd", risk_level: "Medium" }]);

    const box = screen.getByRole("textbox", { name: /What was missing or wrong/ });
    expect(box).toHaveAttribute("maxLength", "300");
    expect(box).toHaveAccessibleDescription(/Please don't include personal details/);
    expect(screen.getByRole("button", { name: "Send comment" })).toBeDisabled();

    fireEvent.change(box, { target: { value: "  The owners part was unclear  " } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Send comment" })); });
    expect(sentBodies(calls)[1]).toEqual({ kind: "useful_comment", answer: "no", comment: "The owners part was unclear",
      company_type: "ltd", risk_level: "Medium" });
    expect(screen.getByRole("status")).toHaveTextContent("Thank you for your comment");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("both questions are at the end of the report and are not printed", () => {
    const { container } = render(<ReportView report={MEDIUM} />);
    const feedback = container.querySelector("[data-feedback]")!;
    expect(feedback.className).toContain("print:hidden");
    expect(within(feedback as HTMLElement).getByText("Why are you checking this company?")).toBeInTheDocument();
    expect(within(feedback as HTMLElement).getByText("Was this report useful?")).toBeInTheDocument();
  });
});

describe("feedback on this website's server", () => {
  beforeEach(() => { vi.stubEnv("KYB_API_URL", "http://api.test"); vi.stubEnv("KYB_API_KEY", "kyb_test_key"); });

  async function post(body: unknown) {
    const { POST } = await import("@/app/api/feedback/route");
    return POST(new Request("http://localhost/api/feedback", { method: "POST", body: JSON.stringify(body) }));
  }

  it("sends only the allowed fields on, with the API key", async () => {
    const calls = mockApi({ status: 201, body: { saved: true } });
    const response = await post({ kind: "purpose", answer: "investment", company_type: "ltd", risk_level: "High",
      company_number: "00445790", name: "Jane Smith", ip: "1.2.3.4", ...HUMAN });
    expect(response.status).toBe(201);
    expect(calls[0].url).toBe("http://api.test/v1/feedback");
    expect(calls[0].init?.method).toBe("POST");
    expect((calls[0].init?.headers as Record<string, string>)["X-API-Key"]).toBe("kyb_test_key");
    expect(sentBodies(calls)).toEqual([{ kind: "purpose", answer: "investment", company_type: "ltd", risk_level: "High" }]);
  });

  it.each([
    [{ kind: "purpose", answer: "yes" }], [{ kind: "useful", answer: "maybe" }],
    [{ kind: "useful", answer: "yes", comment: "only with useful_comment" }],
    [{ kind: "useful_comment", answer: "yes", comment: "x".repeat(301) }], ["not json"], [null],
  ])("refuses %j without calling the API", async (body) => {
    const calls = mockApi({ status: 201, body: {} });
    expect((await post(body)).status).toBe(422);
    expect(calls).toHaveLength(0);
  });

  it("has a per-visitor limit of its own", async () => {
    vi.stubEnv("KYB_WEB_FEEDBACK_PER_MINUTE", "2");
    resetLimiters();
    mockApi({ status: 201, body: { saved: true } });
    expect((await post({ kind: "useful", answer: "yes", ...HUMAN })).status).toBe(201);
    expect((await post({ kind: "useful", answer: "yes", ...HUMAN })).status).toBe(201);
    const limited = await post({ kind: "useful", answer: "yes", ...HUMAN });
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBeTruthy();
  });

  it("drops an unknown company type or risk level instead of sending it", () => {
    expect(cleanFeedback({ kind: "useful", answer: "yes", company_type: "Ltd <b>", risk_level: "Severe" }))
      .toEqual({ kind: "useful", answer: "yes", company_type: null, risk_level: null });
  });
});

// ---------- 3. PDF ----------

describe("download PDF and the print layout", () => {
  it("the button says Print / Save as PDF and gives the Save as PDF hint", () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    render(<ReportView report={MEDIUM} />);
    const button = screen.getByRole("button", { name: "Print / Save as PDF" });
    expect(button).toHaveAccessibleDescription(/Choose “Save as PDF”/);
    expect(screen.getByText(/Choose “Save as PDF” when the print window opens/)).toBeInTheDocument();
    fireEvent.click(button);
    expect(print).toHaveBeenCalled();
  });

  it("prints the company name, number and report date on top, and the disclaimer at the end", () => {
    const { container } = render(<ReportView report={MEDIUM} />);
    const heading = container.querySelector("[data-print-heading]")!;
    expect(heading.className).toContain("print:block");
    expect(heading).toHaveTextContent(`Company number ${MEDIUM.company.company_number}`);
    expect(heading).toHaveTextContent("Checked on 27 Nov 2026, 10:00 GMT");
    expect(heading).toHaveTextContent("Sanctions list dated 26 Nov 2026");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(MEDIUM.company.company_name);
    const text = container.textContent ?? "";
    const disclaimer = container.querySelector("footer p")!;
    expect(text.indexOf(disclaimer.textContent!)).toBeGreaterThan(text.indexOf("Was this report useful?"));
  });

  it("no buttons or forms are printed: actions, feedback and the search bar are hidden", () => {
    const { container } = render(<ReportView report={MEDIUM} />);
    expect(screen.getByRole("button", { name: "Print / Save as PDF" }).closest(".print\\:hidden")).not.toBeNull();
    for (const el of container.querySelectorAll("form, textarea, input")) expect(el.closest(".print\\:hidden")).not.toBeNull();
    const bar = readFileSync("src/components/AppBar.tsx", "utf8");
    expect(bar).toMatch(/sm:max-w-xl print:hidden/);
  });
});

// ---------- 4. Recent searches ----------

describe("recent searches", () => {
  const company = (i: number) => ({ name: `COMPANY ${i} LTD`, number: String(i).padStart(8, "0") });

  it("keeps the last five, newest first, without duplicates, name and number only", () => {
    for (let i = 1; i <= 7; i++) rememberCompany(company(i));
    rememberCompany(company(5));
    expect(readRecent().map((c) => c.number)).toEqual(["00000005", "00000007", "00000006", "00000004", "00000003"]);
    expect(readRecent()).toHaveLength(MAX_RECENT);
    expect(Object.keys(JSON.parse(localStorage.getItem(RECENT_KEY)!)[0])).toEqual(["name", "number"]);
  });

  it("opening a report remembers the company", () => {
    render(<ReportView report={LOW} />);
    expect(readRecent()).toEqual([{ name: "TESCO PLC", number: "00445790" }]);
  });

  it("shows under the home search box with a Clear button", () => {
    rememberCompany(company(1));
    rememberCompany(company(2));
    render(<RecentSearches />);
    const list = screen.getByRole("region", { name: "Recent searches" });
    expect(within(list).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/company/00000002", "/company/00000001"]);
    act(() => { fireEvent.click(screen.getByRole("button", { name: "Clear recent searches" })); });
    expect(screen.queryByRole("region", { name: "Recent searches" })).toBeNull();
    expect(localStorage.getItem(RECENT_KEY)).toBeNull();
  });

  it("is on the home page, right after the search box", () => {
    expect(readFileSync("src/app/page.tsx", "utf8")).toMatch(/<SearchBox size="hero"[^\n]*\n\s*<RecentSearches \/>/);
  });

  it("ignores broken data and never throws when storage fails", () => {
    localStorage.setItem(RECENT_KEY, "{not json");
    expect(readRecent()).toEqual([]);
    localStorage.setItem(RECENT_KEY, JSON.stringify([{ name: "X", number: "<script>" }, { name: 1 }]));
    expect(readRecent()).toEqual([]);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
    expect(() => rememberCompany(company(1))).not.toThrow();
    expect(() => clearRecent()).not.toThrow();
    expect(readRecent()).toEqual([]);
    expect(() => render(<RecentSearches />)).not.toThrow();
    expect(() => render(<ReportView report={LOW} />)).not.toThrow();
  });
});

// ---------- 5. Link previews and indexing ----------

describe("link previews and indexing", () => {
  it("a report preview names the company and number, never the risk level", () => {
    const meta = reportMetadata(MEDIUM.company, MEDIUM.company.company_number);
    const title = `${MEDIUM.company.company_name} (${MEDIUM.company.company_number})`;
    expect(meta.title).toBe(title);
    expect(meta.description).toBe("KYB check from Companies House data");
    expect(meta.openGraph).toMatchObject({ title, description: REPORT_DESCRIPTION });
    expect(meta.robots).toEqual({ index: false, follow: false });
    expect(JSON.stringify(meta)).not.toMatch(/\b(low|medium|high)\b|risk|score/i);
  });

  it("generateMetadata reads the report and falls back without one", async () => {
    vi.stubEnv("KYB_API_URL", "http://api.test");
    vi.stubEnv("KYB_API_KEY", "kyb_test_key");
    const { generateMetadata } = await import("@/app/company/[number]/page");
    mockApi({ body: MEDIUM });
    const props = (number: string) => ({ params: Promise.resolve({ number }), searchParams: Promise.resolve({}) }) as never;
    const meta = await generateMetadata(props(MEDIUM.company.company_number));
    expect(meta.title).toBe(`${MEDIUM.company.company_name} (${MEDIUM.company.company_number})`);
    expect(JSON.stringify(meta)).not.toContain(MEDIUM.risk.level);

    mockApi({ status: 404, body: { error: { code: "company_not_found", message: "x" } } });
    expect((await generateMetadata(props("12345678"))).title).toBe("Company 12345678");
    expect((await generateMetadata(props("!!"))).title).toBe("Company check");
  });

  it("report and search pages are noindex; the home page stays indexable", async () => {
    const search = await import("@/app/search/page");
    expect(search.metadata.robots).toEqual(NO_INDEX);
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    const home = readFileSync("src/app/page.tsx", "utf8");
    expect(layout).not.toMatch(/robots/);
    expect(home).not.toMatch(/robots|noindex/);
  });
});
