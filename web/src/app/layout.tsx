import type { Metadata } from "next";
import "./globals.css";
import { Inter } from "next/font/google";

import { Suspense } from "react";

import { AppBar, AppBarShell } from "@/components/AppBar";
import { MotionProvider } from "@/components/MotionProvider";
import { cn } from "@/lib/utils";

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
          <p className="mx-auto max-w-6xl px-4 py-5 text-sm text-muted-foreground sm:px-6">
            Built from public data: Companies House and the UK Sanctions List. Not legal or compliance advice.
          </p>
        </footer>
      </body>
    </html>
  );
}
