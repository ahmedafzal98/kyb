import { Briefcase } from "lucide-react";

import { Expander } from "@/components/Expander";
import type { Business } from "@/lib/types";

/** "What this company does": the company's own description, in plain English, at the top of
 * the report. Theme colours only: it is information, not a risk finding. Printed in full. */
export function BusinessCard({ business }: { business: Business }) {
  return (
    <section id="business" aria-labelledby="business-title" data-business
      className="fade-up rounded-[18px] border bg-card px-4 py-3.5 sm:px-5 sm:py-4 print:rounded-none print:border-0 print:p-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="business-title" className="text-xl font-semibold tracking-tight text-foreground">What this company does</h2>
        {business.sector && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-tint px-2.5 py-0.5 text-xs font-semibold text-tint-text" data-sector>
            <Briefcase aria-hidden="true" className="size-3.5" />
            <span className="sr-only">Sector: </span>{business.sector}
          </span>
        )}
      </div>
      <p className="mt-2 max-w-[72ch] text-base leading-relaxed text-foreground" data-business-sentence>{business.sentence}</p>
      <p className="mt-1 text-xs text-muted-foreground">{business.source_note}</p>
      {business.sic.length > 0 && (
        <Expander label="the business codes" className="mt-2.5" contentClassName="mt-3">
          <ul className="space-y-2" aria-label="Business (SIC) codes, the main one first">
            {business.sic.map((s, i) => (
              <li key={s.code} className="rounded-xl border bg-[#f8fafd] px-3.5 py-2.5 text-sm print:break-inside-avoid">
                <p className="text-foreground">
                  <span className="font-mono font-semibold">{s.code}</span>
                  {i === 0 && business.sic.length > 1 && <span className="ml-2 text-xs font-semibold text-tint-text">Main</span>}
                  {s.plain && <span className="ml-2">{s.plain}</span>}
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  Official description: {s.official ?? "not a code Companies House lists"}
                </p>
              </li>
            ))}
          </ul>
        </Expander>
      )}
    </section>
  );
}
