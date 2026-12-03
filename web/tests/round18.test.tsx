import { render } from "@testing-library/react";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { RecentSearches } from "@/components/RecentSearches";
import { FOOTER_COLUMNS } from "@/components/SiteFooter";
import { FAQS } from "@/components/home/content";
import { RECENT_KEY, readRecent } from "@/lib/recent";
import { HOME_DESCRIPTION, HOME_TITLE, TAGLINE } from "@/lib/seo";

/** Every source file of the site, and the READMEs: hero, how it works, FAQ, meta, OG. */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.(tsx?|md)$/.test(name) ? [path] : [];
  });
}
const SITE_TEXT = [...files("src"), "../README.md", "README.md"].map((p) => [p, readFileSync(p, "utf8")] as const);
const withoutComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("landing consistency", () => {
  it("never says 11 or eleven checks; the home page says 12", () => {
    for (const [path, text] of SITE_TEXT) {
      expect(text, path).not.toMatch(/\b11 (key )?checks\b|\beleven\b/i);
    }
    expect(readFileSync("src/components/home/Expanders.tsx", "utf8")).toContain("12 checks, one report");
  });

  it("does not promise a report in about 10 seconds: hero, FAQ and meta say 'in seconds'", () => {
    for (const [path, text] of SITE_TEXT) {
      if (path.endsWith("LoadingSteps.tsx")) continue; // "can take 5 to 10 seconds": an honest wait, not a claim
      expect(text, path).not.toMatch(/about (10|ten) seconds/i);
    }
    expect(readFileSync("src/app/page.tsx", "utf8")).toContain("In plain English, in seconds.");
    expect(FAQS[0].a).toMatch(/in seconds\.$/);
    expect(HOME_TITLE).toContain("in seconds");
    for (const text of [HOME_DESCRIPTION, TAGLINE]) expect(text).not.toMatch(/\d+ seconds/);
  });

  it("shows the sanctions list date only from data, never a written-in date", () => {
    const code = withoutComments(readFileSync("src/components/LiveStatus.tsx", "utf8"));
    expect(code).toContain("await sanctionsListDate()");
    expect(code).not.toMatch(/\b\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b|\b20\d\d-\d\d-\d\d\b/);
  });

  it("keeps recent searches in this browser only, with nothing seeded", () => {
    localStorage.clear();
    expect(readRecent()).toEqual([]);
    const { container } = render(<RecentSearches />);
    expect(container).toBeEmptyDOMElement();
    expect(readFileSync("src/lib/recent.ts", "utf8")).toContain("window.localStorage");
    // Nothing on the server or the engine stores them
    for (const [path, text] of SITE_TEXT) {
      if (path.includes("/app/api/")) expect(text, path).not.toContain(RECENT_KEY);
    }
    expect(readFileSync("../kyb/api.py", "utf8")).not.toMatch(/recent/i);
  });

  it("the footer's API link says it is a waitlist and opens it with API chosen", () => {
    const links = FOOTER_COLUMNS.flatMap((c) => c.links);
    const api = links.find((l) => l.href.startsWith("/waitlist?interest=api"));
    expect(api?.text).toBe("API – join waitlist");
    expect(links.some((l) => l.text === "API access")).toBe(false);
  });
});
