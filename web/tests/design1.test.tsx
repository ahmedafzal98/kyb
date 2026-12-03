import { fireEvent, render, screen, within } from "@testing-library/react";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Home from "@/app/page";
import WaitlistPage from "@/app/waitlist/page";
import { EXAMPLES } from "@/components/examples";
import { CHECKS, FAQS, INVENTED_COMPANY, QUIZ, SCAN_ROWS, TRIES } from "@/components/home/content";
import { ExampleReports, Faq, WhatWeCheck } from "@/components/home/Expanders";
import { Quiz } from "@/components/home/Quiz";
import { ScanCard } from "@/components/home/ScanCard";
import { SearchBox } from "@/components/SearchBox";
import { FOOTER_COLUMNS } from "@/components/SiteFooter";
import { PresetWaitlistForm } from "@/components/WaitlistPreset";
import { keyFindings } from "@/lib/findings";
import { FOOTER_DISCLAIMER, SITE } from "@/lib/site";
import { sanctionsListDate, shortListDate } from "@/lib/status";
import type { Report } from "@/lib/types";
import { verdict } from "@/lib/verdict";
import { presetInterest } from "@/lib/waitlist";

vi.mock("next/navigation", () => ({
  usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/cache", () => ({ cacheLife: () => undefined }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/server", () => ({ connection: async () => undefined }));
// The whole page renders in the browser here, where async server components cannot: the
// real ones are tested on their own below
vi.mock("@/components/LiveStatus", () => ({ HeroPill: () => null, TileListDate: () => null, FooterStatus: () => null, LiveDot: () => null }));
const live = () => vi.importActual<typeof import("@/components/LiveStatus")>("@/components/LiveStatus");

const source = (path: string) => readFileSync(path, "utf8");
const css = source("src/app/globals.css");

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

// ---------- Theme ----------

function cssVar(name: string): string {
  const m = css.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!m) throw new Error(`--${name} is not defined`);
  const value = m[1].trim();
  const ref = value.match(/^var\(--([\w-]+)\)$/);
  return ref ? cssVar(ref[1]) : value;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const v = (name: string) => cssVar(name);

describe("theme", () => {
  it("defines the brand colours once, as CSS variables", () => {
    expect(v("midnight")).toBe("#0b1433");
    expect(v("signal")).toBe("#2f5bff");
    expect(v("link")).toBe("#2446d8");
    expect(v("link-hover")).toBe("#0b1433");
    expect(v("tint")).toBe("#eef3ff");
    expect(v("tint-strong")).toBe("#ccd8ff");
    expect(v("background")).toBe("#f5f7fb");
    expect(v("border")).toBe("#e4e9f5");
    expect(v("primary")).toBe(v("signal"));
    // and no component repeats the two brand hex values
    const files = (function walk(dir: string): string[] {
      return readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? walk(p) : p.endsWith(".tsx") || p.endsWith(".ts") ? [p] : [];
      });
    })("src");
    for (const f of files) expect(source(f), f).not.toMatch(/#0b1433|#2f5bff/i);
  });

  it("every text colour pair is at least 4.5:1", () => {
    const pairs: [string, string, string][] = [
      ["foreground", v("foreground"), v("background")],
      ["foreground on card", v("foreground"), v("card")],
      ["muted text", v("muted-foreground"), v("background")],
      ["muted text on card", v("muted-foreground"), v("card")],
      ["muted text on muted", v("muted-foreground"), v("muted")],
      ["link", v("link"), v("background")],
      ["link on card", v("link"), v("card")],
      ["link on tint", v("link"), v("tint")],
      ["link hover", v("link-hover"), v("background")],
      ["button text", "#ffffff", v("signal")],
      ["button hover text", "#ffffff", v("signal-hover")],
      ["tint text", v("tint-text"), v("tint")],
      ["tint text on the light expander", v("tint-text"), "#f5f8ff"],
      ["tint text on the quiz answer", v("tint-text"), "#dcfce7"],
      ["white on Midnight", v("on-dark"), v("midnight")],
      ["soft on Midnight", v("on-dark-soft"), v("midnight")],
      ["muted on Midnight", v("on-dark-muted"), v("midnight")],
      ["accent on Midnight", v("on-dark-accent"), v("midnight")],
      ["pill text on Midnight", "#dce4ff", v("midnight")],
      ["quiz text on Midnight", "#f8fafc", v("midnight")],
      ["quiz answer (right)", v("foreground"), "#dcfce7"],
      ["quiz answer (close)", v("foreground"), "#fef3c7"],
      ["tags", "#334155", v("muted")],
      ["low chip", v("low-text"), "#dcfce7"],
      ["high chip", v("high-text"), "#fee2e2"],
      ["low soft", v("low-text"), v("low-soft")],
      ["medium soft", v("medium-text"), v("medium-soft")],
      ["high soft", v("high-text"), v("high-soft")],
      ["low solid", "#ffffff", v("low")],
      ["medium solid", "#ffffff", v("medium")],
      ["high solid", "#ffffff", v("high")],
      ["hard stop solid", "#ffffff", v("stop")],
    ];
    for (const [name, fg, bg] of pairs) expect(contrast(fg, bg), `${name}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    // The focus ring is visible on both the page and Midnight (3:1 for non-text)
    expect(contrast(v("ring"), v("background"))).toBeGreaterThanOrEqual(3);
    expect(contrast(v("on-dark-accent"), v("midnight"))).toBeGreaterThanOrEqual(3);
    expect(css).toMatch(/\.on-dark :focus-visible \{ outline-color: var\(--on-dark-accent\); \}/);
  });

  it("green, amber and red are used for risk levels, not for the brand", () => {
    for (const name of ["primary", "link", "ring", "accent"]) {
      expect([v("low"), v("medium"), v("high")]).not.toContain(v(name));
    }
  });

  it("fonts are Space Grotesk for headings and Inter for body, self-hosted by next/font", () => {
    const layout = source("src/app/layout.tsx");
    expect(layout).toMatch(/import \{ Inter, Space_Grotesk \} from "next\/font\/google"/);
    expect(layout).toMatch(/variable: "--font-display"/);
    expect(css).toMatch(/h1, h2, h3, \.font-heading \{ font-family: var\(--font-display\)/);
    // next/font downloads at build time: no page links to Google's servers
    for (const f of ["src/app/layout.tsx", "src/app/globals.css", "src/app/page.tsx"]) {
      expect(source(f)).not.toMatch(/fonts\.googleapis|fonts\.gstatic/);
    }
  });

  it("links have no underline until hover, then it grows; arrows move 4px", () => {
    expect(css).toMatch(/a \{ text-decoration: none; \}/);
    expect(css).toMatch(/@utility link \{[^}]*background-size: 0% 1\.5px/);
    expect(css).toMatch(/&:hover \{ color: var\(--link-hover\); background-size: 100% 1\.5px; \}/);
    expect(css).toMatch(/\.arrow-link:hover \.arrow \{ transform: translateX\(4px\); \}/);
    // No old-style always-underlined links are left
    expect(source("src/components/LegalPage.tsx")).toContain("[&_a]:link");
  });

  it("motion is off under reduce motion and in print", () => {
    const reduce = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce) {\n  .fade-up"));
    const block = reduce.slice(0, reduce.indexOf("\n}\n"));
    for (const cls of [".fade-up", ".tick-in", ".pulse-dot", ".scan-line", ".lift:hover", ".press:active"]) expect(block).toContain(cls);
    expect(block).toMatch(/\.fade-up, \.tick-in \{ animation: none; opacity: 1; transform: none; \}/);
    const print = css.slice(css.indexOf("@media print {\n  *, *::before"));
    expect(print).toMatch(/animation: none !important; transition: none !important;/);
    expect(print).toMatch(/\.fade-up, \.tick-in \{ opacity: 1 !important/);
  });
});

// ---------- The sanctions list date ----------

describe("sanctions list date", () => {
  beforeEach(() => vi.stubEnv("KYB_API_URL", "http://api.test"));

  function health(body: unknown, ok = true) {
    const fetch = vi.fn(async () => new Response(JSON.stringify(body), { status: ok ? 200 : 500 }));
    vi.stubGlobal("fetch", fetch);
    return fetch;
  }

  it("formats the list's date as “26 Nov”, and rejects anything else", () => {
    expect(shortListDate("2026-11-26")).toBe("26 Nov");
    expect(shortListDate("2026-01-05")).toBe("5 Jan");
    for (const bad of [null, undefined, "", "26/11/2026", "2026-13-45"]) expect(shortListDate(bad)).toBeNull();
  });

  it("reads the date from the API's /health, without a key", async () => {
    const fetch = health({ status: "ok", sanctions_list: { available: true, published_on: "2026-11-26" } });
    expect(await sanctionsListDate()).toBe("26 Nov");
    expect((fetch.mock.calls[0] as unknown[])[0]).toBe("http://api.test/health");
    expect(JSON.stringify(fetch.mock.calls[0])).not.toMatch(/X-API-Key/i);
  });

  it("is unknown when there is no list, the API fails, or it cannot be reached", async () => {
    health({ status: "ok", sanctions_list: { available: false, published_on: null } });
    expect(await sanctionsListDate()).toBeNull();
    health({}, false);
    expect(await sanctionsListDate()).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    expect(await sanctionsListDate()).toBeNull();
  });

  it("the hero pill and the tile show the real date, and are hidden when it is unknown", async () => {
    const { HeroPill, TileListDate } = await live();
    health({ sanctions_list: { available: true, published_on: "2026-11-28" } });
    const { unmount } = render(<>{await HeroPill()}{await TileListDate()}</>);
    expect(screen.getByText("Live Companies House data · Sanctions list updated 28 Nov")).toBeInTheDocument();
    expect(screen.getByText("List dated 28 Nov")).toBeInTheDocument();
    unmount();
    health({ sanctions_list: { available: false } });
    expect(await HeroPill()).toBeNull();
    expect(await TileListDate()).toBeNull();
  });

  it("the footer's status dot gives the real date, and says so when it is unknown", async () => {
    const { FooterStatus } = await live();
    health({ sanctions_list: { available: true, published_on: "2026-11-28" } });
    const { unmount } = render(await FooterStatus());
    expect(screen.getByText("Service working · sanctions list from 28 Nov")).toBeInTheDocument();
    unmount();
    health({}, false);
    render(await FooterStatus());
    expect(screen.getByText("Sanctions list date not available just now")).toBeInTheDocument();
  });
});

// ---------- Home page parts ----------

describe("“Checking now” scan card", () => {
  it("rows tick in one by one, then the risk badge", () => {
    const { container } = render(<ScanCard />);
    const rows = [...container.querySelectorAll("li.tick-in")] as HTMLElement[];
    expect(rows.map((r) => r.textContent)).toEqual(SCAN_ROWS.map((r) => expect.stringContaining(r.text)));
    const delays = rows.map((r) => parseFloat(r.style.getPropertyValue("--delay")));
    for (let i = 1; i < delays.length; i++) expect(delays[i]).toBeGreaterThan(delays[i - 1]);
    const badge = container.querySelector("[data-scan-badge]") as HTMLElement;
    expect(badge.className).toContain("tick-in");
    expect(parseFloat(badge.style.getPropertyValue("--delay"))).toBeGreaterThan(delays.at(-1)!);
    expect(badge).toHaveTextContent("High risk");
  });

  it("the quiz uses the same checked invented name, not the mockup's real one", () => {
    expect(QUIZ.company.toUpperCase()).toBe(`${INVENTED_COMPANY} (AN INVENTED COMPANY)`);
    render(<Quiz />);
    expect(screen.getByText("Quillmere Trading Ltd (an invented company)")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/harbourline/i);
  });

  it("is about an invented company, says so, and that name is none of the real examples", () => {
    render(<ScanCard />);
    expect(screen.getByRole("figure", { name: INVENTED_COMPANY })).toHaveTextContent("An invented company, to show how a check unfolds.");
    // The mockup's name is a real company: it must not appear anywhere on the site
    expect(INVENTED_COMPANY).not.toMatch(/HARBOURLINE/i);
    expect(source("src/components/home/content.ts")).not.toMatch(/harbourline/i);
  });
});

describe("“Spot the red flag” quiz", () => {
  it("asks first, then reveals the answer and the explanation after a pick", () => {
    render(<Quiz />);
    const quiz = document.getElementById("quiz")!;
    expect(within(quiz).getByRole("heading", { level: 3 })).toHaveTextContent(QUIZ.title);
    expect(screen.getByText(QUIZ.prompt)).toBeInTheDocument();
    expect(screen.queryByText(QUIZ.explanation)).toBeNull();
    const buttons = within(quiz).getAllByRole("button");
    expect(buttons).toHaveLength(4);
    for (const b of buttons) {
      expect(b).toHaveAttribute("type", "button");
      expect(b).toHaveAttribute("aria-pressed", "false");
      expect(b.className).toMatch(/min-h-12/);
    }
    fireEvent.click(buttons[0]);
    expect(buttons[0]).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Close, but it’s B.")).toBeInTheDocument();
    expect(screen.getByText(QUIZ.explanation)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /See a real report with this pattern/ })).toHaveAttribute("href", "/company/SL027245");
    fireEvent.click(buttons[QUIZ.answer]);
    expect(screen.getByText("Right: it’s B.")).toBeInTheDocument();
    expect(buttons[QUIZ.answer]).toHaveAccessibleName(/B: Its only owner is a company registered in Belize \(the red flag\)/);
    // The answer is announced
    expect(screen.getByText(QUIZ.explanation).closest("[aria-live]")).toHaveAttribute("aria-live", "polite");
  });

  it("the real example it links to does have owners registered in Belize", () => {
    const report = fixture("SL027245");
    expect(report.red_flags.map((f) => f.code)).toContain("HIGH_RISK_JURISDICTION_PSC");
    expect(JSON.stringify(report.red_flags)).toContain("Belize");
  });
});

describe("“Inside every report” tiles", () => {
  it("label their numbers “Example”, and there is no “This week” strip", () => {
    const { container } = render(<Home />);
    const bento = screen.getByRole("heading", { name: "The things Companies House shows you, read for you" }).closest("section")!;
    expect(bento.querySelectorAll("[data-example-tag]")).toHaveLength(3);
    for (const title of ["Who really owns it", "Directors’ history", "24 months of changes", "UK Sanctions List"]) {
      expect(within(bento).getByRole("heading", { name: title })).toBeInTheDocument();
    }
    expect(bento.querySelector("#quiz")).not.toBeNull();
    expect(container).not.toHaveTextContent(/This week/);
  });

  it("the ownership tile's 5 levels is the engine's real limit", () => {
    expect(source("../kyb/ownership.py")).toMatch(/^MAX_DEPTH = 5$/m);
    expect(source("src/components/home/Bento.tsx")).toContain("We follow the chain up to 5 levels.");
  });
});

// ---------- Real examples: what we found must match the report ----------

function fixture(number: string): Report {
  return JSON.parse(source(`tests/fixtures/examples/${number}.json`)) as Report;
}

describe("“Peek inside a real report”", () => {
  it("the saved reports are the home page's examples (scripts/make_example_fixtures.py)", () => {
    const script = source("../scripts/make_example_fixtures.py");
    expect(script).toContain(`NUMBERS = ${JSON.stringify(EXAMPLES.map((e) => e.number)).replaceAll(",", ", ")}`);
    for (const e of EXAMPLES) expect(existsSync(`tests/fixtures/examples/${e.number}.json`), e.number).toBe(true);
  });

  it("each example's risk chip matches its report today", () => {
    const expected = { low: ["low"], high: ["high"], stop: ["stop_inactive", "stop_sanctions"] };
    for (const e of EXAMPLES) {
      const report = fixture(e.number);
      expect(report.company.company_number).toBe(e.number);
      expect(expected[e.level], e.number).toContain(verdict(report));
    }
  });

  it("every “what we found” line is the report's own key finding, word for word", () => {
    for (const e of EXAMPLES) {
      const findings = keyFindings(fixture(e.number));
      for (const f of e.findings) {
        const real = findings.find((k) => k.id === f.check);
        expect(real, `${e.number} ${f.check}`).toBeDefined();
        expect({ label: f.label, status: f.status, text: f.text }, `${e.number} ${f.check}`)
          .toEqual({ label: real!.label, status: real!.status, text: real!.detail });
      }
    }
  });

  it("saved reports keep no dates of birth or officer ids", () => {
    for (const e of EXAMPLES) expect(source(`tests/fixtures/examples/${e.number}.json`)).not.toMatch(/"date_of_birth"|"officer_id"/);
  });

  it("“Show what we found” is a real button that opens and closes the findings", () => {
    render(<ExampleReports />);
    const buttons = screen.getAllByRole("button", { name: /Show what we found/ });
    expect(buttons).toHaveLength(3);
    const [first] = buttons;
    expect(first).toHaveAttribute("type", "button");
    expect(first).toHaveAttribute("aria-expanded", "false");
    const panel = document.getElementById(first.getAttribute("aria-controls")!)!;
    expect(panel).not.toBeVisible();
    fireEvent.click(first);
    expect(first).toHaveAttribute("aria-expanded", "true");
    expect(first).toHaveTextContent("Hide what we found");
    expect(panel).toBeVisible();
    expect(within(panel).getAllByRole("listitem").map((li) => li.textContent))
      .toEqual(EXAMPLES[0].findings.map((f) => expect.stringContaining(`${f.label}: ${f.text}`)));
    expect(within(panel).getByRole("link", { name: /Open the full report/ })).toHaveAttribute("href", "/company/00445790");
    // Opening another closes the first
    fireEvent.click(buttons[1]);
    expect(first).toHaveAttribute("aria-expanded", "false");
    expect(buttons[1]).toHaveAttribute("aria-expanded", "true");
    for (const b of buttons) expect(b.className).toMatch(/min-h-11/);
  });
});

describe("“What we check” and the FAQ", () => {
  it("each check has an Example expander with an example finding", () => {
    render(<WhatWeCheck />);
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(CHECKS.length);
    fireEvent.click(buttons[0]);
    expect(buttons[0]).toHaveAttribute("aria-expanded", "true");
    const panel = document.getElementById(buttons[0].getAttribute("aria-controls")!)!;
    expect(panel).toBeVisible();
    expect(panel).toHaveTextContent(`Example finding${CHECKS[0].example}`);
    expect(buttons[1]).toHaveAttribute("aria-expanded", "false");
  });

  it("“12 checks” is the number of checks a report shows", () => {
    const report = { ...fixture("00445790"), disqualifications: { checked: true, people_checked: 1, notes: [] } };
    expect(keyFindings(report)).toHaveLength(12);
    expect(source("src/components/home/Expanders.tsx")).toContain("12 checks, one report");
  });

  it("has the mockup's four questions, and the answers are true for the product", () => {
    expect(FAQS.map((f) => f.q)).toEqual([
      "Companies House is free. Why use this?", "Is a High result a reason to refuse a client?",
      "How fresh is the data?", "Do you store who I check?",
    ]);
    const all = FAQS.map((f) => f.a).join(" ");
    // The sanctions list is updated by hand (main.py sanctions update), not daily
    expect(all).not.toMatch(/daily|every day/i);
    expect(all).toContain(`last ${SITE.retention.cacheHours} hours`);
    expect(all).toContain(`up to ${SITE.retention.serverLogDays} days`);
    // as the privacy policy says: no cookies, IP addresses not logged, the company number is
    const privacy = source("src/app/privacy/page.tsx");
    expect(privacy).toMatch(/We do not set cookies/);
    expect(privacy).toMatch(/It does not log IP addresses/);
    expect(privacy).toMatch(/the company number for a report/);
    render(<Faq />);
    const button = screen.getByRole("button", { name: FAQS[2].q });
    fireEvent.click(button);
    expect(screen.getByText(FAQS[2].a)).toBeVisible();
    expect(button.className).toMatch(/min-h-\[60px\]/);
  });
});

describe("waitlist", () => {
  async function renderWaitlist(query: Record<string, string> = {}) {
    render(<WaitlistPage params={Promise.resolve({})} searchParams={Promise.resolve(query)} />);
    return screen.findByRole("heading", { name: "Join the waitlist" });
  }

  it("the “Coming soon” band links to the waitlist page, which has the form", async () => {
    expect(source("src/app/page.tsx")).toMatch(/<Link href="\/waitlist"[^>]*>\s*Join the waitlist/);
    await renderWaitlist();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Coming soon: watch a company");
    expect(screen.getByLabelText("Email address")).toBeInTheDocument();
    for (const radio of screen.getAllByRole("radio")) expect(radio).not.toBeChecked();
  });

  it("the footer's “API access” opens the waitlist with “API access” already chosen", async () => {
    const api = FOOTER_COLUMNS.flatMap((c) => c.links).find((l) => l.text === "API – join waitlist");
    expect(api?.href).toBe("/waitlist?interest=api");
    render(await PresetWaitlistForm({ searchParams: Promise.resolve({ interest: "api" }) }));
    expect(screen.getByRole("radio", { name: "API access" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Monitoring alerts" })).not.toBeChecked();
  });

  it("an unknown choice in the link is ignored", () => {
    expect(presetInterest("api")).toBe("api");
    for (const bad of ["", "API", "<script>", undefined, ["api"]]) expect(presetInterest(bad)).toBe("");
  });
});

describe("“Try:” chips with a company number", () => {
  it("show what the number is under the box, and the line goes when the person types", () => {
    render(<SearchBox size="hero" buttonLabel="Check company" tries={TRIES} />);
    const box = screen.getByRole("combobox", { name: "Company name or number" });
    const line = document.querySelector("[data-chip-hint]")!;
    expect(line).toHaveAttribute("aria-live", "polite");
    expect(line).toHaveTextContent(/^$/);
    fireEvent.click(screen.getByRole("button", { name: /Owned from Belize/ }));
    expect(box).toHaveValue("SL027245");
    expect(line).toHaveTextContent("A partnership with owners in Belize (SL027245)");
    expect(box).toHaveAccessibleDescription("A partnership with owners in Belize (SL027245)");
    fireEvent.change(box, { target: { value: "SL0272" } });
    expect(line).toHaveTextContent(/^$/);
    expect(box).not.toHaveAttribute("aria-describedby");
    // A name needs no line
    fireEvent.click(screen.getByRole("button", { name: "Tesco PLC" }));
    expect(line).toHaveTextContent(/^$/);
    fireEvent.click(screen.getByRole("button", { name: /A dissolved company/ }));
    expect(line).toHaveTextContent("A company struck off the register (16630719)");
  });

  it("every chip with a number has a line, and the line is true for that company's report", () => {
    for (const t of TRIES) {
      if (/^[A-Z0-9]{8}$/.test(t.query)) expect(t.hint, t.label).toMatch(new RegExp(`\\(${t.query}\\)$`));
      else expect(t.hint).toBeUndefined();
    }
    const belize = fixture("SL027245");
    expect(belize.company.type).toBe("limited-partnership");
    expect(JSON.stringify(belize.red_flags)).toContain("Belize");
    const dissolved = fixture("16630719");
    expect(dissolved.company.company_status).toBe("dissolved");
    expect(dissolved.company.dissolution?.kind).toBe("compulsory_strike_off");
  });
});

// ---------- Footer ----------

describe("footer", () => {
  it("links only to pages and home sections that exist", () => {
    const { container } = render(<Home />);
    for (const { href } of FOOTER_COLUMNS.flatMap((c) => c.links)) {
      if (href.startsWith("mailto:")) expect(href).toBe(`mailto:${SITE.email}`);
      else if (href.startsWith("/#")) expect(container.querySelector(href.slice(1)), href).not.toBeNull();
      else {
        const path = href.split("?")[0];
        expect(existsSync(`src/app${path === "/" ? "" : path}/page.tsx`), href).toBe(true);
      }
    }
    expect(FOOTER_COLUMNS.map((c) => c.title)).toEqual(["Product", "Learn", "Legal"]);
  });

  it("has the OGL line, the disclaimer and the live status on every page", () => {
    const footer = source("src/components/SiteFooter.tsx");
    expect(footer).toMatch(/\{OGL\.before\}/);
    expect(footer).toMatch(/\{FOOTER_DISCLAIMER\}/);
    expect(footer).toMatch(/<FooterStatus \/>/);
    expect(FOOTER_DISCLAIMER).toMatch(/Not legal or compliance advice: the decision is yours\./);
    expect(source("src/app/layout.tsx")).toMatch(/<SiteFooter \/>/);
  });
});
