import { Building2, FileSearch, Landmark, ShieldCheck, Users } from "lucide-react";
import Link from "next/link";

import { EXAMPLES } from "@/components/examples";
import { SearchBox } from "@/components/SearchBox";
import { DISCLAIMER } from "@/lib/summary";

const STEPS = [
  { Icon: FileSearch, title: "Search", text: "Type a company name or its 8-character company number." },
  { Icon: Users, title: "We check public records", text: "Its status, filings, owners up the chain, directors and their other companies, recent changes, and the UK Sanctions List." },
  { Icon: ShieldCheck, title: "Read the verdict", text: "A risk level, a suggested next step, and the evidence behind every point, in plain English." },
];

const SOURCES = [
  { Icon: Landmark, title: "Companies House", text: "The official UK register: company profiles, officers, persons with significant control and filing history." },
  { Icon: ShieldCheck, title: "UK Sanctions List", text: "The government's official list of sanctioned people and organisations (FCDO), updated regularly." },
];

export default function Home() {
  return (
    <div className="space-y-16 py-6">
      <section aria-labelledby="hero-title" className="animate-in fade-in-0 slide-in-from-bottom-2 duration-500">
        <p className="text-sm font-semibold uppercase tracking-wide text-primary">UK company check</p>
        <h1 id="hero-title" className="mt-2 text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
          Know who you are dealing with
        </h1>
        <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
          Search any UK company and get a clear risk report: who runs it, who owns it, what changed recently, and what to look at more closely.
        </p>
        <div className="mt-8 max-w-3xl"><SearchBox large /></div>
      </section>

      <section aria-labelledby="examples-title">
        <h2 id="examples-title" className="text-lg font-semibold text-foreground">Try an example</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-3">
          {EXAMPLES.map((e) => (
            <li key={e.number}>
              <Link href={`/company/${e.number}`} prefetch={false}
                className="flex h-full items-start gap-3 rounded-xl border bg-card p-4 shadow-xs transition hover:border-primary/40 hover:shadow-sm">
                <Building2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                <span>
                  <span className="block font-medium text-foreground">{e.label}</span>
                  <span className="text-sm text-muted-foreground">{e.number}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="how-title">
        <h2 id="how-title" className="text-2xl font-bold tracking-tight text-foreground">How it works</h2>
        <ol className="mt-6 grid gap-4 sm:grid-cols-3">
          {STEPS.map(({ Icon, title, text }, i) => (
            <li key={title} className="rounded-xl border bg-card p-5">
              <span className="flex items-center gap-3">
                <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-full bg-accent text-accent-foreground">
                  <Icon className="size-5" />
                </span>
                <span className="text-sm font-semibold text-muted-foreground">Step {i + 1}</span>
              </span>
              <p className="mt-3 font-semibold text-foreground">{title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="sources-title">
        <h2 id="sources-title" className="text-2xl font-bold tracking-tight text-foreground">Where the data comes from</h2>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {SOURCES.map(({ Icon, title, text }) => (
            <li key={title} className="flex gap-4 rounded-xl border bg-card p-5">
              <Icon aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-primary" />
              <span>
                <span className="block font-semibold text-foreground">{title}</span>
                <span className="mt-1 block text-sm text-muted-foreground">{text}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-6 rounded-xl bg-muted p-4 text-sm text-foreground">{DISCLAIMER}</p>
      </section>
    </div>
  );
}
