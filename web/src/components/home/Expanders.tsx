"use client";

import {
  Building2, ChevronDown, CircleCheck, Clock, Network, OctagonX, ShieldAlert, ShieldCheck, UserRound,
} from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";

import { CHECKS, FAQS } from "./content";
import { EXAMPLES } from "@/components/examples";
import type { CheckStatus } from "@/lib/findings";
import { SITE } from "@/lib/site";
import { cn } from "@/lib/utils";

/** One open item per list, or none: real buttons with aria-expanded and aria-controls. */
function useOpen() {
  const [open, setOpen] = useState<number | null>(null);
  return { isOpen: (i: number) => open === i, toggle: (i: number) => setOpen((o) => (o === i ? null : i)) };
}

function Chevron({ open, className }: { open: boolean; className?: string }) {
  return <ChevronDown aria-hidden="true" className={cn("size-[18px] shrink-0 transition-transform duration-200", open && "rotate-180", className)} />;
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="text-[13px] font-bold uppercase tracking-[0.06em] text-link">{children}</p>;
}

const H2 = "mt-1.5 text-3xl font-bold leading-tight tracking-[-0.02em] sm:text-4xl";

const LEVEL_STYLE = {
  low: { chip: "bg-[#dcfce7] text-low-text", Icon: CircleCheck },
  high: { chip: "bg-[#fee2e2] text-high-text", Icon: ShieldAlert },
  stop: { chip: "bg-stop text-white", Icon: OctagonX },
};

const STATUS_DOT: Record<CheckStatus, string> = { pass: "bg-low", warn: "bg-medium", fail: "bg-high", na: "bg-slate-400" };
const STATUS_WORD: Record<CheckStatus, string> = { pass: "Pass", warn: "Check", fail: "Problem", na: "Not applicable" };

/** "Peek inside a real report": the three examples, each with "Show what we found". */
export function ExampleReports() {
  const { isOpen, toggle } = useOpen();
  const id = useId();
  return (
    <section id="examples" aria-labelledby="examples-title" className="fade-up scroll-mt-6">
      <Eyebrow>Real examples</Eyebrow>
      <h2 id="examples-title" className={H2}>Peek inside a real report</h2>
      <p className="mt-1.5 text-muted-foreground">Three companies, three very different stories.</p>
      <ul className="mt-6 grid items-start gap-4 md:grid-cols-2 lg:grid-cols-3">
        {EXAMPLES.map((e, i) => {
          const style = LEVEL_STYLE[e.level];
          const open = isOpen(i);
          const panel = `${id}-example-${i}`;
          return (
            <li key={e.number} className="lift flex flex-col gap-2.5 rounded-[20px] border border-border bg-white p-[22px]" data-example={e.number}>
              <div className="flex items-center justify-between gap-2">
                <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold", style.chip)}>
                  <style.Icon aria-hidden="true" className="size-3.5" />{e.chip}
                </span>
                <span className="text-[13px] text-muted-foreground">{e.number}</span>
              </div>
              <h3 className="text-xl font-bold">{e.label}</h3>
              <p className="text-sm text-muted-foreground">{e.text}</p>
              <ul aria-label="Tags" className="flex flex-wrap gap-1.5">
                {e.tags.map((t) => <li key={t} className="rounded-lg bg-muted px-2 py-0.5 text-xs font-semibold text-slate-700">{t}</li>)}
              </ul>
              <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => toggle(i)}
                className="press mt-1 flex min-h-11 items-center justify-between gap-2 rounded-xl border border-tint-strong bg-[#f5f8ff] px-3.5 text-sm font-semibold text-tint-text hover:bg-tint">
                <span>{open ? "Hide what we found" : "Show what we found"}<span className="sr-only"> for {e.label.toLowerCase()}</span></span>
                <Chevron open={open} />
              </button>
              <div id={panel} hidden={!open} className="fade-up rounded-xl border border-border bg-[#f8fafd] p-3">
                <ul className="flex flex-col gap-2 text-sm">
                  {e.findings.map((f) => (
                    <li key={f.check} className="flex gap-2">
                      <span aria-hidden="true" className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", STATUS_DOT[f.status])} />
                      <span><span className="sr-only">{STATUS_WORD[f.status]}: </span>
                        <span className="font-semibold">{f.label}:</span> {f.text}</span>
                    </li>
                  ))}
                </ul>
                <Link href={`/company/${e.number}`} prefetch={false} className="arrow-link link mt-2.5 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold">
                  Open the full report <span aria-hidden="true" className="arrow">→</span>
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const CHECK_ICON = { status: ShieldCheck, owners: Network, directors: UserRound, activity: Building2, changes: Clock, sanctions: ShieldAlert };
const TONE = {
  low: "bg-low-soft [&>span]:text-low-text",
  medium: "bg-medium-soft [&>span]:text-medium-text",
  high: "bg-high-soft [&>span]:text-high-text",
};

/** "What we check": six cards, each with an "Example" expander. */
export function WhatWeCheck() {
  const { isOpen, toggle } = useOpen();
  const id = useId();
  return (
    <section id="checks" aria-labelledby="checks-title" className="fade-up scroll-mt-6">
      <Eyebrow>12 checks, one report</Eyebrow>
      <h2 id="checks-title" className={H2}>What we check, and what it catches</h2>
      <ul className="mt-6 grid items-start gap-3 md:grid-cols-2 lg:grid-cols-3">
        {CHECKS.map((c, i) => {
          const Icon = CHECK_ICON[c.id];
          const open = isOpen(i);
          const panel = `${id}-check-${i}`;
          return (
            <li key={c.id} className="lift overflow-hidden rounded-2xl border border-border bg-white">
              <h3 className="font-sans">
                <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => toggle(i)}
                  className="flex min-h-11 w-full items-center gap-3.5 px-[18px] py-4 text-left">
                  <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-tint text-link">
                    <Icon className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{c.title}</span>
                    <span className="block text-sm font-normal text-muted-foreground">{c.text}</span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2.5 py-1.5 text-[13px] font-semibold text-tint-text">
                    {open ? "Hide" : "Example"}<span className="sr-only"> finding</span><Chevron open={open} className="size-4" />
                  </span>
                </button>
              </h3>
              <div id={panel} hidden={!open} className="fade-up px-[18px] pb-4 sm:pl-[72px]">
                <p className={cn("rounded-xl px-3.5 py-3 text-sm", TONE[c.tone])}>
                  <span className="block text-xs font-bold uppercase tracking-[0.04em]">Example finding</span>
                  {c.example}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** "Questions people ask". */
export function Faq() {
  const { isOpen, toggle } = useOpen();
  const id = useId();
  return (
    <section id="faq" aria-labelledby="faq-title" className="fade-up flex scroll-mt-6 flex-wrap gap-8">
      <div className="min-w-0 flex-[1_1_280px]">
        <Eyebrow>Questions</Eyebrow>
        <h2 id="faq-title" className={H2}>Questions people ask</h2>
        <p className="mt-2.5 text-muted-foreground">
          Something else? <a href={`mailto:${SITE.email}`} className="link font-semibold">Write to us</a>.
        </p>
      </div>
      <ul className="flex min-w-0 flex-[999_1_560px] flex-col gap-2.5">
        {FAQS.map((f, i) => {
          const open = isOpen(i);
          const panel = `${id}-faq-${i}`;
          return (
            <li key={f.q} className="rounded-2xl border border-border bg-white">
              <h3 className="font-sans">
                <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => toggle(i)}
                  className="flex min-h-[60px] w-full items-center justify-between gap-3 px-[18px] py-3 text-left text-base font-semibold">
                  <span>{f.q}</span>
                  <span aria-hidden="true" className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-tint text-tint-text">
                    <Chevron open={open} />
                  </span>
                </button>
              </h3>
              <p id={panel} hidden={!open} className="fade-up px-[18px] pb-[18px] text-slate-700">{f.a}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
