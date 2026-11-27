import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Home from "@/app/page";
import { CompanyReport } from "@/components/CompanyReport";
import { LoadingSteps, STEPS } from "@/components/LoadingSteps";
import { DISCLAIMER } from "@/components/ReportView";
import { SearchResults } from "@/components/SearchResults";
import { resetLimiters } from "@/lib/kyb";

import { HIGH_HARD_STOP, LOW, MEDIUM } from "./fixtures";
import { apiError, mockApi } from "./helpers";

const redirect = vi.fn((url: string) => {
  throw new Error(`REDIRECT ${url}`);
});
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url), useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }) }));

beforeEach(() => {
  vi.stubEnv("KYB_API_URL", "http://api.test");
  vi.stubEnv("KYB_API_KEY", "kyb_test_key");
  resetLimiters();
  redirect.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function openDetails(card: HTMLElement) {
  fireEvent.click(within(card).getByRole("button", { name: /details and evidence/ }));
}

async function renderReport(number = "00445790", refresh?: string) {
  const ui = await CompanyReport({
    params: Promise.resolve({ number }),
    searchParams: Promise.resolve(refresh ? { refresh } : {}),
  });
  return render(ui);
}

async function renderSearch(q: string) {
  return render(await SearchResults({ searchParams: Promise.resolve({ q }) }));
}

describe("home", () => {
  it("has a labelled search box and the three examples", () => {
    render(<Home />);
    const box = screen.getByLabelText("Company name or number");
    expect(box).toHaveAttribute("name", "q");
    expect(box.closest("form")).toHaveAttribute("action", "/search");
    for (const number of ["00445790", "SL027245", "16630719"]) {
      expect(screen.getByText(number).closest("a")).toHaveAttribute("href", `/company/${number}`);
    }
  });
});

describe("search", () => {
  it("shows results with number, name, status, created date and address", async () => {
    const calls = mockApi({ body: { results: [{ company_number: "00445790", name: "TESCO PLC", status: "active",
      created: "1947-11-27", address: "Tesco House, Welwyn Garden City" }] } });
    await renderSearch("tesco");
    expect(calls[0].url).toBe("http://api.test/v1/search?q=tesco&limit=20");
    const link = screen.getByRole("link", { name: /TESCO PLC/ });
    expect(link).toHaveAttribute("href", "/company/00445790");
    expect(link).toHaveTextContent("00445790Created 27 Nov 1947");
    expect(link).toHaveTextContent("Tesco House, Welwyn Garden City");
    expect(link).toHaveTextContent("active");
  });

  it.each([["00445790", "/company/00445790"], ["445790", "/company/00445790"], ["sc123456", "/company/SC123456"]])(
    "a company number (%s) goes straight to the report", async (q, target) => {
      const calls = mockApi({ body: { results: [] } });
      await expect(renderSearch(q)).rejects.toThrow(`REDIRECT ${target}`);
      expect(calls).toHaveLength(0);
    });

  it("a name with digits is searched, not treated as a number", async () => {
    mockApi({ body: { results: [] } });
    await renderSearch("tesco 2");
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByRole("heading")).toHaveTextContent("No companies found");
  });

  it("shows an error when search fails", async () => {
    mockApi(apiError(502, "companies_house_error", "x"));
    await renderSearch("tesco");
    expect(screen.getByRole("alert")).toHaveTextContent("Companies House is not responding");
  });
});

describe("report", () => {
  it("sends the API key from the server and asks for fresh data on refresh", async () => {
    const calls = mockApi({ body: LOW });
    await renderReport("00445790", "1");
    expect(calls[0].url).toBe("http://api.test/v1/companies/00445790/report?refresh=true");
    expect((calls[0].init?.headers as Record<string, string>)["X-API-Key"]).toBe("kyb_test_key");
  });

  it("renders every section for a Low report", async () => {
    mockApi({ body: LOW });
    await renderReport();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("TESCO PLC");
    expect(screen.getByText("Low risk")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /^Score 0 of 100/ })).toBeInTheDocument();
    expect(screen.getByText(LOW.risk.explanation)).toBeInTheDocument();
    for (const title of ["Red flags (0)", "Company summary", "Ownership", "People", "Changes in the last 24 months", "Sanctions"]) {
      expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    }
    expect(screen.getByText(/^No red flags. We checked/)).toHaveTextContent("14 names against the UK Sanctions List");
    expect(screen.getByText("47110 Retail sale in non-specialised stores")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: /^Ownership chain/ })).getByText("Listed company")).toBeInTheDocument();
    expect(screen.getByText("2 other companies: 2 in the same group (Tesco)")).toBeInTheDocument();
    expect(screen.getByText(/Director appointed: Example Person/)).toBeInTheDocument();
    expect(screen.getByText("No matches among 14 names checked against the UK Sanctions List published on 26 Nov 2026.")).toBeInTheDocument();
    expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Refresh with the latest data" })).toHaveAttribute("href", "/company/00445790?refresh=1");
    expect(screen.getByText(/some from our 24-hour cache/)).toBeInTheDocument();
  });

  it("renders a Medium report with its flag, evidence and the ownership branch", async () => {
    mockApi({ body: MEDIUM });
    await renderReport("06898471");
    expect(screen.getByText("Medium risk")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Red flags (1)" })).toBeInTheDocument();   // the note is not counted
    const flags = screen.getAllByRole("listitem").filter((li) => li.textContent?.includes("points"));
    expect(flags[0]).toHaveTextContent("High30 points");                                // highest first
    expect(flags.at(-1)).toHaveTextContent("Note");                                      // notes last
    expect(within(flags[0]).getByRole("button", { name: /details and evidence/ })).toBeInTheDocument();
    await openDetails(flags[0]);
    expect(within(flags[0]).getByRole("link", { name: /Companies House/ })).toHaveAttribute(
      "href", "https://find-and-update.company-information.service.gov.uk/company/06898471");
    expect(within(screen.getByRole("list", { name: /^Ownership chain/ })).getByText("Secrecy or high-risk jurisdiction")).toBeInTheDocument();
  });

  it("renders a High hard stop with its reason instead of the score", async () => {
    mockApi({ body: HIGH_HARD_STOP });
    await renderReport("16630719");
    expect(screen.getByText("High risk")).toBeInTheDocument();
    expect(screen.getByText("Hard stop: the company is dissolved")).toBeInTheDocument();
    // the gauge still shows the score, labelled as a hard stop
    expect(screen.getByRole("img", { name: /^Score 15 of 100.*Hard stop: always High/ })).toBeInTheDocument();
    const flags = screen.getAllByRole("listitem").filter((li) => li.textContent?.includes("points"));
    expect(flags[0]).toHaveTextContent("Hard stop");
    expect(screen.getByText(/^Possible match: needs a person to confirm$/)).toBeInTheDocument();
  });

  it.each([LOW, MEDIUM, HIGH_HARD_STOP])("never says sanctioned or fraudulent", async (report) => {
    mockApi({ body: report });
    const { container } = await renderReport(report.company.company_number);
    expect(container.textContent).not.toMatch(/is sanctioned|fraudulent/i);
  });
});

describe("error states", () => {
  it.each([
    [apiError(404, "company_not_found", "No company"), "Company not found", "There is no company with number 00000404"],
    [apiError(429, "rate_limited", "x", 30), "We are busy", "try again in 30 seconds"],
    [apiError(503, "companies_house_rate_limited", "x", 42), "We are busy", "try again in 42 seconds"],
    [apiError(502, "companies_house_error", "x"), "Companies House is not responding", "try again shortly"],
    [apiError(503, "not_configured", "x"), "Service unavailable", ""],
    [new TypeError("fetch failed"), "Service unavailable", ""],
  ])("shows a clear message", async (answer, title, text) => {
    mockApi(answer);
    await renderReport("00000404");
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(title);
    expect(alert).toHaveTextContent(new RegExp(text, "i"));
    expect(alert).not.toHaveTextContent(/kyb_test_key|Traceback/);
  });

  it("an invalid number is rejected without calling the API", async () => {
    const calls = mockApi({ body: LOW });
    await renderReport("NOT-A-NUMBER");
    expect(screen.getByRole("alert")).toHaveTextContent("That is not a company number");
    expect(calls).toHaveLength(0);
  });

  it("a visitor is limited to 10 reports a minute", async () => {
    const calls = mockApi({ body: LOW });
    for (let i = 0; i < 10; i++) await renderReport();
    await renderReport();
    expect(calls).toHaveLength(10);
    // the wait counts down while the test runs, so allow a few seconds
    expect(screen.getByRole("alert")).toHaveTextContent(/Too many requests.*try again in (5\d|60) seconds/);
  });

  it("without a configured key the API is not called", async () => {
    vi.stubEnv("KYB_API_KEY", "");
    const calls = mockApi({ body: LOW });
    await renderReport();
    expect(calls).toHaveLength(0);
    expect(screen.getByRole("alert")).toHaveTextContent("Service unavailable");
  });
});

describe("loading", () => {
  it("lists the steps of building a report", () => {
    render(<LoadingSteps />);
    expect(screen.getByRole("status")).toHaveTextContent("Building the report");
    for (const step of STEPS) expect(screen.getByText(step)).toBeInTheDocument();
  });
});
