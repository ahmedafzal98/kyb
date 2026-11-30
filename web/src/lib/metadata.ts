import type { Metadata } from "next";

import { SITE } from "@/lib/site";

/** The public address of this website, for link previews. KYB_SITE_URL; set it before
 * `npm run build`, because pages built ahead of time keep the value from the build. */
export function siteUrl(): URL {
  const value = process.env.KYB_SITE_URL?.trim();
  try {
    if (value) return new URL(value);
  } catch {
    // an invalid value falls back to the local address
  }
  return new URL("http://localhost:3000");
}

/** Report and search pages are personal look-ups: keep them out of search engines. */
export const NO_INDEX: Metadata["robots"] = { index: false, follow: false };

export const REPORT_DESCRIPTION = "KYB check from Companies House data";

/** The link preview for a report page. Never the risk level: a preview can be seen out of
 * context, so it only says which company the link is about. */
export function reportMetadata(company: { company_name: string; company_number: string } | null,
  number: string | null): Metadata {
  const title = company ? `${company.company_name} (${company.company_number})`
    : number ? `Company ${number}` : "Company check";
  return {
    title,
    description: REPORT_DESCRIPTION,
    robots: NO_INDEX,
    openGraph: {
      title, description: REPORT_DESCRIPTION, type: "website", siteName: SITE.name, locale: "en_GB",
      ...(number ? { url: `/company/${encodeURIComponent(number)}` } : {}),
    },
    twitter: { card: "summary", title, description: REPORT_DESCRIPTION },
  };
}
