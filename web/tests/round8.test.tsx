import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DEBOUNCE_MS, MIN_CHARS, SEE_ALL_BELOW, SearchBox } from "@/components/SearchBox";
import { resetLimiters, searchCompanies } from "@/lib/kyb";

import { mockApi } from "./helpers";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/server", async () => ({ ...(await vi.importActual<typeof import("next/server")>("next/server")), connection: async () => undefined }));

beforeEach(() => { push.mockClear(); resetLimiters(); vi.stubEnv("KYB_API_URL", "http://api.test"); vi.stubEnv("KYB_API_KEY", "kyb_test_key"); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const result = (name: string, i: number) => ({ name, company_number: `0000000${i}`, status: "active", created: null, address: null });

describe("which search each part uses", () => {
  it("the dropdown asks the API for suggestions (alphabetical, matching names only)", async () => {
    const calls = mockApi({ body: { results: [result("MELLI BANK PLC", 1)] } });
    const { GET } = await import("@/app/api/search/route");
    const response = await GET(new NextRequest("http://localhost/api/search?q=melli"));
    expect(calls[0].url).toBe("http://api.test/v1/search?q=melli&limit=8&suggest=true");
    expect((await response.json()).results.map((r: { name: string }) => r.name)).toEqual(["MELLI BANK PLC"]);
  });

  it("the full search page keeps the normal search", async () => {
    const calls = mockApi({ body: { results: [] } });
    await searchCompanies("melli");
    expect(calls[0].url).toBe("http://api.test/v1/search?q=melli&limit=20");
  });
});

describe("the dropdown", () => {
  async function typeInto(value: string, results: unknown[]) {
    vi.useFakeTimers();
    const fetch = vi.fn(async () => new Response(JSON.stringify({ results })));
    vi.stubGlobal("fetch", fetch);
    render(<SearchBox />);
    const box = screen.getByRole("combobox", { name: "Company name or number" });
    fireEvent.change(box, { target: { value } });
    await act(async () => { await vi.advanceTimersByTimeAsync(DEBOUNCE_MS); });
    return { box, fetch };
  }

  it("keeps the 400 ms wait and the 3-character minimum", () => {
    expect(DEBOUNCE_MS).toBe(400);
    expect(MIN_CHARS).toBe(3);
    expect(SEE_ALL_BELOW).toBe(3);
  });

  it("with 3 or more matching names there is no 'See all results' line", async () => {
    await typeInto("tes", [result("T.E.S. LIMITED", 1), result("TESAAC PROPERTIES LTD", 2), result("TESAAL IMPEX LTD", 3)]);
    const list = screen.getByRole("listbox", { name: "Suggested companies" });
    expect(within(list).getAllByRole("option")).toHaveLength(3);
    expect(within(list).queryByText(/See all results/)).toBeNull();
  });

  it("with fewer than 3, the last line opens the full search page (mouse)", async () => {
    await typeInto("melli bank", [result("MELLI BANK PLC", 1)]);
    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual([expect.stringContaining("MELLI BANK PLC"), "See all results for ‘melli bank’"]);
    fireEvent.mouseDown(options[1]);
    expect(push).toHaveBeenCalledWith("/search?q=melli%20bank");
  });

  it("the 'See all results' line works with the keyboard", async () => {
    const { box } = await typeInto("melli bank", [result("MELLI BANK PLC", 1), result("MELLI BANK HOLDINGS", 2)]);
    fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "ArrowDown" });
    expect(within(screen.getByRole("listbox")).getAllByRole("option")[2]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/search?q=melli%20bank");
  });

  it("with no matching names it says so and still offers the full search", async () => {
    await typeInto("zzqx", []);
    const list = screen.getByRole("listbox");
    expect(list).toHaveTextContent("No company names match “zzqx”");
    expect(within(list).getByText("See all results for ‘zzqx’")).toBeInTheDocument();
  });
});
