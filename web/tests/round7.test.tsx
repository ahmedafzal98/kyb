import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Home from "@/app/page";
import { DEBOUNCE_MS, SearchBox } from "@/components/SearchBox";
import { rememberCompany } from "@/lib/recent";

vi.mock("next/navigation", () => ({
  usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/components/LiveStatus", () => ({ HeroPill: () => null, TileListDate: () => null, FooterStatus: () => null, LiveDot: () => null }));

beforeEach(() => localStorage.clear());
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

// Order the website receives from the API, which ranks Companies House's answer (kyb/search.py)
const RANKED = ["T.E.S. LIMITED", "TESAAC PROPERTIES LTD", "TESAAL IMPEX LTD", "TESAA PROPERTIES LTD", "ABERDEEN DRIVING SCHOOL LTD"]
  .map((name, i) => ({ name, company_number: `0000000${i + 1}`, status: "active", created: null, address: null }));

describe("1. recent searches sit below the search", () => {
  it("come after the search form and its “Try:” chips, in the normal flow and outside the form", () => {
    rememberCompany({ name: "TESCO PLC", number: "00445790" });
    const { container } = render(<Home />);
    const form = container.querySelector("[data-hero] form")!;
    const chips = container.querySelector("[data-try]")!;
    const recent = screen.getByRole("region", { name: "Recent searches" });
    expect(form.compareDocumentPosition(chips) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(chips.compareDocumentPosition(recent) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(form.contains(recent)).toBe(false);
    expect(recent.className).not.toMatch(/absolute/);
    expect(within(recent).getByRole("link", { name: /TESCO PLC/ })).toHaveAttribute("href", "/company/00445790");
  });
});

describe("2. the suggestions list is solid and on top", () => {
  it("has a solid background, a border, a shadow and a high z-index; the hero is above later sections", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ results: RANKED }))));
    const { container } = render(<Home />);
    fireEvent.change(screen.getByRole("combobox", { name: "Company name or number" }), { target: { value: "tes" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(DEBOUNCE_MS); });
    const list = screen.getByRole("listbox", { name: "Suggested companies" });
    for (const name of ["bg-white", "border", "shadow-xl", "z-50", "absolute"]) expect(list.className.split(" ")).toContain(name);
    expect(list.className).not.toMatch(/bg-transparent|bg-popover\/|opacity-/);
    // Tall enough for all 8 suggestions (8 rows of 3.5rem plus padding), so no row is cut in half
    expect(list.className.split(" ")).toContain("max-h-[29.5rem]");
    const hero = container.querySelector("[data-hero]")!;
    expect(hero.className.split(" ")).toEqual(expect.arrayContaining(["relative", "z-20"]));
    // the list belongs to the hero, which is a layer above the sections that follow
    expect(hero.contains(list)).toBe(true);
    // and keeps the API's ranked order
    expect(within(list).getAllByRole("option").map((o) => o.querySelector("span span")?.textContent)).toEqual(RANKED.map((r) => r.name));
  });

  it("the same list is used by the search bar on other pages", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ results: RANKED }))));
    render(<SearchBox size="bar" />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "tes" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(DEBOUNCE_MS); });
    expect(screen.getByRole("listbox").className).toContain("bg-white");
  });
});

describe("4. the hero fits the screen", () => {
  it("wraps: the scan card sits beside the search when there is room and below it otherwise, on phones too", () => {
    const { container } = render(<Home />);
    const hero = container.querySelector("[data-hero]")!;
    const row = hero.querySelector("[data-hero-preview]")!.parentElement!;
    expect(row.className.split(" ")).toEqual(expect.arrayContaining(["flex", "flex-wrap"]));
    const [text, preview] = [...row.children];
    expect(text.className).toContain("min-w-0");
    expect(preview).toBe(container.querySelector("[data-hero-preview]"));
    expect(preview.className.split(" ")).toEqual(expect.arrayContaining(["w-full", "min-w-0", "max-w-[440px]"]));
    expect(preview.className).not.toMatch(/\bhidden\b/);
    // The search comes before the card in the page, so a single column puts the card below it
    expect(text.compareDocumentPosition(preview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
