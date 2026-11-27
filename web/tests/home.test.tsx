import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Home, { HOME_DISCLAIMER } from "@/app/page";
import { AppBar, HOME_LINKS } from "@/components/AppBar";
import { EXAMPLES } from "@/components/examples";
import { PREVIEW_CHECKS } from "@/components/home/ReportPreview";
import { SearchResults } from "@/components/SearchResults";
import { resetLimiters } from "@/lib/kyb";

let pathname = "/";
const linkProps: Record<string, unknown>[] = [];
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(pathname === "/search" ? "q=tesco" : ""),
  useRouter: () => ({ push: vi.fn() }),
  redirect: (url: string) => { throw new Error(`REDIRECT ${url}`); },
}));
vi.mock("next/link", async () => {
  const React = await import("react");
  return {
    default: ({ href, prefetch, children, ...rest }: { href: string; prefetch?: boolean; children: React.ReactNode }) => {
      linkProps.push({ href, prefetch });
      return React.createElement("a", { href, ...rest }, children);
    },
  };
});
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/server", () => ({ connection: async () => undefined }));

beforeEach(() => { pathname = "/"; linkProps.length = 0; });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function renderHome() {
  return render(<><AppBar /><main><Home /></main></>);
}

describe("home page", () => {
  it("has the hero: pill, heading, sub-line, search with a hint", () => {
    renderHome();
    expect(screen.getByText("Free · Companies House + UK Sanctions List")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Check any UK company in seconds");
    expect(screen.getByText(/Who runs it, who owns it, what changed recently/)).toBeInTheDocument();
    const box = screen.getByRole("combobox", { name: "Company name or number" });
    expect(box).toHaveAccessibleDescription("Try a name like “Tesco” or a number like 00445790.");
    expect(screen.getByRole("button", { name: "Check company" })).toHaveAttribute("type", "submit");
  });

  it("every app bar link scrolls to a section that exists", () => {
    const { container } = renderHome();
    const nav = screen.getByRole("navigation", { name: "On this page" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["How it works", "What we check", "Data sources"]);
    for (const link of links) {
      const target = container.querySelector(link.getAttribute("href")!);
      expect(target, link.getAttribute("href")!).not.toBeNull();
      expect(target!.tagName).toBe("SECTION");
    }
    expect(HOME_LINKS).toHaveLength(3);
  });

  it("on phones the links are in a labelled menu", async () => {
    renderHome();
    const menu = screen.getByRole("button", { name: "Open menu" });
    await act(async () => { fireEvent.keyDown(menu, { key: "Enter" }); });
    const items = within(await screen.findByRole("menu")).getAllByRole("menuitem");
    expect(items.map((i) => i.getAttribute("href"))).toEqual(["#how-it-works", "#what-we-check", "#data-sources"]);
  });

  it("the preview is a labelled example and makes no API call", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    renderHome();
    const preview = screen.getByRole("figure", { name: "Example of a report" });
    expect(preview).toHaveTextContent("TESCO PLC");
    expect(preview).toHaveTextContent("Low risk");
    expect(preview).toHaveTextContent("Standard checks look sufficient.");
    expect(within(preview).getAllByRole("listitem")).toHaveLength(PREVIEW_CHECKS.length);
    expect(preview).toHaveTextContent("Example");
    expect(fetch).not.toHaveBeenCalled();
    expect(readFileSync("src/components/home/ReportPreview.tsx", "utf8")).not.toMatch(/fetch|getReport|@\/lib\/kyb/);
  });

  it("the three examples open reports, with prefetch off and a risk chip with words", () => {
    renderHome();
    const section = screen.getByRole("heading", { name: "Or open an example" }).closest("section")!;
    const cards = within(section).getAllByRole("link");
    expect(cards.map((c) => c.getAttribute("href"))).toEqual(["/company/00445790", "/company/SL027245", "/company/16630719"]);
    expect(cards.map((c) => c.textContent)).toEqual(EXAMPLES.map((e) => expect.stringContaining(e.chip)));
    for (const c of cards) expect(c).toHaveTextContent("Open report");
    const exampleLinks = linkProps.filter((p) => String(p.href).startsWith("/company/"));
    expect(exampleLinks).toHaveLength(3);
    expect(exampleLinks.every((p) => p.prefetch === false)).toBe(true);
  });

  it("how it works has 3 numbered steps, and what we check has 6 cards", () => {
    renderHome();
    const how = document.getElementById("how-it-works")!;
    expect(within(how).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      expect.stringMatching(/^1Step 1: Search/), expect.stringMatching(/^2Step 2: We check the records/),
      expect.stringMatching(/^3Step 3: Get a clear verdict/)]);
    const what = document.getElementById("what-we-check")!;
    expect(within(what).getAllByRole("listitem").map((li) => li.querySelector("span > span")?.textContent)).toEqual([
      "Status and filings", "Who owns it", "Directors’ history", "Business activity", "Recent changes", "UK Sanctions List"]);
  });

  it("data sources show both sources and the disclaimer", () => {
    renderHome();
    const sources = document.getElementById("data-sources")!;
    expect(sources).toHaveTextContent("Companies House");
    expect(sources).toHaveTextContent("UK Sanctions List");
    expect(within(sources).getByText(HOME_DISCLAIMER)).toBeInTheDocument();
    expect(HOME_DISCLAIMER).toBe("Companies House does not verify what companies file. Reports are not legal or compliance advice: the decision is yours.");
  });

  it("button labels never wrap", () => {
    renderHome();
    for (const button of screen.getAllByRole("button")) {
      expect(button.className, button.textContent ?? "").toMatch(/whitespace-nowrap/);
      expect(button.className, button.textContent ?? "").toMatch(/shrink-0/);
    }
  });

  it("touch targets are at least 44px (h-11) for the bar links and the main search", () => {
    renderHome();
    for (const link of within(screen.getByRole("navigation", { name: "On this page" })).getAllByRole("link")) {
      expect(link.className).toMatch(/min-h-11/);
    }
    expect(screen.getByRole("button", { name: "Check company" }).className).toMatch(/h-14/);
  });
});

describe("app bar on other pages", () => {
  it("search and report pages get a search field in the bar instead of the links", () => {
    for (const path of ["/search", "/company/00445790"]) {
      pathname = path;
      const { unmount } = render(<AppBar />);
      expect(screen.queryByRole("navigation", { name: "On this page" })).not.toBeInTheDocument();
      const form = screen.getByRole("search", { name: "Search companies" });
      expect(within(form).getByRole("combobox")).toBeInTheDocument();
      expect(within(form).getByRole("button", { name: "Search" }).className).toMatch(/whitespace-nowrap/);
      unmount();
    }
  });

  it("on the search page the bar keeps the words searched for", () => {
    pathname = "/search";
    render(<AppBar />);
    expect(screen.getByRole("combobox")).toHaveValue("tesco");
  });

  it("the logo goes home, and its name is kept for screen readers on small screens", () => {
    pathname = "/company/00445790";
    render(<AppBar />);
    expect(screen.getByRole("link", { name: "UK Company Check" })).toHaveAttribute("href", "/");
  });
});

describe("search results", () => {
  beforeEach(() => { vi.stubEnv("KYB_API_URL", "http://api.test"); vi.stubEnv("KYB_API_KEY", "k"); resetLimiters(); });

  async function renderSearch(q: string, results: unknown[]) {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ results }))));
    render(await SearchResults({ searchParams: Promise.resolve({ q }) }));
  }

  it("cards show name, status chip, number, created date and address", async () => {
    await renderSearch("tesco", [{ company_number: "00445790", name: "TESCO PLC", status: "active", created: "1947-11-27", address: "Tesco House" }]);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Companies matching “tesco”");
    expect(screen.getByText("1 result")).toBeInTheDocument();
    const card = screen.getByRole("link", { name: /TESCO PLC/ });
    expect(card).toHaveTextContent("No. 00445790");
    expect(card).toHaveTextContent("Created 27 Nov 1947");
    expect(card).toHaveTextContent("Tesco House");
    expect(within(card).getByText("active")).toBeInTheDocument();
  });

  it("has a clear empty state", async () => {
    await renderSearch("zzzz", []);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("No companies found for “zzzz”");
    expect(screen.getByText(/search by company number/)).toBeInTheDocument();
  });
});
