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

beforeEach(() => localStorage.clear());
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

// Order the website receives from the API, which ranks Companies House's answer (kyb/search.py)
const RANKED = ["T.E.S. LIMITED", "TESAAC PROPERTIES LTD", "TESAAL IMPEX LTD", "TESAA PROPERTIES LTD", "ABERDEEN DRIVING SCHOOL LTD"]
  .map((name, i) => ({ name, company_number: `0000000${i + 1}`, status: "active", created: null, address: null }));

describe("1. recent searches sit below the hint", () => {
  it("the hint is in the normal flow on its own line, and recent searches come after it", () => {
    rememberCompany({ name: "TESCO PLC", number: "00445790" });
    const { container } = render(<Home />);
    const hint = container.querySelector("[data-search-hint]")!;
    expect(hint).toHaveTextContent("Try a name like “Tesco” or a number like 00445790.");
    // Not taken out of the flow (it used to be absolute at sm and wider, so the next block overlapped it)
    expect(hint.className).not.toMatch(/absolute/);
    expect(hint.className).toContain("basis-full");
    expect(hint.closest("form")!.className).toContain("sm:flex-wrap");
    const recent = screen.getByRole("region", { name: "Recent searches" });
    expect(hint.compareDocumentPosition(recent) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(recent.className).toContain("mt-4");
    expect(hint.closest("form")!.contains(recent)).toBe(false);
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
  it("is side by side only from 1280px, with columns that can shrink; the card is below the search before that and hidden on phones", () => {
    const { container } = render(<Home />);
    const hero = container.querySelector("[data-hero]")!;
    const grid = hero.firstElementChild!;
    expect(grid.className).toContain("xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]");
    expect(grid.className).not.toMatch(/\blg:grid-cols/);
    const [text, preview] = [...grid.children];
    expect(text.className).toContain("min-w-0");
    expect(preview).toBe(container.querySelector("[data-hero-preview]"));
    expect(preview.className.split(" ")).toEqual(expect.arrayContaining(["hidden", "sm:block", "min-w-0", "max-w-md", "xl:max-w-none"]));
    expect(within(preview as HTMLElement).getByRole("figure", { name: "Example of a report" })).toBeInTheDocument();
    // The search comes before the card in the page, so a single column puts the card below it
    expect(text.compareDocumentPosition(preview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
