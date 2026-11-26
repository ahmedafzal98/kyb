import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { Inter } from "next/font/google";

import { MotionProvider } from "@/components/MotionProvider";
import { cn } from "@/lib/utils";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: "UK company check",
  description: "Search a UK company and read a plain-English report built from Companies House data and the UK Sanctions List.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" className={cn("h-full antialiased font-sans", inter.variable)}>
      <body className="flex min-h-full flex-col font-sans">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:rounded focus:bg-white focus:p-2">
          Skip to main content
        </a>
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-5xl px-4 py-3">
            <Link href="/" className="text-lg font-semibold text-slate-900">
              UK company check
            </Link>
          </div>
        </header>
        <main id="main" className="mx-auto w-full min-w-0 max-w-5xl flex-1 px-4 py-8">
          <MotionProvider>{children}</MotionProvider>
        </main>
        <footer className="border-t border-slate-200 bg-white">
          <p className="mx-auto max-w-5xl px-4 py-4 text-sm text-slate-700">
            Built from public data: Companies House and the UK Sanctions List. Not legal or compliance advice.
          </p>
        </footer>
      </body>
    </html>
  );
}
