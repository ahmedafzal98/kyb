"use client";

import Link from "next/link";
import { useState } from "react";

import { QUIZ } from "./content";
import { cn } from "@/lib/utils";

const LETTERS = ["A", "B", "C", "D"];

/** "Spot the red flag": pick a fact, then the answer and why. Nothing is sent anywhere. */
export function Quiz() {
  const [pick, setPick] = useState<number | null>(null);
  const answered = pick !== null;
  const right = pick === QUIZ.answer;
  const letter = LETTERS[QUIZ.answer];

  return (
    <section id="quiz" aria-labelledby="quiz-title"
      className="on-dark scroll-mt-6 rounded-[20px] bg-midnight p-6 text-[#f8fafc] sm:p-[26px] md:col-span-2 lg:row-span-2" data-quiz>
      <p className="text-xs font-bold uppercase tracking-[0.06em] text-on-dark-accent">Try it: spot the red flag</p>
      <h3 id="quiz-title" className="mt-2.5 text-2xl font-bold leading-tight">{QUIZ.title}</h3>
      <p className="mt-1.5 text-sm text-on-dark-soft">{QUIZ.company}</p>
      <ul className="mt-4 flex flex-col gap-2">
        {QUIZ.facts.map((fact, i) => {
          const isAnswer = answered && i === QUIZ.answer;
          const wrongPick = answered && pick === i && !right;
          return (
            <li key={fact}>
              <button type="button" aria-pressed={pick === i} onClick={() => setPick(i)}
                className={cn("press flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-[15px] text-[#f8fafc] transition-colors",
                  isAnswer ? "border-[#4ade80] bg-[rgb(21_128_61/0.35)]"
                    : wrongPick ? "border-[#f87171] bg-[rgb(185_28_28/0.35)]"
                      : "border-white/14 bg-white/6 hover:bg-white/10")}>
                <span aria-hidden="true" className="flex size-[26px] shrink-0 items-center justify-center rounded-lg bg-white/8 text-[13px] font-bold">
                  {LETTERS[i]}
                </span>
                <span className="flex-1"><span className="sr-only">{LETTERS[i]}: </span>{fact}</span>
                {isAnswer && <span className="sr-only"> (the red flag)</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <div aria-live="polite">
        {answered ? (
          <div className={cn("fade-up mt-3.5 rounded-xl p-3.5 text-foreground", right ? "bg-[#dcfce7]" : "bg-[#fef3c7]")} data-quiz-answer>
            <p className="font-bold">{right ? `Right: it’s ${letter}.` : `Close, but it’s ${letter}.`}</p>
            <p className="mt-1 text-sm">{QUIZ.explanation}</p>
            <Link href={QUIZ.seeAlso.href} prefetch={false}
              className="arrow-link mt-2.5 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-tint-text hover:text-foreground">
              {QUIZ.seeAlso.text} <span aria-hidden="true" className="arrow">→</span>
            </Link>
          </div>
        ) : (
          <p className="mt-3.5 text-[13px] text-on-dark-muted">{QUIZ.prompt}</p>
        )}
      </div>
    </section>
  );
}
