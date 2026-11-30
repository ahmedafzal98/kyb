import type { MetadataRoute } from "next";

import { cssColour } from "@/lib/brandColours";
import { HOME_DESCRIPTION } from "@/lib/seo";
import { SITE } from "@/lib/site";

/** Icons from scripts/generate-icons.mjs. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE.name,
    short_name: SITE.name,
    description: HOME_DESCRIPTION,
    lang: "en-GB",
    start_url: "/",
    display: "standalone",
    theme_color: cssColour("midnight"),
    background_color: cssColour("midnight"),
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
