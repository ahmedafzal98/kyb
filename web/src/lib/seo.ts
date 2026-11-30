import type { Metadata } from "next";

import { AUDIENCES, GUIDES, type ContentPage } from "../../content";
import { FAQS } from "@/components/home/content";
import { GLOSSARY, type GlossaryKey } from "@/lib/glossary";
import { SITE } from "@/lib/site";

/** The home page in search results. The brand is SITE.name everywhere else (link previews,
 * JSON-LD, the OG image), so renaming the site changes one line in site.ts. */
export const HOME_TITLE = "Free UK company check: directors, owners and sanctions in seconds";
export const HOME_DESCRIPTION = "Free check of any UK company from Companies House data: its directors, its owners (PSC) "
  + "and the UK Sanctions List, explained in plain English.";
/** The line under the brand on the default link-preview image. */
export const TAGLINE = "Directors, owners and sanctions for any UK company, in plain English.";
export const LOCALE = "en-GB";

/** Link-preview defaults. A page that sets openGraph replaces the layout's, so it uses this. */
export function openGraph(title: string, description: string, path: string): Metadata["openGraph"] {
  return { title, description, url: path, siteName: SITE.name, locale: "en_GB", type: "website" };
}

/** Canonical URL (resolved against metadataBase) and the one language version. */
export function alternates(path: string): Metadata["alternates"] {
  return { canonical: path, languages: { [LOCALE]: path } };
}

/** Pages that must never be indexed or listed: personal look-ups and the API. */
export const PRIVATE_PATHS = ["/company/", "/search", "/api/"];

// ---------- Content pages ----------

export const published = (pages: ContentPage[]) => pages.filter((p) => !p.draft);
export const guidePath = (slug: string) => `/guides/${slug}`;
export const audiencePath = (slug: string) => `/for/${slug}`;

/** "Compulsory strike-off" -> "compulsory-strike-off" */
export function slugify(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** One page per term the report explains, from the same definitions (src/lib/glossary.ts). */
export const GLOSSARY_PAGES = (Object.keys(GLOSSARY) as GlossaryKey[]).map((key) => ({
  key, slug: slugify(GLOSSARY[key].term), term: GLOSSARY[key].term, text: GLOSSARY[key].text,
}));
export const glossaryPath = (slug: string) => `/glossary/${slug}`;

/** Every page for search engines. Drafts, reports and searches are never listed. */
export function sitemapPaths(): string[] {
  const guides = published(GUIDES);
  return [
    "/", "/terms", "/privacy", "/waitlist",
    ...(guides.length ? ["/guides"] : []),
    ...guides.map((g) => guidePath(g.slug)),
    ...published(AUDIENCES).map((a) => audiencePath(a.slug)),
    ...GLOSSARY_PAGES.map((g) => glossaryPath(g.slug)),
  ];
}

// ---------- JSON-LD (home page) ----------

/** The structured data for the home page. FAQPage uses the exact questions and answers the
 * home page shows (FAQS in src/components/home/content.ts). */
export function homeJsonLd(origin: string) {
  const url = `${origin}/`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        "@id": `${url}#app`,
        name: SITE.name,
        url,
        description: HOME_DESCRIPTION,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Any",
        inLanguage: LOCALE,
        areaServed: { "@type": "Country", name: "United Kingdom", identifier: "GB" },
        offers: { "@type": "Offer", price: "0", priceCurrency: "GBP" },
        publisher: { "@id": `${url}#organization` },
      },
      {
        "@type": "Organization",
        "@id": `${url}#organization`,
        name: SITE.name,
        url,
        logo: `${origin}/icons/icon-512.png`,
      },
      {
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        mainEntity: FAQS.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
    ],
  };
}

/** Safe to put inside a <script> element: "<" cannot close it (the Next.js JSON-LD guide). */
export function jsonLdText(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
