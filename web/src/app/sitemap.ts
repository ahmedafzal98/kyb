import type { MetadataRoute } from "next";

import { siteUrl } from "@/lib/metadata";
import { sitemapPaths } from "@/lib/seo";

/** Public pages only: never a report (/company/...), a search or a draft. */
export default function sitemap(): MetadataRoute.Sitemap {
  const origin = siteUrl().origin;
  return sitemapPaths().map((path) => ({ url: `${origin}${path}` }));
}
