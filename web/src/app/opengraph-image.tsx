import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { cssColour } from "@/lib/brandColours";
import { TAGLINE } from "@/lib/seo";
import { SITE } from "@/lib/site";

/** The default link-preview image for every page (1200x630). Built at build time with the
 * font next/og bundles (nothing is fetched from another site), and the mark from icon.svg. */
export const alt = `${SITE.name}: ${TAGLINE}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage() {
  const svg = await readFile(join(process.cwd(), "src/app/icon.svg"));
  const mark = `data:image/svg+xml;base64,${svg.toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between",
        padding: "72px 80px", background: cssColour("midnight"), color: "#FFFFFF" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
          <img src={mark} width={112} height={112} alt="" style={{ borderRadius: 24, border: "2px solid rgba(255,255,255,0.18)" }} />
          <div style={{ fontSize: 64, letterSpacing: -1.5 }}>{SITE.name}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div style={{ fontSize: 50, lineHeight: 1.2, maxWidth: 980, color: "#FFFFFF" }}>{TAGLINE}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 28, color: cssColour("on-dark-soft") }}>
            <div style={{ width: 14, height: 14, borderRadius: 999, background: cssColour("signal") }} />
            Companies House · UK Sanctions List · Free
          </div>
        </div>
      </div>
    ),
    size,
  );
}
