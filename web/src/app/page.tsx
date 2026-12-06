import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { Suspense } from "react";
import Link from "next/link";

import { BetaNotice } from "@/components/BetaNotice";
import { Bento } from "@/components/home/Bento";
import { TRIES } from "@/components/home/content";
import { ExampleReports, Faq, WhatWeCheck } from "@/components/home/Expanders";
import { ScanCard } from "@/components/home/ScanCard";
import { HeroPill } from "@/components/LiveStatus";
import { RecentSearches } from "@/components/RecentSearches";
import { SearchBox } from "@/components/SearchBox";
import { Benefits, HowItWorks, TellUs } from "@/components/home/Sections";
import { SITE } from "@/lib/site";
import { siteUrl } from "@/lib/metadata";
import { HOME_DESCRIPTION, HOME_TITLE, alternates, homeJsonLd, jsonLdText, openGraph } from "@/lib/seo";

export const metadata: Metadata = {
  title: { absolute: HOME_TITLE },
  description: HOME_DESCRIPTION,
  alternates: alternates("/"),
  openGraph: openGraph(HOME_TITLE, HOME_DESCRIPTION, "/"),
};

const delay = (seconds: number) => ({ "--delay": `${seconds}s` }) as CSSProperties;

export default function Home() {
  return (
    <>
      {/* Structured data for search engines: data, not a script that runs */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(homeJsonLd(siteUrl().origin)) }} />
      {/* The header sits on top of the hero (see AppBar), so the grid and glow run behind it */}
      {/* z-20: the suggestions list can hang over the sections below. Only the decoration is
          clipped, never the list. */}
      <section aria-labelledby="hero-title" className="on-dark relative z-20 bg-midnight text-white" data-hero>
        <div aria-hidden="true" className="absolute inset-0 overflow-hidden">
          <div className="hero-grid absolute inset-0" />
          <div className="blue-glow absolute -right-[120px] -top-[160px] size-[520px]" />
        </div>
        <div className="relative mx-auto flex max-w-[1200px] flex-wrap items-center gap-12 px-4 pb-16 pt-28 sm:px-8 sm:pb-[72px] sm:pt-32">
          <div className="min-w-0 flex-[999_1_520px]">
            <BetaNotice tone="dark" className="mb-4" />
            <Suspense fallback={null}><HeroPill /></Suspense>
            <h1 id="hero-title" className="fade-up mt-5 text-[40px] font-bold leading-[1.02] tracking-[-0.03em] sm:text-6xl" style={delay(0.08)}>
              Know who you’re onboarding, <span className="text-on-dark-accent">in a minute.</span>
            </h1>
            <p className="fade-up mt-[18px] max-w-[560px] text-lg text-on-dark-soft sm:text-[19px]" style={delay(0.16)}>
              {SITE.name} checks a UK company against public Companies House data and the UK sanctions list, and gives you a clear risk summary.
            </p>
            <div className="fade-up mt-[30px] max-w-[640px]" style={delay(0.24)}>
              <SearchBox size="hero" buttonLabel="Check company" tries={TRIES} />
              <RecentSearches />
              <Link href="/waitlist" className="arrow-link mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-on-dark-soft transition-colors hover:text-white">
                Join the waitlist <span aria-hidden="true" className="arrow">→</span>
              </Link>
            </div>
          </div>
          <div className="w-full min-w-0 max-w-[440px] flex-[1_1_360px]" data-hero-preview>
            <ScanCard />
          </div>
        </div>
      </section>

      <div className="mx-auto flex max-w-[1200px] flex-col gap-[72px] px-4 pb-[72px] pt-16 sm:px-8">
        <Benefits />
        <HowItWorks />
        <Bento />
        <ExampleReports />
        <WhatWeCheck />
        <Faq />

        <TellUs />

        <section aria-labelledby="cta-title" className="on-dark relative flex flex-wrap items-center justify-between gap-5 overflow-hidden rounded-3xl bg-midnight p-7 text-white sm:p-10" data-waitlist-band>
          <div aria-hidden="true" className="blue-glow absolute -bottom-[200px] -left-20 size-[420px]" />
          <div className="relative min-w-0 flex-[1_1_420px]">
            <h2 id="cta-title" className="text-[26px] font-bold tracking-[-0.02em] sm:text-3xl">Coming soon: watch a company</h2>
            <p className="mt-1.5 text-on-dark-soft">An email when its owners, directors or status change. Join the waitlist to get it first.</p>
          </div>
          <Link href="/waitlist" className="arrow-link press relative inline-flex min-h-11 items-center gap-2 rounded-xl bg-signal px-[22px] py-3.5 font-semibold text-white hover:bg-signal-hover">
            Join the waitlist <span aria-hidden="true" className="arrow">→</span>
          </Link>
        </section>
      </div>
    </>
  );
}
