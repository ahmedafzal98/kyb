import { act, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import PrivacyPage from "@/app/privacy/page";
import { PurposeQuestion, UsefulQuestion } from "@/components/report/ReportFeedback";
import { WaitlistForm } from "@/components/report/WaitlistForm";
import { HONEYPOT_FIELD, looksLikeBot, MIN_SUBMIT_MS } from "@/lib/botCheck";
import { isProduction, missingProductionConfig, REQUIRED_IN_PRODUCTION } from "@/lib/config";
import { resetLimiters } from "@/lib/kyb";
import { reportMetadata, siteUrl } from "@/lib/metadata";
import { contentSecurityPolicy, securityHeaders } from "@/lib/securityHeaders";
import { SITE } from "@/lib/site";

import nextConfig from "../next.config";
import { mockApi } from "./helpers";

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }) }));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/font/google", () => ({ Inter: () => ({ variable: "font-a" }), Space_Grotesk: () => ({ variable: "font-b" }) }));

beforeEach(() => { resetLimiters(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const HUMAN = { [HONEYPOT_FIELD]: "", elapsed_ms: MIN_SUBMIT_MS + 1 };
const bodies = (calls: { init: RequestInit | undefined }[]) => calls.map((c) => JSON.parse(String(c.init?.body)));
const directive = (csp: string, name: string) =>
  csp.split("; ").find((d) => d === name || d.startsWith(`${name} `))?.split(" ").slice(1);

// ---------- 1. Config from the environment ----------

describe("config from the environment", () => {
  it("the public site URL comes from KYB_SITE_URL, with a local default", () => {
    expect(siteUrl().href).toBe("http://localhost:3000/");
    vi.stubEnv("KYB_SITE_URL", "https://check.example.com");
    expect(siteUrl().href).toBe("https://check.example.com/");
    vi.stubEnv("KYB_SITE_URL", "not a url");
    expect(siteUrl().href).toBe("http://localhost:3000/");
  });

  it("the layout uses it for link previews, and a report preview has its own address", async () => {
    vi.stubEnv("KYB_SITE_URL", "https://check.example.com");
    vi.resetModules();
    const { metadata } = await import("@/app/layout");
    expect(String(metadata.metadataBase)).toBe("https://check.example.com/");
    expect(reportMetadata(null, "00445790").openGraph).toMatchObject({ url: "/company/00445790" });
    expect(reportMetadata(null, null).openGraph).not.toHaveProperty("url");
  });

  it("web/.env.example lists every variable the website reads, with no real values", () => {
    const example = readFileSync(".env.example", "utf8");
    for (const name of ["KYB_ENV", "KYB_API_URL", "KYB_API_KEY", "KYB_SITE_URL", "KYB_TRUST_PROXY",
      "KYB_WEB_REPORTS_PER_MINUTE", "KYB_WEB_SEARCHES_PER_MINUTE", "KYB_WEB_FEEDBACK_PER_MINUTE",
      "KYB_WEB_WAITLIST_PER_MINUTE"]) {
      expect(example).toMatch(new RegExp(`^#? ?${name}=`, "m"));
    }
    expect(example).toMatch(/^KYB_API_KEY=$/m);
  });
});

// ---------- 2. Production mode ----------

describe("production mode", () => {
  it("needs the API address, the API key and the site URL", () => {
    expect(missingProductionConfig({ KYB_API_KEY: "" } as unknown as NodeJS.ProcessEnv)).toEqual([]);
    expect(isProduction({ KYB_ENV: " Production " } as unknown as NodeJS.ProcessEnv)).toBe(true);
    expect(missingProductionConfig({ KYB_ENV: "production", KYB_API_URL: "https://api.example.com", KYB_API_KEY: " " } as unknown as NodeJS.ProcessEnv))
      .toEqual(["KYB_API_KEY", "KYB_SITE_URL"]);
    const all = Object.fromEntries(REQUIRED_IN_PRODUCTION.map((n) => [n, "set"]));
    expect(missingProductionConfig({ KYB_ENV: "production", ...all } as unknown as NodeJS.ProcessEnv)).toEqual([]);
  });

  it("the server stops at start-up without them (a throw would leave it serving 500s)", async () => {
    const { register } = await import("@/instrumentation");
    const exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("KYB_ENV", "production");
    vi.stubEnv("KYB_API_KEY", "");
    await register();
    expect(exit).toHaveBeenCalledWith(1);
    expect(error.mock.calls[0][0]).toContain("KYB_API_KEY");
    exit.mockClear();
    vi.stubEnv("KYB_ENV", "");
    await register();
    vi.stubEnv("KYB_ENV", "production");
    vi.stubEnv("NEXT_RUNTIME", "edge");
    await register();
    expect(exit).not.toHaveBeenCalled();
  });
});

// ---------- 3. Security headers ----------

describe("security headers", () => {
  it("are added to every path", async () => {
    const rules = await nextConfig.headers!();
    expect(rules).toHaveLength(1);
    expect(rules[0].source).toBe("/:path*");
    const keys = rules[0].headers.map((h) => h.key);
    expect(keys).toEqual(expect.arrayContaining(["Content-Security-Policy", "Referrer-Policy",
      "X-Content-Type-Options", "Permissions-Policy"]));
    expect(nextConfig.poweredByHeader).toBe(false);
  });

  it("set the referrer, nosniff and permissions policies", () => {
    const h = Object.fromEntries(securityHeaders(false).map((x) => [x.key, x.value]));
    expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["Permissions-Policy"]).toBe("camera=(), microphone=(), geolocation=()");
  });

  it("allow only this website, our own fonts, and no framing", () => {
    const csp = contentSecurityPolicy(false, true);
    expect(directive(csp, "default-src")).toEqual(["'self'"]);
    expect(directive(csp, "font-src")).toEqual(["'self'"]);
    expect(directive(csp, "frame-ancestors")).toEqual(["'none'"]);
    expect(directive(csp, "object-src")).toEqual(["'none'"]);
    expect(directive(csp, "connect-src")).toEqual(["'self'", "https://cloudflareinsights.com"]);
    expect(directive(csp, "form-action")).toEqual(["'self'"]);
    expect(directive(csp, "upgrade-insecure-requests")).toEqual([]);
    // style="..." attributes and the <style> Radix adds when a menu opens (they cannot run code)
    expect(directive(csp, "style-src")).toEqual(["'self'", "'unsafe-inline'"]);
    // The only other origins are Cloudflare Web Analytics' two
    expect(csp.match(/https?:[^ ;]*|\*/g)).toEqual(["https://static.cloudflareinsights.com", "https://cloudflareinsights.com"]);
  });

  it("allow eval and the reload WebSocket in development only", () => {
    expect(directive(contentSecurityPolicy(false), "script-src")).toEqual(["'self'", "'unsafe-inline'", "https://static.cloudflareinsights.com"]);
    expect(directive(contentSecurityPolicy(true), "script-src")).toContain("'unsafe-eval'");
    expect(directive(contentSecurityPolicy(true), "connect-src")).toEqual(["'self'", "https://cloudflareinsights.com", "ws:", "wss:"]);
    expect(directive(contentSecurityPolicy(true), "upgrade-insecure-requests")).toBeUndefined();
    expect(directive(contentSecurityPolicy(false, false), "upgrade-insecure-requests")).toBeUndefined();
  });
});

// ---------- 4. Bot protection ----------

describe("bot check", () => {
  it("a filled-in hidden field, a missing time or a fast send look like a bot", () => {
    expect(looksLikeBot(HUMAN)).toBe(false);
    expect(looksLikeBot({ ...HUMAN, [HONEYPOT_FIELD]: "http://spam.example" })).toBe(true);
    expect(looksLikeBot({ ...HUMAN, elapsed_ms: MIN_SUBMIT_MS - 1 })).toBe(true);
    expect(looksLikeBot({ [HONEYPOT_FIELD]: "" })).toBe(true);
    expect(looksLikeBot({ ...HUMAN, elapsed_ms: "9000" })).toBe(true);
    expect(looksLikeBot({ ...HUMAN, elapsed_ms: Infinity })).toBe(true);
    expect(looksLikeBot(null)).toBe(true);
  });

  it("the hidden field is out of sight, out of the tab order and hidden from screen readers", () => {
    const { container } = render(<WaitlistForm />);
    const trap = container.querySelector<HTMLInputElement>(`input[name="${HONEYPOT_FIELD}"]`)!;
    expect(trap).toHaveAttribute("tabindex", "-1");
    expect(trap).toHaveAttribute("autocomplete", "off");
    expect(trap.closest("[aria-hidden='true']")?.className).toContain("-left-[10000px]");
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
  });

  it("the waitlist form sends the time since it appeared and the empty hidden field", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const calls = mockApi({ status: 201, body: { saved: true } });
    render(<WaitlistForm />);
    vi.setSystemTime(Date.now() + 4000);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "jane@example.com" } });
    fireEvent.click(screen.getByLabelText("API access"));
    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Join the waitlist" })); });
    const [body] = bodies(calls);
    expect(body[HONEYPOT_FIELD]).toBe("");
    expect(body.elapsed_ms).toBeGreaterThanOrEqual(4000);
  });

  it("the feedback questions send the same two fields", async () => {
    const calls = mockApi({ status: 201, body: { saved: true } });
    const { container } = render(<><PurposeQuestion companyType="ltd" riskLevel="Low" /><UsefulQuestion companyType="ltd" riskLevel="Low" /></>);
    const traps = container.querySelectorAll<HTMLInputElement>(`input[name="${HONEYPOT_FIELD}"]`);
    expect(traps).toHaveLength(2);
    traps[0].value = "filled by a bot";
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Other" })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Yes" })); });
    // The comment form keeps a hidden field too
    expect(container.querySelectorAll(`input[name="${HONEYPOT_FIELD}"]`)).toHaveLength(1);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Clear" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Send comment" })); });
    const sent = bodies(calls);
    expect(sent.map((b) => b[HONEYPOT_FIELD])).toEqual(["filled by a bot", "", ""]);
    expect(sent.every((b) => typeof b.elapsed_ms === "number")).toBe(true);
  });

  describe("on this website's server", () => {
    beforeEach(() => { vi.stubEnv("KYB_API_URL", "http://api.test"); vi.stubEnv("KYB_API_KEY", "kyb_test_key"); });

    const post = async (route: "feedback" | "waitlist", body: unknown) => {
      const { POST } = route === "feedback" ? await import("@/app/api/feedback/route") : await import("@/app/api/waitlist/route");
      return POST(new Request(`http://localhost/api/${route}`, { method: "POST", body: JSON.stringify(body) }));
    };
    const FEEDBACK = { kind: "useful", answer: "yes" };
    const SIGNUP = { email: "jane@example.com", interest: "api", consent: true };

    it.each([
      ["feedback", FEEDBACK], ["waitlist", SIGNUP],
    ] as const)("%s: bots are told it was saved, and nothing is sent on", async (route, body) => {
      const calls = mockApi({ status: 201, body: { saved: true } });
      for (const bot of [{ ...body, ...HUMAN, [HONEYPOT_FIELD]: "x" }, { ...body, ...HUMAN, elapsed_ms: 300 }, body]) {
        const response = await post(route, bot);
        expect(response.status).toBe(201);
        expect(await response.json()).toEqual({ saved: true });
      }
      expect(calls).toHaveLength(0);
      expect((await post(route, { ...body, ...HUMAN })).status).toBe(201);
      expect(calls).toHaveLength(1);
      expect(JSON.parse(String(calls[0].init?.body))).not.toHaveProperty(HONEYPOT_FIELD);
      expect(JSON.parse(String(calls[0].init?.body))).not.toHaveProperty("elapsed_ms");
    });

    it("an invalid submission is still refused first", async () => {
      mockApi({ status: 201, body: {} });
      expect((await post("waitlist", { email: "jane", interest: "api", consent: true, ...HUMAN, [HONEYPOT_FIELD]: "x" })).status).toBe(422);
    });
  });
});

// ---------- 5. Data retention ----------

describe("data retention", () => {
  it("the policy reads the same limits as main.py cleanup", () => {
    const limits = JSON.parse(readFileSync("../data/retention.json", "utf8"));
    expect(SITE.retention).toEqual({
      cacheHours: limits.cache_hours, feedbackMonths: limits.feedback_months,
      waitlistMonths: limits.waitlist_months, serverLogDays: limits.server_log_days,
    });
  });

  it("the privacy policy gives the feedback and waitlist limits", () => {
    render(<PrivacyPage />);
    const text = document.body.textContent ?? "";
    expect(text).toContain(`We keep answers for up to ${SITE.retention.feedbackMonths} months.`);
    expect(text).toMatch(new RegExp(`never\\s+for more than ${SITE.retention.waitlistMonths} months`));
  });
});
