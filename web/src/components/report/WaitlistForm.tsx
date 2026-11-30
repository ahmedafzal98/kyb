"use client";

import { useState } from "react";

import { useBotCheck } from "@/components/BotCheck";
import { Button } from "@/components/ui/button";
import { SITE } from "@/lib/site";
import { INTERESTS, MAX_EMAIL, isEmail } from "@/lib/waitlist";

type State = { kind: "idle" | "sending" | "done" } | { kind: "error"; message: string };

const RETRY = "We could not add you just now. Please try again in a minute.";

/** "Want an email if this company's directors, owners or status change?" Only the email,
 * the chosen interest and consent are sent: never the company being viewed. */
export const WAITLIST_TITLE = "Want an email if this company's directors, owners or status change? Join the waitlist.";

export function WaitlistForm({ title = WAITLIST_TITLE, initialInterest = "" }: { title?: string; initialInterest?: string }) {
  const [email, setEmail] = useState("");
  const [interest, setInterest] = useState(initialInterest);
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<State>({ kind: "idle" });
  const bot = useBotCheck();

  if (state.kind === "done") {
    return (
      <p role="status" className="rounded-2xl border bg-card p-5 text-sm shadow-xs sm:p-6 print:hidden">
        Thank you: you are on the waitlist. We will only email you about the option you chose.
      </p>
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isEmail(email)) return setState({ kind: "error", message: "Enter a valid email address." });
    if (!interest) return setState({ kind: "error", message: "Choose what you are interested in." });
    if (!consent) return setState({ kind: "error", message: "Tick the box to agree, so we can email you." });
    setState({ kind: "sending" });
    try {
      const response = await fetch("/api/waitlist", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), interest, consent: true, ...bot.fields() }),
      });
      setState(response.ok ? { kind: "done" } : { kind: "error", message: RETRY });
    } catch {
      setState({ kind: "error", message: RETRY });
    }
  }

  return (
    <section aria-labelledby="waitlist-title" className="min-w-0 rounded-2xl border bg-card p-5 text-sm shadow-xs [overflow-wrap:anywhere] sm:p-6 print:hidden" data-waitlist>
      <h2 id="waitlist-title" className="font-sans font-semibold text-foreground">{title}</h2>
      <form className="relative mt-4 space-y-4" noValidate onSubmit={onSubmit}>
        <div>
          <label htmlFor="waitlist-email" className="font-medium text-foreground">Email address</label>
          <input id="waitlist-email" type="email" autoComplete="email" maxLength={MAX_EMAIL} value={email}
            onChange={(e) => setEmail(e.target.value)} required
            className="mt-1 block w-full max-w-md rounded-lg border bg-background px-3 py-2 text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50" />
        </div>
        <fieldset>
          <legend className="font-medium text-foreground">I am most interested in</legend>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
            {INTERESTS.map(([value, label]) => (
              <label key={value} className="inline-flex min-h-9 items-center gap-2">
                <input type="radio" name="waitlist-interest" value={value} checked={interest === value}
                  onChange={() => setInterest(value)} className="size-4 accent-primary" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required
            className="mt-0.5 size-4 accent-primary" />
          <span>
            I agree that {SITE.name} may email me about this. I can ask to be removed at any time. See the{" "}
            <a href="/privacy" target="_blank" rel="noopener noreferrer" className="link font-semibold">
              privacy policy<span className="sr-only"> (opens in a new tab)</span>
            </a>.
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="lg" disabled={state.kind === "sending"}>
            {state.kind === "sending" ? "Joining…" : "Join the waitlist"}
          </Button>
          {state.kind === "error" && <p role="alert" className="text-sm text-high-text">{state.message}</p>}
        </div>
        {bot.honeypot}
      </form>
    </section>
  );
}
