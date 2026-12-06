import Link from "next/link";

import { SITE } from "@/lib/site";

/** The G mark: a Signal Blue rounded square with a white G drawn as one open ring and a
 * bar. One accent colour; it reads on light and dark backgrounds. The same drawing is in
 * scripts/generate-icons.mjs (favicon, app icons), so keep the two in step. */
export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 64 64" className={`shrink-0 ${className}`} data-logo-mark>
      <rect width="64" height="64" rx="14" fill="var(--signal)" />
      <path d="M43.5 24A14 14 0 1 0 46 32H33" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** "Gelvo" in the site's heading font. */
export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`font-heading font-bold tracking-[-0.02em] ${className}`}>{SITE.name}</span>;
}

/** The brand: mark and wordmark, on the Midnight header band. */
export function Logo({ compactOnPhones = false }: { compactOnPhones?: boolean }) {
  return (
    <Link href="/" className="flex min-h-11 shrink-0 items-center gap-2.5 rounded-lg text-xl text-white transition-opacity hover:opacity-90 print:text-black">
      <LogoMark />
      <Wordmark className={compactOnPhones ? "sr-only sm:not-sr-only sm:whitespace-nowrap" : "whitespace-nowrap"} />
    </Link>
  );
}
