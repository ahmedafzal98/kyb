import {
  ArrowRight, Building2, Check, CircleCheck, Clock, Landmark, Network, OctagonX, ShieldAlert, ShieldCheck, UserRound,
} from "lucide-react";
import Link from "next/link";

import { EXAMPLES } from "@/components/examples";
import { ReportPreview } from "@/components/home/ReportPreview";
import { Reveal } from "@/components/report/Reveal";
import { RecentSearches } from "@/components/RecentSearches";
import { SearchBox } from "@/components/SearchBox";
import { cn } from "@/lib/utils";

export const HOME_DISCLAIMER =
  "Companies House does not verify what companies file. Reports are not legal or compliance advice: the decision is yours.";

const STEPS = [
  { title: "Search", text: "Type a company name or its 8-character Companies House number." },
  { title: "We check the records", text: "Status, owners, directors, activity, recent changes and sanctions, in about 10 seconds." },
  { title: "Get a clear verdict", text: "Low, Medium or High, a suggested next step, and the evidence behind it." },
];

const CHECKS = [
  { Icon: ShieldCheck, title: "Status and filings", text: "Is it active, and are its accounts and confirmation statement on time?" },
  { Icon: Network, title: "Who owns it", text: "We follow the ownership chain until we reach a real person or a listed company." },
  { Icon: UserRound, title: "Directors’ history", text: "Their other companies, and patterns often seen with nominee directors." },
  { Icon: Building2, title: "Business activity", text: "Trades that need a licence or are more often used to move criminal money." },
  { Icon: Clock, title: "Recent changes", text: "New directors, owners, addresses or names in the last 24 months." },
  { Icon: ShieldAlert, title: "UK Sanctions List", text: "The company, its officers and its owners, checked against the official list." },
];

const SOURCES = [
  { Icon: Landmark, title: "Companies House", text: "Live public register: profile, officers, owners, filings" },
  { Icon: ShieldCheck, title: "UK Sanctions List", text: "Official FCDO list, updated regularly" },
];

const EXAMPLE_STYLE = {
  low: { border: "border-t-low", chip: "bg-low-soft text-low-text", Icon: CircleCheck },
  high: { border: "border-t-high", chip: "bg-high-soft text-high-text", Icon: ShieldAlert },
  stop: { border: "border-t-[#7f1d1d]", chip: "bg-[#7f1d1d] text-white", Icon: OctagonX },
};

function Container({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("mx-auto w-full max-w-[1200px] px-4 sm:px-6", className)}>{children}</div>;
}

export default function Home() {
  return (
    <>
      <section aria-labelledby="hero-title" className="relative z-20 border-b bg-card" data-hero>
        {/* 4: side by side from 1280px, with columns that may shrink; below that the example
            card goes under the search, and phones do not show it */}
        <Container className="grid gap-10 py-12 sm:py-16 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] xl:items-center xl:gap-16">
          <div className="min-w-0 animate-in fade-in-0 slide-in-from-bottom-2 duration-500 fill-mode-both">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-sm font-medium text-accent-foreground">
              <Check aria-hidden="true" className="size-4" /> Free · Companies House + UK Sanctions List
            </p>
            <h1 id="hero-title" className="mt-5 max-w-xl text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
              Know who you are dealing with
            </h1>
            <p className="mt-5 max-w-xl text-lg text-muted-foreground">
              Who runs it, who owns it, what changed recently, and what to look at more closely, in plain English.
            </p>
            <div className="mt-8 max-w-xl">
              <SearchBox size="hero" buttonLabel="Check company" hint="Try a name like “Tesco” or a number like 00445790." />
              <RecentSearches />
            </div>
          </div>
          <div className="hidden w-full max-w-md min-w-0 sm:block xl:max-w-none" data-hero-preview>
            <ReportPreview />
          </div>
        </Container>
      </section>

      <Container className="space-y-16 py-12 sm:py-16">
        <Reveal>
          <section aria-labelledby="examples-title">
            <h2 id="examples-title" className="text-2xl font-bold tracking-tight text-foreground">Or open an example</h2>
            <p className="mt-1 text-muted-foreground">Three real companies that show what each result looks like.</p>
            <ul className="mt-5 grid gap-4 md:grid-cols-3">
              {EXAMPLES.map((e) => {
                const style = EXAMPLE_STYLE[e.level];
                return (
                  <li key={e.number}>
                    <Link href={`/company/${e.number}`} prefetch={false}
                      className={cn("group flex h-full flex-col rounded-xl border border-t-4 bg-card p-5 shadow-xs transition hover:shadow-md", style.border)}>
                      <span className={cn("inline-flex w-fit items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", style.chip)}>
                        <style.Icon aria-hidden="true" className="size-3.5" />{e.chip}
                      </span>
                      <span className="mt-3 font-semibold text-foreground">{e.label}</span>
                      <span className="mt-2 flex-1 text-sm text-muted-foreground">{e.text}</span>
                      <span className="mt-4 flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">{e.number}</span>
                        <span className="inline-flex items-center gap-1 font-semibold text-primary group-hover:underline">
                          Open report <ArrowRight aria-hidden="true" className="size-4" />
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        </Reveal>

        <Reveal>
          <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-6">
            <h2 id="how-title" className="text-2xl font-bold tracking-tight text-foreground">How it works</h2>
            <ol className="mt-5 grid gap-4 md:grid-cols-3">
              {STEPS.map((s, i) => (
                <li key={s.title} className="rounded-xl border bg-card p-5">
                  <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-lg bg-accent font-semibold text-accent-foreground">{i + 1}</span>
                  <p className="mt-4 font-semibold text-foreground"><span className="sr-only">Step {i + 1}: </span>{s.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{s.text}</p>
                </li>
              ))}
            </ol>
          </section>
        </Reveal>

        <Reveal>
          <section id="what-we-check" aria-labelledby="check-title" className="scroll-mt-6">
            <h2 id="check-title" className="text-2xl font-bold tracking-tight text-foreground">What we check</h2>
            <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {CHECKS.map(({ Icon, title, text }) => (
                <li key={title} className="flex gap-4 rounded-xl border bg-card p-5">
                  <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
                    <Icon className="size-5" />
                  </span>
                  <span>
                    <span className="block font-semibold text-foreground">{title}</span>
                    <span className="mt-1 block text-sm text-muted-foreground">{text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </Reveal>

        <Reveal>
          <section id="data-sources" aria-labelledby="sources-title" className="scroll-mt-6 rounded-2xl border bg-card p-6 sm:p-8">
            <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-start">
              <div>
                <h2 id="sources-title" className="text-2xl font-bold tracking-tight text-foreground">Built on official data</h2>
                <p className="mt-2 max-w-md text-muted-foreground">
                  Every report links back to the original records, so you can check the evidence yourself.
                </p>
              </div>
              <ul className="grid gap-3 sm:grid-cols-2 lg:w-[32rem]">
                {SOURCES.map(({ Icon, title, text }) => (
                  <li key={title} className="flex gap-3 rounded-xl bg-muted p-4">
                    <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
                    <span>
                      <span className="block font-semibold text-foreground">{title}</span>
                      <span className="mt-0.5 block text-sm text-muted-foreground">{text}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <p className="mt-6 rounded-xl bg-secondary p-4 text-sm text-foreground">{HOME_DISCLAIMER}</p>
          </section>
        </Reveal>
      </Container>
    </>
  );
}
