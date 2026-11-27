import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Home from "@/app/page";
import { LoadingSteps, STEPS } from "@/components/LoadingSteps";
import { SanctionsPanel } from "@/components/report/SanctionsPanel";
import { TimelineView } from "@/components/report/TimelineView";
import { DEBOUNCE_MS, MIN_CHARS, SearchBox } from "@/components/SearchBox";
import { StatusChip } from "@/components/StatusChip";
import { resetLimiters } from "@/lib/kyb";
import type { Report, SanctionsMatch } from "@/lib/types";

import { LOW } from "./fixtures";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/server", () => ({ connection: async () => undefined }));

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); push.mockReset(); });

const event = (kind: string, description: string, date = "2026-06-01") =>
  ({ date, kind, description, link: "https://find-and-update.company-information.service.gov.uk/company/1/filing-history/T/document" });

describe("timeline", () => {
  it("a vertical list with an icon and a group chip per event, newest first as given", () => {
    const report: Report = { ...LOW, timeline: { months: 24, capped: false, events: [
      event("director_appointed", "Director appointed: SMITH, Jane"), event("owner_added", "Owner added (company): Example Ltd"),
      event("address_changed", "Registered office moved: 1 High Street"), event("name_changed", "Company name changed: previously OLD LTD"),
      event("director_replaced", "Director replaced: OLD, Person left, NEW, Person joined"),
    ] } };
    const { container } = render(<TimelineView report={report} />);
    const items = container.querySelectorAll("ol > li");
    expect(items).toHaveLength(5);
    for (const item of items) expect(item.querySelector("svg")).not.toBeNull();
    expect(items[0]).toHaveTextContent("Officers");
    expect(items[0]).toHaveTextContent("Director appointed: Jane Smith");
    expect(items[1]).toHaveTextContent("Owners");
    expect(items[2]).toHaveTextContent("Registered address");
    expect(items[3]).toHaveTextContent("Company name");
    expect(items[4]).toHaveTextContent("Director replaced: Person Old left, Person New joined");
    expect(within(items[0] as HTMLElement).getByRole("link", { name: /View the filing/ })).toHaveAttribute("target", "_blank");
  });

  it("a friendly empty state explains what was looked for", () => {
    render(<TimelineView report={{ ...LOW, timeline: { months: 24, capped: false, events: [] } }} />);
    expect(screen.getByText("No significant changes in the last 24 months")).toBeInTheDocument();
    expect(screen.getByText(/new or departed directors and owners/)).toBeInTheDocument();
  });
});

const MATCH: SanctionsMatch = { result: "possible", who: "a director", subject_name: "Jane SMITH", list_name: "Jane SMYTHE",
  list_entry_id: "RUS0001", regime: "The Russia (Sanctions) (EU Exit) Regulations 2019", designated_on: "01/03/2022",
  similarity: 91, dob_comparison: "not_available", matched_on: "name" };

describe("sanctions panel", () => {
  const withMatches = (matches: SanctionsMatch[]): Report => ({ ...LOW, sanctions: { ...LOW.sanctions, matches,
    summary: "1 possible match among 14 names checked against the UK Sanctions List published on 2026-11-26; a person must confirm each one." } });

  it("no matches: a calm status with the list date", () => {
    render(<SanctionsPanel report={LOW} names={new Map()} />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("No matches on the UK Sanctions List");
    expect(status).toHaveTextContent("published on 26 Nov 2026");
  });

  it("not checked says so", () => {
    render(<SanctionsPanel report={{ ...LOW, sanctions: { ...LOW.sanctions, checked: false, summary: "Sanctions were not checked." } }} names={new Map()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Sanctions not checked");
  });

  it("a possible match compares our record and the list entry side by side", () => {
    render(<SanctionsPanel report={withMatches([MATCH])} names={new Map([["Jane SMITH", "Jane Smith"]])} />);
    expect(screen.getByRole("status")).toHaveTextContent("A possible match: needs a person to confirm");
    const card = screen.getByText("Our record").closest("li")!;
    expect(card).toHaveTextContent("Possible match: needs a person to confirm");
    expect(within(card).getByText("Our record").parentElement).toHaveTextContent("Jane SmithA director");
    expect(within(card).getByText("UK Sanctions List entry").parentElement).toHaveTextContent("Jane SMYTHEEntry RUS0001 · designated 1 Mar 2022");
    expect(card).toHaveTextContent("Name, 91% similar");
    expect(card).toHaveTextContent("No date of birth to compare");
    expect(card).toHaveTextContent("The Russia (Sanctions) (EU Exit) Regulations 2019");
    expect(card.textContent).not.toMatch(/is sanctioned|fraudulent/i);
  });

  it("a strong match by company number is worded as such", () => {
    render(<SanctionsPanel report={withMatches([{ ...MATCH, result: "match", who: "the company", matched_on: "company_number", dob_comparison: "not_applicable" }])} names={new Map()} />);
    expect(screen.getByText(/^Strong possible match: needs a person to confirm$/)).toBeInTheDocument();
    expect(screen.getByText("The company number is given in the list entry")).toBeInTheDocument();
    expect(screen.getByText("Not applicable: this is a company")).toBeInTheDocument();
  });

  it("links to the official search on GOV.UK", () => {
    render(<SanctionsPanel report={LOW} names={new Map()} />);
    expect(screen.getByRole("link", { name: /Search the UK Sanctions List on GOV.UK/ })).toHaveAttribute(
      "href", "https://search-uk-sanctions-list.service.gov.uk/");
  });
});

describe("status chips", () => {
  it.each([["active", "active"], ["dissolved", "dissolved"], ["liquidation", "liquidation"], [null, "status unknown"]])(
    "%s has an icon and words", (status, text) => {
      const { container } = render(<StatusChip status={status} />);
      expect(container).toHaveTextContent(text);
      expect(container.querySelector("svg")).not.toBeNull();
    });
});

describe("search box with suggestions", () => {
  const suggestions = { results: [
    { company_number: "00445790", name: "TESCO PLC", status: "active", created: "1947-11-27", address: "x" },
    { company_number: "00519500", name: "TESCO STORES LIMITED", status: "active", created: "1953-01-01", address: "y" },
  ] };

  function setup(body: unknown = suggestions, status = 200) {
    vi.useFakeTimers();
    const fetch = vi.fn(async (url: string) => (void url, new Response(JSON.stringify(body), { status })));
    vi.stubGlobal("fetch", fetch);
    render(<SearchBox />);
    return { fetch, box: screen.getByRole("combobox", { name: "Company name or number" }) };
  }

  async function type(box: HTMLElement, value: string, wait = DEBOUNCE_MS) {
    fireEvent.change(box, { target: { value } });
    await act(async () => { await vi.advanceTimersByTimeAsync(wait); });
  }

  it("waits 400 ms after typing stops and needs 3 characters", async () => {
    expect(DEBOUNCE_MS).toBeGreaterThanOrEqual(400);
    expect(MIN_CHARS).toBe(3);
    const { fetch, box } = setup();
    await type(box, "te");
    expect(fetch).not.toHaveBeenCalled();
    await type(box, "tes", DEBOUNCE_MS - 1);
    expect(fetch).not.toHaveBeenCalled();
    await type(box, "tesc", DEBOUNCE_MS - 1);                   // typing again restarts the wait
    expect(fetch).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe("/api/search?q=tesc");
  });

  it("goes through this website's server, never the KYB API directly", async () => {
    const { fetch, box } = setup();
    await type(box, "tesco");
    expect(String(fetch.mock.calls[0][0])).toMatch(/^\/api\/search\?/);
  });

  it("does not suggest for a company number (it goes straight to the report)", async () => {
    const { fetch, box } = setup();
    await type(box, "00445790");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("shows suggestions with status chips, and works with the keyboard", async () => {
    const { box } = setup();
    await type(box, "tesco");
    const list = screen.getByRole("listbox", { name: "Suggested companies" });
    expect(within(list).getAllByRole("option")).toHaveLength(2);
    expect(box).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "ArrowDown" });
    expect(within(list).getAllByRole("option")[1]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/company/00519500");
  });

  it("when the per-visitor limit is reached, it says to use the Search button later", async () => {
    const { box } = setup({ error: { code: "visitor_rate_limited", message: "x" } }, 429);
    await type(box, "tesco");
    expect(screen.getByRole("listbox")).toHaveTextContent("Too many searches for now");
  });

  it("is still a plain form that works without JavaScript", () => {
    setup();
    const form = screen.getByRole("search");
    expect(form).toHaveAttribute("action", "/search");
    expect(within(form).getByRole("button", { name: "Search" })).toHaveAttribute("type", "submit");
  });
});

describe("suggestion route", () => {
  beforeEach(() => { vi.stubEnv("KYB_API_URL", "http://api.test"); vi.stubEnv("KYB_API_KEY", "kyb_test_key"); resetLimiters(); });

  async function call(q: string) {
    const { GET } = await import("@/app/api/search/route");
    const { NextRequest } = await vi.importActual<typeof import("next/server")>("next/server");
    return GET(new NextRequest(`http://localhost/api/search?q=${encodeURIComponent(q)}`));
  }

  it("needs 3 characters", async () => {
    vi.stubGlobal("fetch", vi.fn());
    expect((await call("te")).status).toBe(422);
  });

  it("returns up to 8 results and uses the same per-visitor search limit as the search page", async () => {
    const many = { results: Array.from({ length: 12 }, (_, i) => ({ company_number: String(i).padStart(8, "0"), name: `C${i}`, status: "active", created: null, address: null })) };
    const fetch = vi.fn(async () => new Response(JSON.stringify(many)));
    vi.stubGlobal("fetch", fetch);
    const first = await call("tesco");
    expect((await first.json()).results).toHaveLength(8);
    for (let i = 1; i < 20; i++) await call("tesco");
    const limited = await call("tesco");
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toMatch(/^\d+$/);
    expect(fetch).toHaveBeenCalledTimes(20);
    expect(JSON.stringify(await limited.json())).not.toContain("kyb_test_key");
  });
});

describe("home", () => {
  it("has a hero with search, how it works in 3 steps, the data sources, the examples and the disclaimer", () => {
    render(<Home />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Know who you are dealing with");
    expect(screen.getByRole("combobox", { name: "Company name or number" })).toBeInTheDocument();
    const how = screen.getByRole("heading", { name: "How it works" }).closest("section")!;
    expect(within(how).getAllByRole("listitem")).toHaveLength(3);
    const sources = screen.getByRole("heading", { name: "Where the data comes from" }).closest("section")!;
    expect(sources).toHaveTextContent("Companies House");
    expect(sources).toHaveTextContent("UK Sanctions List");
    expect(sources).toHaveTextContent("It is not legal or compliance advice.");
    for (const n of ["00445790", "SL027245", "16630719"]) {
      expect(screen.getByText(n).closest("a")).toHaveAttribute("href", `/company/${n}`);
    }
  });
});

describe("loading", () => {
  it("shows a skeleton and moves through the steps", () => {
    vi.useFakeTimers();
    const { container } = render(<LoadingSteps />);
    expect(container.querySelectorAll(".animate-pulse").length).toBeGreaterThan(3);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(`${STEPS[0]} (in progress)`);
    act(() => { vi.advanceTimersByTime(1500 * 2); });
    expect(status).toHaveTextContent(`${STEPS[0]} (done)`);
    expect(status).toHaveTextContent(`${STEPS[2]} (in progress)`);
    act(() => { vi.advanceTimersByTime(1500 * 10); });
    expect(status).toHaveTextContent(`${STEPS.at(-1)} (in progress)`);   // never claims to be finished
  });
});
