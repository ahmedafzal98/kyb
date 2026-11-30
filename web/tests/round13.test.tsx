import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AUDIENCES, GUIDES } from "../content";
import { OUTPUTS, MARK } from "../scripts/generate-icons.mjs";
import AudiencePage, { generateMetadata as audienceMeta, generateStaticParams as audienceParams } from "@/app/for/[audience]/page";
import GlossaryPage, { generateMetadata as glossaryMeta, generateStaticParams as glossaryParams } from "@/app/glossary/[term]/page";
import GuidePage, { generateMetadata as guideMeta, generateStaticParams as guideParams } from "@/app/guides/[slug]/page";
import GuidesPage from "@/app/guides/page";
import { metadata as layoutMetadata, viewport } from "@/app/layout";
import manifest from "@/app/manifest";
import Home, { metadata as homeMetadata } from "@/app/page";
import PrivacyPage, { metadata as privacyMetadata } from "@/app/privacy/page";
import robots from "@/app/robots";
import { metadata as searchMetadata } from "@/app/search/page";
import sitemap from "@/app/sitemap";
import TermsPage, { metadata as termsMetadata } from "@/app/terms/page";
import WaitlistPage, { metadata as waitlistMetadata } from "@/app/waitlist/page";
import { FOOTER_COLUMNS } from "@/components/SiteFooter";
import { FAQS } from "@/components/home/content";
import { GLOSSARY } from "@/lib/glossary";
import { NO_INDEX, reportMetadata } from "@/lib/metadata";
import { GLOSSARY_PAGES, HOME_DESCRIPTION, HOME_TITLE, homeJsonLd, jsonLdText, sitemapPaths, slugify } from "@/lib/seo";
import { SITE } from "@/lib/site";

vi.mock("next/navigation", () => ({
  usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn() }),
  notFound: () => { throw new Error("NOT FOUND"); },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/font/google", () => ({ Inter: () => ({ variable: "font-a" }), Space_Grotesk: () => ({ variable: "font-b" }) }));
vi.mock("@/components/LiveStatus", () => ({ HeroPill: () => <p>Live</p>, TileListDate: () => null, FooterStatus: () => null, LiveDot: () => null }));

afterEach(() => { vi.unstubAllEnvs(); });

const props = <T,>(params: T) => ({ params: Promise.resolve(params), searchParams: Promise.resolve({}) }) as never;

// ---------- Sitemap and robots ----------

describe("sitemap", () => {
  it("lists the public pages and every glossary term, with the site's address", () => {
    vi.stubEnv("KYB_SITE_URL", "https://check.example.com");
    const urls = sitemap().map((e) => e.url);
    for (const path of ["/", "/terms", "/privacy", "/waitlist"]) expect(urls).toContain(`https://check.example.com${path}`);
    for (const g of GLOSSARY_PAGES) expect(urls).toContain(`https://check.example.com/glossary/${g.slug}`);
    expect(urls.every((u) => u.startsWith("https://check.example.com/"))).toBe(true);
  });

  it("never lists a report, a search, the API or a draft", () => {
    const paths = sitemapPaths();
    expect(paths.some((p) => /^\/(company|search|api)\b/.test(p))).toBe(false);
    for (const page of [...GUIDES, ...AUDIENCES]) {
      expect(page.draft).toBe(true);
      expect(paths.some((p) => p.endsWith(`/${page.slug}`))).toBe(false);
    }
    expect(paths).not.toContain("/guides");   // no guide published yet
  });

  it("lists a guide, and the guides page, once it is published", () => {
    GUIDES[0].draft = false;
    try {
      expect(sitemapPaths()).toEqual(expect.arrayContaining(["/guides", `/guides/${GUIDES[0].slug}`]));
    } finally { GUIDES[0].draft = true; }
  });
});

describe("robots.txt", () => {
  it("allows everything except reports, searches and the API, and points to the sitemap", () => {
    vi.stubEnv("KYB_SITE_URL", "https://check.example.com");
    const r = robots();
    expect(r.rules).toEqual({ userAgent: "*", allow: "/", disallow: ["/company/", "/search", "/api/"] });
    expect(r.sitemap).toBe("https://check.example.com/sitemap.xml");
  });
});

// ---------- Metadata ----------

describe("metadata", () => {
  it("the home page: title, a description of about 150 characters, canonical and en-GB", () => {
    expect(homeMetadata.title).toEqual({ absolute: HOME_TITLE });
    expect(HOME_TITLE.length).toBeLessThanOrEqual(70);
    expect(HOME_DESCRIPTION.length).toBeGreaterThanOrEqual(130);
    expect(HOME_DESCRIPTION.length).toBeLessThanOrEqual(160);
    for (const words of ["Companies House", "owners (PSC)", "directors", "UK Sanctions List", "Free"]) {
      expect(HOME_DESCRIPTION).toContain(words);
    }
    expect(homeMetadata.alternates).toEqual({ canonical: "/", languages: { "en-GB": "/" } });
    expect(homeMetadata.openGraph).toMatchObject({ siteName: SITE.name, locale: "en_GB", url: "/" });
  });

  it("the layout: metadataBase, the brand from SITE.name, a large preview card and the theme colour", () => {
    expect(layoutMetadata.metadataBase).toBeInstanceOf(URL);
    expect(layoutMetadata.title).toBe(SITE.name);
    expect(layoutMetadata.twitter).toMatchObject({ card: "summary_large_image" });
    expect(viewport.themeColor).toBe("#0B1433");
  });

  it.each([["/terms", termsMetadata], ["/privacy", privacyMetadata], ["/waitlist", waitlistMetadata]])(
    "%s has a canonical URL, en-GB and a description", (path, meta) => {
      expect(meta.alternates).toEqual({ canonical: path, languages: { "en-GB": path } });
      expect(String(meta.description).length).toBeGreaterThan(50);
    });

  it("report and search pages stay noindex", () => {
    expect(NO_INDEX).toEqual({ index: false, follow: false });
    expect(reportMetadata({ company_name: "TESCO PLC", company_number: "00445790" }, "00445790").robots).toEqual(NO_INDEX);
    expect(reportMetadata(null, null).robots).toEqual(NO_INDEX);
    expect(searchMetadata.robots).toEqual(NO_INDEX);
  });

  it("the default link-preview image is 1200x630, built from our own mark and font", () => {
    const source = readFileSync("src/app/opengraph-image.tsx", "utf8");
    expect(source).toContain("size = { width: 1200, height: 630 }");
    expect(source).toContain('from "next/og"');
    expect(source).toContain("src/app/icon.svg");
    expect(source).not.toMatch(/https?:\/\/|fetch\(|fonts\.g/);   // no outside fonts or images
  });
});

// ---------- JSON-LD ----------

describe("JSON-LD on the home page", () => {
  it("parses, and describes a free web application for the UK, its organisation and the FAQ", () => {
    const data = JSON.parse(jsonLdText(homeJsonLd("https://check.example.com")));
    expect(data["@context"]).toBe("https://schema.org");
    const byType = Object.fromEntries(data["@graph"].map((n: { "@type": string }) => [n["@type"], n]));
    expect(byType.WebApplication).toMatchObject({
      name: SITE.name, url: "https://check.example.com/", applicationCategory: "BusinessApplication", inLanguage: "en-GB",
      offers: { "@type": "Offer", price: "0", priceCurrency: "GBP" }, areaServed: { identifier: "GB" },
    });
    expect(byType.Organization).toMatchObject({ name: SITE.name, logo: "https://check.example.com/icons/icon-512.png" });
    // FAQPage: exactly the questions and answers the home page shows
    expect(byType.FAQPage.mainEntity.map((q: { name: string; acceptedAnswer: { text: string } }) => [q.name, q.acceptedAnswer.text]))
      .toEqual(FAQS.map((f) => [f.q, f.a]));
  });

  it("is in the home page as data that cannot close its <script> element", () => {
    const { container } = render(<Home />);
    const scripts = container.querySelectorAll('script[type="application/ld+json"]');
    expect(scripts).toHaveLength(1);
    expect(() => JSON.parse(scripts[0].textContent!)).not.toThrow();
    expect(jsonLdText({ text: "</script><script>alert(1)</script>" })).not.toContain("<");
    for (const f of FAQS) expect(container.textContent).toContain(f.q);
  });
});

// ---------- Manifest and icons ----------

const pngSize = (file: string) => { const b = readFileSync(file); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

describe("manifest and icons", () => {
  it("the manifest names the site, uses Midnight, and lists the 192, 512 and maskable icons", () => {
    const m = manifest();
    expect(m).toMatchObject({ name: SITE.name, short_name: SITE.name, theme_color: "#0B1433", background_color: "#0B1433", start_url: "/" });
    expect(m.icons!.map((i) => [i.src, i.sizes, i.purpose])).toEqual([
      ["/icons/icon-192.png", "192x192", "any"], ["/icons/icon-512.png", "512x512", "any"], ["/icons/maskable-512.png", "512x512", "maskable"]]);
    for (const icon of m.icons!) {
      const [w, h] = pngSize(`public${icon.src}`);
      expect(`${w}x${h}`).toBe(icon.sizes);
    }
  });

  it("the icon files are exactly what scripts/generate-icons.mjs makes", () => {
    for (const [file, make] of Object.entries(OUTPUTS)) {
      const made = make();
      expect(Buffer.compare(readFileSync(file), Buffer.isBuffer(made) ? made : Buffer.from(made)), file).toBe(0);
    }
  }, 30_000);   // draws every icon again, the 512px ones included

  it("favicon.ico holds 16, 32 and 48; the Apple icon is 180", () => {
    const ico = readFileSync("src/app/favicon.ico");
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBe(3);
    expect([0, 1, 2].map((i) => ico[6 + i * 16])).toEqual([16, 32, 48]);
    expect(pngSize("src/app/apple-icon.png")).toEqual([180, 180]);
  });

  it("icon.svg is the ownership tree: Midnight square, white top, two Signal Blue below, no letters", () => {
    const svg = readFileSync("src/app/icon.svg", "utf8");
    expect(svg).toContain('<rect width="64" height="64" rx="14" fill="#0B1433"/>');
    expect(svg).toContain('<circle cx="32" cy="17" r="8" fill="#FFFFFF"/>');
    expect(svg).toContain('<circle cx="17" cy="45" r="8" fill="#2F5BFF"/>');
    expect(svg).toContain('<circle cx="47" cy="45" r="8" fill="#2F5BFF"/>');
    expect(svg).toContain('stroke="#CCD8FF" stroke-width="4" stroke-linecap="round"');
    expect(MARK.line.segments).toEqual([[32, 20, 32, 29], [32, 29, 18, 42], [32, 29, 46, 42]]);
    expect(svg).not.toMatch(/<text/);
  });
});

// ---------- Content pages ----------

describe("content pages", () => {
  it("guides and audience pages are drafts: noindex, with their outline", async () => {
    expect(guideParams()).toHaveLength(3);
    expect(audienceParams()).toHaveLength(3);
    const meta = await guideMeta(props({ slug: GUIDES[0].slug }));
    expect(meta.robots).toEqual(NO_INDEX);
    expect(meta.alternates).toEqual({ canonical: `/guides/${GUIDES[0].slug}`, languages: { "en-GB": `/guides/${GUIDES[0].slug}` } });
    expect((await audienceMeta(props({ audience: AUDIENCES[0].slug }))).robots).toEqual(NO_INDEX);
    render(await GuidePage(props({ slug: GUIDES[0].slug })));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(GUIDES[0].title);
    expect(screen.getByText("This page is being written.")).toBeInTheDocument();
    for (const item of GUIDES[0].outline) expect(screen.getByText(item)).toBeInTheDocument();
  });

  it("a published page is indexable", async () => {
    AUDIENCES[0].draft = false;
    try {
      expect((await audienceMeta(props({ audience: AUDIENCES[0].slug }))).robots).toBeUndefined();
    } finally { AUDIENCES[0].draft = true; }
  });

  it("an unknown page is not found", async () => {
    await expect(GuidePage(props({ slug: "nope" }))).rejects.toThrow("NOT FOUND");
    await expect(GlossaryPage(props({ term: "nope" }))).rejects.toThrow("NOT FOUND");
  });

  it("glossary pages come from the report's own definitions, one per term", async () => {
    expect(GLOSSARY_PAGES.map((g) => g.term)).toEqual(Object.values(GLOSSARY).map((g) => g.term));
    expect(glossaryParams().map((p) => p.term)).toContain("compulsory-strike-off");
    expect(slugify("SIC code")).toBe("sic-code");
    const psc = GLOSSARY_PAGES.find((g) => g.key === "psc")!;
    const meta = await glossaryMeta(props({ term: psc.slug }));
    expect(meta.description).toBe(GLOSSARY.psc.text);
    expect(meta.robots).toBeUndefined();
    render(await GlossaryPage(props({ term: psc.slug })));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("PSC");
    expect(screen.getByText(GLOSSARY.psc.text)).toBeInTheDocument();
  });

  it("the footer links to guides only once one is published", () => {
    const learn = () => FOOTER_COLUMNS.find((c) => c.title === "Learn")!.links.map((l) => l.text);
    expect(learn()).not.toContain("Guides");
    expect(readFileSync("src/components/SiteFooter.tsx", "utf8")).toContain("published(GUIDES).length ?");
  });
});

// ---------- One h1 and a logical heading order ----------

function headingLevels(container: HTMLElement): number[] {
  return [...container.querySelectorAll("h1, h2, h3, h4, h5, h6")].map((h) => Number(h.tagName[1]));
}

describe("headings", () => {
  it.each([
    ["home", async () => <Home />],
    ["terms", async () => <TermsPage />],
    ["privacy", async () => <PrivacyPage />],
    ["waitlist", async () => <WaitlistPage params={Promise.resolve({})} searchParams={Promise.resolve({})} />],
    ["guides", async () => <GuidesPage />],
    ["a guide", async () => GuidePage(props({ slug: GUIDES[1].slug }))],
    ["an audience page", async () => AudiencePage(props({ audience: AUDIENCES[1].slug }))],
    ["a glossary page", async () => GlossaryPage(props({ term: GLOSSARY_PAGES[2].slug }))],
  ])("%s has one h1, first, and never skips a level", async (_, page) => {
    const { container } = render(await page());
    const levels = headingLevels(container);
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    expect(levels[0]).toBe(1);
    levels.forEach((l, i) => { if (i > 0) expect(l - levels[i - 1], `heading ${i}`).toBeLessThanOrEqual(1); });
  });
});
