"use client";

import { useEffect, useState } from "react";

export const STEPS = [
  "Company profile",
  "Ownership chain",
  "Directors and their other companies",
  "Filing history",
  "UK Sanctions List",
];

/** Shown while the report is built. The steps move on with time to show what the work
 * involves; the report itself arrives in one piece when it is ready. */
export function LoadingSteps() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 1500);
    return () => clearInterval(timer);
  }, []);
  return (
    <div role="status" aria-live="polite" className="rounded-lg border border-slate-200 bg-white p-6">
      <p className="text-lg font-semibold text-slate-900">Building the report…</p>
      <p className="mt-1 text-slate-700">A first report can take 5 to 10 seconds.</p>
      <ol className="mt-4 space-y-2">
        {STEPS.map((label, i) => (
          <li key={label} className={i <= step ? "text-slate-900" : "text-slate-500"}>
            <span aria-hidden="true" className="mr-2 inline-block w-4">
              {i < step ? "✓" : i === step ? "…" : ""}
            </span>
            {label}
            {i === step && <span className="sr-only"> (in progress)</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
