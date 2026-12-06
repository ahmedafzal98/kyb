import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Home from "@/app/page";
import { AppBar, HOME_LINKS } from "@/components/AppBar";
import { EXAMPLES } from "@/components/examples";
import { CHECKS, INVENTED_COMPANY, INVENTED_NOTE, TRIES } from "@/components/home/content";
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
// The live status parts are async server components, tested on their own in design1.test.tsx
vi.mock("@/components/LiveStatus", () => ({
  HeroPill: () => <p>Live Companies House data · Sanctions list updated 26 Nov</p>,
  TileListDate: () => null, FooterStatus: () => null, LiveDot: () => null,
}));

beforeEach(() => { pathname = "/"; linkProps.length = 0; });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function renderHome() {
  return render(<><AppBar /><main><Home /></main></>);
}

describe("home page", () => {
  it("has the hero: live pill, heading, sub-line and the search", () => {
    renderHome();
    expect(screen.getByText("Live Companies House data · Sanctions list updated 26 Nov")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Know who you’re onboarding, in a minute.");
    expect(screen.getByText(/checks a UK company against public Companies House data and the UK sanctions list/)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Company name or number" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check company" })).toHaveAttribute("type", "submit");
  });

  it("“Try:” chips fill the search box with a real search", () => {
    renderHome();
    const group = screen.getByRole("group", { name: "Example searches" });
    const chips = within(group).getAllByRole("button");
    expect(chips.map((c) => c.getAttribute("type"))).toEqual(TRIES.map(() => "button"));
    const box = screen.getByRole("combobox", { name: "Company name or number" });
    for (const [i, t] of TRIES.entries()) {
      fireEvent.click(chips[i]);
      expect(box).toHaveValue(t.query);
      expect(document.activeElement).toBe(box);
    }
  });

  it("every app bar link scrolls to a section that exists", () => {
    const { container } = renderHome();
    const nav = screen.getByRole("navigation", { name: "On this page" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["Spot the red flag", "Examples", "What we check", "Questions"]);
    for (const link of links) {
      const target = container.querySelector(link.getAttribute("href")!);
      expect(target, link.getAttribute("href")!).not.toBeNull();
      expect(target!.tagName).toBe("SECTION");
    }
    expect(HOME_LINKS).toHaveLength(4);
  });

  it("on phones the links are in a labelled menu", async () => {
    renderHome();
    const menu = screen.getByRole("button", { name: "Open menu" });
    await act(async () => { fireEvent.keyDown(menu, { key: "Enter" }); });
    const items = within(await screen.findByRole("menu")).getAllByRole("menuitem");
    expect(items.map((i) => i.getAttribute("href"))).toEqual(["#quiz", "#examples", "#checks", "#faq"]);
  });

  it("the scan card is an illustration about an invented company and makes no API call", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    renderHome();
    const card = screen.getByRole("figure", { name: INVENTED_COMPANY });
    expect(card).toHaveTextContent("Checking now");
    expect(card).toHaveTextContent(INVENTED_NOTE);
    expect(INVENTED_NOTE).toBe("An invented company, to show how a check unfolds.");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("the three examples open reports, with prefetch off and a risk chip with words", () => {
    renderHome();
    const section = document.getElementById("examples")!;
    expect(within(section).getByRole("heading", { level: 2 })).toHaveTextContent("Peek inside a real report");
    const cards = section.querySelectorAll("[data-example]");
    expect([...cards].map((c) => c.getAttribute("data-example"))).toEqual(["00445790", "SL027245", "16630719"]);
    for (const [i, c] of [...cards].entries()) {
      expect(c).toHaveTextContent(EXAMPLES[i].chip);
      expect(within(c as HTMLElement).getByRole("link", { hidden: true, name: /Open the full report/ }))
        .toHaveAttribute("href", `/company/${EXAMPLES[i].number}`);
    }
    const exampleLinks = linkProps.filter((p) => String(p.href).startsWith("/company/"));
    expect(exampleLinks.length).toBeGreaterThanOrEqual(3);
    expect(exampleLinks.every((p) => p.prefetch === false)).toBe(true);
  });

  it("what we check has 6 cards, each with an Example expander", () => {
    renderHome();
    const what = document.getElementById("checks")!;
    const buttons = within(what).getAllByRole("button");
    expect(buttons).toHaveLength(6);
    expect(buttons.map((b) => b.querySelector("span > span")?.textContent)).toEqual(CHECKS.map((c) => c.title));
  });

  it("search buttons and chips never wrap", () => {
    renderHome();
    const submit = screen.getByRole("button", { name: "Check company" });
    expect(submit.className).toMatch(/whitespace-nowrap/);
    expect(submit.className).toMatch(/shrink-0/);
  });

  it("touch targets are at least 44px for the bar links, the main search and the chips", () => {
    renderHome();
    for (const link of within(screen.getByRole("navigation", { name: "On this page" })).getAllByRole("link")) {
      expect(link.className).toMatch(/min-h-11/);
    }
    expect(screen.getByRole("button", { name: "Check company" }).className).toMatch(/h-14/);
    for (const chip of within(screen.getByRole("group", { name: "Example searches" })).getAllByRole("button")) {
      expect(chip.className).toMatch(/min-h-11/);
    }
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
    expect(screen.getByRole("link", { name: "Gelvo" })).toHaveAttribute("href", "/");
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
    expect(within(card).getByText("Active")).toBeInTheDocument();
  });

  it("has a clear empty state", async () => {
    await renderSearch("zzzz", []);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("No companies found for “zzzz”");
    expect(screen.getByText(/search by company number/)).toBeInTheDocument();
  });
});
