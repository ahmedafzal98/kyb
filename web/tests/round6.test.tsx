import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import PrivacyPage from "@/app/privacy/page";
import TermsPage from "@/app/terms/page";
import { ReportView } from "@/components/ReportView";
import { WaitlistForm } from "@/components/report/WaitlistForm";
import { resetLimiters } from "@/lib/kyb";
import { ICO_URL, OGL, SITE } from "@/lib/site";
import { cleanSignup, isEmail } from "@/lib/waitlist";

import { MEDIUM } from "./fixtures";
import { mockApi } from "./helpers";

vi.mock("next/navigation", () => ({
  usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }) }));
vi.mock("next/server", () => ({ connection: async () => undefined }));

beforeEach(() => { localStorage.clear(); resetLimiters(); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const source = (file: string) => readFileSync(file, "utf8");
const text = () => document.body.textContent ?? "";
/** What a person's browser adds: an empty hidden field, and more than two seconds. */
const HUMAN = { website: "", elapsed_ms: 5000 };

// ---------- 1. Terms and privacy ----------

describe("terms of use", () => {
  it("has the owner, contact, last updated date and every topic", () => {
    render(<TermsPage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Terms of use");
    expect(screen.getByText(/^Last updated/)).toHaveTextContent("Last updated 29 Nov 2026");
    expect(text()).toContain("UK Company Check is run by Ahmed Afzal");
    expect(screen.getByRole("link", { name: SITE.email })).toHaveAttribute("href", `mailto:${SITE.email}`);
    for (const heading of ["Where the reports come from", "Not advice: the decision is yours", "Sanctions results",
      "No warranty, and limits to our liability", "Fair use", "API keys", "Changes to these terms"]) {
      expect(screen.getByRole("heading", { level: 2, name: heading })).toBeInTheDocument();
    }
    for (const phrase of [/Companies House register and the UK Sanctions List/, /wrong,\s+incomplete or out of date/,
      /not legal,\s+compliance or financial advice/, /You decide/, /possible match/, /person must confirm/,
      /"as is"/, /scrape/, /in bulk/, /harass/, /for you or your organisation only/, /per minute/, /may change these terms/]) {
      expect(text()).toMatch(phrase);
    }
  });
});

describe("privacy policy", () => {
  it("says what is processed and why, how long, where, rights, contact and the ICO", () => {
    render(<PrivacyPage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Privacy policy");
    expect(screen.getByText(/^Last updated/)).toBeInTheDocument();
    const t = text();
    // (a) register data
    expect(t).toMatch(/names, month and year of birth, nationality and\s+country of residence/);
    expect(t).toMatch(/After 24 hours a cached response is no\s+longer used/);
    expect(t).toContain("We never sell this data");
    // (b) feedback, (c) waitlist
    expect(t).toMatch(/We do not\s+save your name, your IP address or which company you looked at/);
    expect(t).toMatch(/email address, the feature you are interested in and the date/);
    // (d) logs: exactly what kyb/api.py writes, and what it does not
    expect(t).toMatch(/held only in the\s+server's memory/);
    for (const logged of ["whether it worked", "how long it took", "the name of the API key", "the company number for a report"]) {
      expect(t).toContain(logged);
    }
    expect(t).toMatch(/does not log IP addresses,\s+search text, people's names, email addresses or feedback comments/);
    // (e) recent searches, cookies
    expect(t).toMatch(/stored only in\s+your own browser/);
    expect(t).toContain("Clear");
    expect(t).toContain("We do not set cookies");
    // where, how long, rights, complaints
    expect(t).toContain("to be confirmed when the service goes live");
    expect(t).toMatch(/up to 24\s+months/);
    expect(t).toMatch(/up to\s+30 days/);
    for (const right of ["access", "correction", "deletion", "objection"]) {
      expect(screen.getByText(right, { selector: "strong" })).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: /ico.org.uk/ })).toHaveAttribute("href", ICO_URL);
    for (const link of screen.getAllByRole("link", { name: SITE.email })) expect(link).toHaveAttribute("href", `mailto:${SITE.email}`);
    // no postal address
    expect(t).not.toMatch(/\b(street|road|postcode|[A-Z]{1,2}\d{1,2}\s?\d[A-Z]{2})\b/i);
  });

  it("the claims match the code: no cookies, no tracking, IP not logged, access log off", () => {
    const files = ["src/lib/kyb.ts", "src/lib/rateLimit.ts", "src/app/layout.tsx", "src/app/api/feedback/route.ts",
      "src/app/api/waitlist/route.ts", "src/app/api/search/route.ts"];
    for (const file of files) expect(source(file)).not.toMatch(/cookies\(|document\.cookie|Set-Cookie|console\.|gtag|analytics/);
    const api = source("../kyb/api.py");
    expect(api).toMatch(/Logging: no keys, no names of people, no search text/);
    expect(source("../main.py")).toMatch(/access_log=False/);
  });

  it("the draft note is a code comment only, and the owner details live in one place", () => {
    for (const file of ["src/app/terms/page.tsx", "src/app/privacy/page.tsx"]) {
      expect(source(file)).toMatch(/^\/\/ This is a draft and not legal advice/);
      expect(source(file)).not.toContain("ahmed.afzal2070@gmail.com");
      expect(source(file)).not.toContain("Ahmed Afzal");
    }
    render(<TermsPage />);
    render(<PrivacyPage />);
    expect(text()).not.toMatch(/draft/i);
  });
});

// ---------- 2. Footer: legal links and the Open Government Licence ----------

describe("footer", () => {
  it("links the terms and privacy policy and gives the OGL attribution on every page", () => {
    expect(source("src/app/layout.tsx")).toMatch(/<SiteFooter \/>/);
    const footer = source("src/components/SiteFooter.tsx");
    expect(footer).toMatch(/<footer/);
    expect(footer).toMatch(/\{ href: "\/terms", text: "Terms of use" \}/);
    expect(footer).toMatch(/\{ href: "\/privacy", text: "Privacy policy" \}/);
    expect(footer).toMatch(/\{OGL\.before\}\s*<a href=\{OGL\.url\}/);
    expect(OGL.before + OGL.link).toBe("Contains public sector information licensed under the Open Government Licence v3.0");
    expect(OGL.url).toBe("https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/");
  });
});

// ---------- 3. Waitlist ----------

describe("waitlist form", () => {
  async function fill(email: string, interest?: string, consent = true) {
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: email } });
    if (interest) fireEvent.click(screen.getByLabelText(interest));
    if (consent) fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Join the waitlist" })); });
  }

  it("asks the question and links the consent to the privacy policy", () => {
    render(<WaitlistForm />);
    expect(screen.getByRole("heading", { name: /Want an email if this company's directors, owners or status change\? Join the waitlist\./ }))
      .toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((r) => r.parentElement?.textContent)).toEqual(["Monitoring alerts", "Bulk checks", "API access"]);
    expect(screen.getByRole("link", { name: /privacy policy/ })).toHaveAttribute("href", "/privacy");
  });

  it("sends only the email, interest and consent (never the company), then thanks", async () => {
    const calls = mockApi({ status: 201, body: { saved: true } });
    render(<WaitlistForm />);
    await fill(" jane@example.com ", "Bulk checks");
    expect(calls[0].url).toBe("/api/waitlist");
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ email: "jane@example.com", interest: "bulk", consent: true,
      website: "", elapsed_ms: expect.any(Number) });
    expect(screen.getByRole("status")).toHaveTextContent("you are on the waitlist");
  });

  it.each([
    ["not-an-email", "Monitoring alerts", true, "Enter a valid email address."],
    ["jane@example.com", undefined, true, "Choose what you are interested in."],
    ["jane@example.com", "API access", false, "Tick the box to agree, so we can email you."],
  ])("checks the form before sending (%s)", async (email, interest, consent, message) => {
    const calls = mockApi({ status: 201, body: {} });
    render(<WaitlistForm />);
    await fill(email, interest, consent);
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(calls).toHaveLength(0);
  });

  it("says so when it could not be saved", async () => {
    mockApi({ status: 429, body: { error: { code: "visitor_rate_limited", message: "x" } } });
    render(<WaitlistForm />);
    await fill("jane@example.com", "API access");
    expect(screen.getByRole("alert")).toHaveTextContent("try again in a minute");
    mockApi(new Error("offline"));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Join the waitlist" })); });
    expect(screen.getByRole("alert")).toHaveTextContent("try again in a minute");
  });

  it("is the side column's 'Watch this company' card, after the facts, and is not printed", () => {
    const { container } = render(<ReportView report={MEDIUM} />);
    const form = container.querySelector("[data-waitlist]")!;
    expect(form.className).toContain("print:hidden");
    expect(form.closest("aside")).not.toBeNull();
    expect(form).toHaveAttribute("id", "watch");
    const all = container.textContent ?? "";
    expect(all.indexOf("Join the waitlist")).toBeGreaterThan(all.indexOf("Company summary"));
  });

  it("checks email addresses", () => {
    expect(["a@example.com", "first.last+tag@sub.example.co.uk"].every(isEmail)).toBe(true);
    expect(["a@b", "@example.com", "a@@example.com", "a b@example.com", "", `${"a".repeat(250)}@example.com`].some(isEmail)).toBe(false);
  });
});

describe("waitlist on this website's server", () => {
  beforeEach(() => { vi.stubEnv("KYB_API_URL", "http://api.test"); vi.stubEnv("KYB_API_KEY", "kyb_test_key"); });

  async function post(body: unknown) {
    const { POST } = await import("@/app/api/waitlist/route");
    return POST(new Request("http://localhost/api/waitlist", { method: "POST", body: JSON.stringify(body) }));
  }

  it("sends only the allowed fields on, with the API key", async () => {
    const calls = mockApi({ status: 201, body: { saved: true } });
    const response = await post({ email: "Jane@Example.com", interest: "api", consent: true, company_number: "00445790", name: "Jane", ...HUMAN });
    expect(response.status).toBe(201);
    expect(calls[0].url).toBe("http://api.test/v1/waitlist");
    expect((calls[0].init?.headers as Record<string, string>)["X-API-Key"]).toBe("kyb_test_key");
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ email: "jane@example.com", interest: "api", consent: true });
  });

  it.each([
    [{ email: "jane@example.com", interest: "api" }],
    [{ email: "jane@example.com", interest: "api", consent: "yes" }],
    [{ email: "jane", interest: "api", consent: true }],
    [{ email: "jane@example.com", interest: "newsletter", consent: true }],
    ["not json"],
  ])("refuses %j without calling the API", async (body) => {
    const calls = mockApi({ status: 201, body: {} });
    expect((await post(body)).status).toBe(422);
    expect(calls).toHaveLength(0);
    expect(cleanSignup(body)).toBeNull();
  });

  it("has a per-visitor limit of its own", async () => {
    vi.stubEnv("KYB_WEB_WAITLIST_PER_MINUTE", "1");
    resetLimiters();
    mockApi({ status: 201, body: { saved: true } });
    expect((await post({ email: "a@example.com", interest: "api", consent: true, ...HUMAN })).status).toBe(201);
    const limited = await post({ email: "b@example.com", interest: "api", consent: true, ...HUMAN });
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBeTruthy();
  });
});

// ---------- 4. Feedback cards aligned to the top ----------

describe("feedback cards", () => {
  it("are aligned to the top, so the shorter card does not stretch", () => {
    const { container } = render(<ReportView report={MEDIUM} />);
    expect(container.querySelector("[data-feedback]")!.className).toContain("items-start");
    expect(within(container.querySelector("[data-feedback]") as HTMLElement).getByText("Was this report useful?")).toBeInTheDocument();
  });
});
