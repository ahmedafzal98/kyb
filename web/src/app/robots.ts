import type { MetadataRoute } from "next";

import { siteUrl } from "@/lib/metadata";
import { PRIVATE_PATHS } from "@/lib/seo";

/** Reports, searches and the API are personal look-ups: not for crawlers. (They are also
 * noindex, for links from elsewhere.) */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: PRIVATE_PATHS },
    sitemap: `${siteUrl().origin}/sitemap.xml`,
  };
}
