import type { Metadata } from "next";
import "./globals.css";
import { Inter } from "next/font/google";

import { Suspense } from "react";

import { AppBar, AppBarShell } from "@/components/AppBar";
import { MotionProvider } from "@/components/MotionProvider";
import { OGL } from "@/lib/site";
import { cn } from "@/lib/utils";
import Link from "next/link";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: "UK Company Check",
  description: "Search a UK company and read a plain-English report built from Companies House data and the UK Sanctions List.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" className={cn("h-full antialiased font-sans", inter.variable)}>
      <body className="flex min-h-full flex-col font-sans">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:rounded focus:bg-white focus:p-2">
          Skip to main content
        </a>
        {/* The bar reads the current address, which is only known at request time on some pages */}
        <Suspense fallback={<AppBarShell />}>
          <AppBar />
        </Suspense>
        <main id="main" className="w-full min-w-0 flex-1">
          <MotionProvider>{children}</MotionProvider>
        </main>
        <footer className="border-t bg-card">
          <div className="mx-auto max-w-6xl space-y-2 px-4 py-5 text-sm text-muted-foreground sm:px-6">
            <p>Built from public data: Companies House and the UK Sanctions List. Not legal or compliance advice.</p>
            <p>
              {OGL.before}
              <a href={OGL.url} target="_blank" rel="noopener noreferrer" className="underline">
                {OGL.link}<span className="sr-only"> (opens in a new tab)</span>
              </a>.
            </p>
            <nav aria-label="Legal" className="print:hidden">
              <ul className="flex gap-4">
                <li><Link href="/terms" className="underline">Terms of use</Link></li>
                <li><Link href="/privacy" className="underline">Privacy policy</Link></li>
              </ul>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
