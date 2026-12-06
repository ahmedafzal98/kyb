import Link from "next/link";
import { Suspense } from "react";

import { FooterStatus } from "./LiveStatus";
import { LogoMark, Wordmark } from "./Logo";
import { GUIDES } from "../../content";
import { published } from "@/lib/seo";
import { FOOTER_DISCLAIMER, OGL, SITE } from "@/lib/site";

/** Only pages and sections that exist. Home sections are linked as "/#id", so they work
 * from every page. */
export const FOOTER_COLUMNS = [
  { title: "Product", links: [
    { href: "/", text: "Check a company" },
    { href: "/#examples", text: "Examples" },
    { href: "/waitlist", text: "Join the waitlist" },
    { href: "/waitlist?interest=api", text: "API – join waitlist" },
  ] },
  { title: "Learn", links: [
    { href: "/#checks", text: "What we check" },
    { href: "/#quiz", text: "Spot the red flag" },
    { href: "/#faq", text: "Questions" },
    // Only once a guide is published: drafts are never linked
    ...(published(GUIDES).length ? [{ href: "/guides", text: "Guides" }] : []),
  ] },
  { title: "Legal", links: [
    { href: "/terms", text: "Terms of use" },
    { href: "/privacy", text: "Privacy policy" },
    { href: `mailto:${SITE.email}`, text: "Contact" },
  ] },
];

/** The footer on every page. */
export function SiteFooter() {
  return (
    <footer className="on-dark bg-midnight text-on-dark-soft print:bg-white print:text-black">
      <div className="mx-auto max-w-[1200px] px-4 pb-7 pt-14 sm:px-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-5">
          <div className="min-w-0 sm:col-span-2">
            <p className="flex items-center gap-2.5 text-xl text-white">
              <LogoMark /><Wordmark />
            </p>
            <p className="mt-3 max-w-[340px] text-sm">UK company checks for accountants. Built on public Companies House data and the UK sanctions list.</p>
            <div className="print:hidden">
              <Suspense fallback={null}><FooterStatus /></Suspense>
            </div>
          </div>
          {FOOTER_COLUMNS.map((col) => (
            <nav key={col.title} aria-label={col.title} className="print:hidden">
              <p className="mb-3 text-sm font-semibold text-white">{col.title}</p>
              <ul className="flex flex-col gap-1 text-sm">
                {col.links.map((l) => (
                  <li key={l.href}>
                    {l.href.startsWith("mailto:")
                      ? <a href={l.href} className="link inline-flex min-h-11 items-center">{l.text}</a>
                      : <Link href={l.href} className="link inline-flex min-h-11 items-center">{l.text}</Link>}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap justify-between gap-x-6 gap-y-2 border-t border-white/12 pt-5 text-[13px] text-on-dark-muted">
          <p>
            {OGL.before}
            <a href={OGL.url} target="_blank" rel="noopener noreferrer" className="link font-semibold">
              {OGL.link}<span className="sr-only"> (opens in a new tab)</span>
            </a>.
          </p>
          <p>{FOOTER_DISCLAIMER}</p>
        </div>
      </div>
    </footer>
  );
}
