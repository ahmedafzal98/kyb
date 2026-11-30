"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";

import { useBotCheck } from "@/components/BotCheck";
import { Button } from "@/components/ui/button";
import type { BotFields } from "@/lib/botCheck";
import { cn } from "@/lib/utils";
import { MAX_COMMENT, PURPOSES, type FeedbackAnswer } from "@/lib/feedback";

interface Context { companyType: string | null; riskLevel: string }

/** Sends one answer to this website's server. Never throws: feedback must not break the page. */
export async function postFeedback(answer: FeedbackAnswer, bot?: BotFields): Promise<boolean> {
  try {
    const response = await fetch("/api/feedback", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...answer, ...bot }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

function context({ companyType, riskLevel }: Context) {
  return { company_type: companyType, risk_level: riskLevel };
}

const BOX = "rounded-[18px] border bg-card p-5 text-sm";

/** "Why are you checking this company?": optional, one click, then thanks. */
export function PurposeQuestion(props: Context) {
  const [done, setDone] = useState(false);
  const bot = useBotCheck();
  if (done) return <p role="status" className={BOX}>Thank you for telling us.</p>;
  return (
    <section aria-labelledby="purpose-title" className={`relative ${BOX}`}>
      {bot.honeypot}
      <h2 id="purpose-title" className="font-semibold text-foreground">Why are you checking this company?</h2>
      <p className="mt-1 text-muted-foreground">Optional. One click helps us improve these reports.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {PURPOSES.map(([value, label]) => (
          <Button key={value} variant="outline" size="lg" className="h-11" onClick={() => {
            setDone(true);
            void postFeedback({ kind: "purpose", answer: value, ...context(props) }, bot.fields());
          }}>{label}</Button>
        ))}
      </div>
    </section>
  );
}

/** "Was this report useful?": Yes or No, then an optional comment. */
export function UsefulQuestion(props: Context) {
  const [answer, setAnswer] = useState<"yes" | "no" | null>(null);
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState(false);
  const bot = useBotCheck();

  if (sent) return <p role="status" className={BOX}>Thank you for your comment.</p>;
  if (!answer) {
    return (
      <section aria-labelledby="useful-title" className={`relative ${BOX}`}>
        {bot.honeypot}
        <h2 id="useful-title" className="font-semibold text-foreground">Was this report useful?</h2>
        <div className="mt-3 flex gap-2">
          {(["yes", "no"] as const).map((value) => (
            <Button key={value} variant="outline" size="lg" className="h-11" onClick={() => {
              setAnswer(value);
              void postFeedback({ kind: "useful", answer: value, ...context(props) }, bot.fields());
            }}>
              {value === "yes" ? <ThumbsUp aria-hidden="true" /> : <ThumbsDown aria-hidden="true" />}
              {value === "yes" ? "Yes" : "No"}
            </Button>
          ))}
        </div>
      </section>
    );
  }
  const text = comment.trim();
  return (
    <section aria-labelledby="useful-title" className={BOX}>
      <h2 id="useful-title" className="font-semibold text-foreground" role="status">Thank you.</h2>
      <form className="relative mt-2" onSubmit={(e) => {
        e.preventDefault();
        if (!text) return;
        setSent(true);
        void postFeedback({ kind: "useful_comment", answer, comment: text, ...context(props) }, bot.fields());
      }}>
        {bot.honeypot}
        <label htmlFor="feedback-comment" className="text-muted-foreground">
          {answer === "yes" ? "Anything we could do better? (optional)" : "What was missing or wrong? (optional)"}
        </label>
        <textarea id="feedback-comment" value={comment} maxLength={MAX_COMMENT} rows={3}
          aria-describedby="feedback-note" onChange={(e) => setComment(e.target.value)}
          className="mt-2 block w-full rounded-lg border bg-background p-2 text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50" />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p id="feedback-note" className="text-xs text-muted-foreground">
            Please don&apos;t include personal details. {comment.length}/{MAX_COMMENT}
          </p>
          <Button type="submit" size="lg" className="h-11" disabled={!text}>Send comment</Button>
        </div>
      </form>
    </section>
  );
}

/** Both questions, at the end of the report. Never printed. */
export function ReportFeedback({ stacked = false, ...props }: Context & { stacked?: boolean }) {
  return (
    <div className={cn("grid items-start gap-4 print:hidden", !stacked && "md:grid-cols-2")} data-feedback>
      <PurposeQuestion {...props} />
      <UsefulQuestion {...props} />
    </div>
  );
}
