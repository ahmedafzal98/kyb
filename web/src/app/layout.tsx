import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";
// next/font downloads the fonts at build time and serves them from this website: the
// browser never contacts Google (the privacy policy says so)
import { Inter, Space_Grotesk } from "next/font/google";

import { Suspense } from "react";

import { AppBar, AppBarShell } from "@/components/AppBar";
import { MotionProvider } from "@/components/MotionProvider";
import { SiteFooter } from "@/components/SiteFooter";
import { cssColour } from "@/lib/brandColours";
import { isProduction } from "@/lib/config";
import { siteUrl } from "@/lib/metadata";
import { HOME_DESCRIPTION } from "@/lib/seo";
import { CLOUDFLARE_BEACON_TOKEN, SITE } from "@/lib/site";
import { cn } from "@/lib/utils";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const spaceGrotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-display", display: "swap" });

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: SITE.name,
  description: HOME_DESCRIPTION,
  applicationName: SITE.name,
  openGraph: { siteName: SITE.name, locale: "en_GB", type: "website" },
  twitter: { card: "summary_large_image" },
};

/** The browser's address bar and the installed app's title bar, in Midnight. */
export const viewport: Viewport = { themeColor: cssColour("midnight") };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" className={cn("h-full antialiased font-sans", inter.variable, spaceGrotesk.variable)}>
      <body className="flex min-h-full flex-col font-sans">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:rounded focus:z-50 focus:bg-white focus:p-2 focus:text-foreground">
          Skip to main content
        </a>
        {/* The bar reads the current address, which is only known at request time on some pages */}
        <Suspense fallback={<AppBarShell />}>
          <AppBar />
        </Suspense>
        <main id="main" className="w-full min-w-0 flex-1">
          <MotionProvider>{children}</MotionProvider>
        </main>
        <SiteFooter />
        {/* Cloudflare's cookie-free page view counter, on the live site only (the privacy policy says so) */}
        {isProduction() && (
          <Script
            src="https://static.cloudflareinsights.com/beacon.min.js"
            strategy="afterInteractive"
            defer
            data-cf-beacon={JSON.stringify({ token: CLOUDFLARE_BEACON_TOKEN })}
          />
        )}
      </body>
    </html>
  );
}
