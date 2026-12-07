import { Flag, Timer, Users } from "lucide-react";
import Link from "next/link";

import { SITE } from "@/lib/site";

/** Short, plain sentences. No claims about approval, regulation or security. */
const BENEFITS = [
  { icon: Timer, title: "Faster onboarding checks",
    text: "Search by name or company number. A report is usually a few seconds; a first report can take up to 10 seconds." },
  { icon: Flag, title: "Clear risk flags",
    text: "Every flag shows the evidence behind it, so you can decide for yourself." },
  { icon: Users, title: "Built for UK accountants and bookkeepers",
    text: "Made for client onboarding, in plain English you can share." },
];

const STEPS = [
  { title: "Search", text: "Type a company name or number." },
  { title: "We check", text: "We read the Companies House record and the UK sanctions list." },
  { title: "You decide", text: "Get a risk summary with the evidence. The decision stays with you." },
];

export function Benefits() {
  return (
    <section aria-labelledby="benefits-title" className="fade-up">
      <h2 id="benefits-title" className="sr-only">Why {SITE.name}</h2>
      <ul className="grid gap-4 md:grid-cols-3">
        {BENEFITS.map(({ icon: Icon, title, text }) => (
          <li key={title} className="lift rounded-[20px] border border-border bg-white p-6">
            <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-xl bg-tint text-link">
              <Icon className="size-5" />
            </span>
            <h3 className="mt-4 text-lg font-bold">{title}</h3>
            <p className="mt-1.5 text-muted-foreground">{text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function HowItWorks() {
  return (
    <section aria-labelledby="how-title" className="fade-up">
      <p className="text-[13px] font-bold uppercase tracking-[0.06em] text-link">How it works</p>
      <h2 id="how-title" className="mt-1.5 max-w-[680px] text-3xl font-bold leading-tight tracking-[-0.02em] sm:text-4xl">
        Three steps, no sign-up
      </h2>
      <ol className="mt-7 grid gap-4 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex gap-4 rounded-[20px] border border-border bg-white p-6">
            <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-signal font-heading font-bold text-white">{i + 1}</span>
            <div className="min-w-0">
              <h3 className="text-lg font-bold">{s.title}</h3>
              <p className="mt-1 text-muted-foreground">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** A friendly prompt. It opens the visitor's own email, so nothing is sent from the page. */
export function TellUs() {
  return (
    <section aria-labelledby="tell-title" className="rounded-3xl border border-tint-strong bg-tint p-7 sm:p-10" data-feedback-prompt>
      <h2 id="tell-title" className="text-[26px] font-bold tracking-[-0.02em] text-tint-text sm:text-3xl">Tell us what you need</h2>
      <p className="mt-1.5 max-w-[560px] text-tint-text">
        {SITE.name} is new, and we build it with accountants. What would make your onboarding checks easier? We read every message.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <a href={`mailto:${SITE.email}?subject=${encodeURIComponent(`${SITE.name} feedback`)}`}
          className="press inline-flex min-h-11 items-center gap-2 rounded-xl bg-signal px-[22px] py-3 font-semibold text-white transition-colors hover:bg-signal-hover">
          Send us a note
        </a>
        <Link href="/waitlist" className="press inline-flex min-h-11 items-center rounded-xl border border-tint-strong bg-white px-[22px] py-3 font-semibold text-tint-text transition-colors hover:bg-white/70">
          Join the waitlist
        </Link>
      </div>
    </section>
  );
}
