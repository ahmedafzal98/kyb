import Link from "next/link";

import { companyUrl } from "@/lib/format";
import type { OwnershipNode, Report } from "@/lib/types";

interface Trail { title: string; text: string; href: string; external: boolean }

/** Ends where the number is not a confirmed UK company (the engine's company_numbers rule). */
const UNCONFIRMED = ["circular", "not_found", "number_mismatch", "person"];

/** UK companies in the ownership chain, nearest first: each can be checked the same way. */
export function ownerCompanies(root: OwnershipNode, max = 2): { name: string; number: string }[] {
  const found: { name: string; number: string }[] = [];
  const queue = [...root.children];
  while (queue.length && found.length < max) {
    const node = queue.shift()!;
    if (node.company_number && !UNCONFIRMED.includes(node.end ?? "") && node.company_number !== root.company_number
      && !found.some((f) => f.number === node.company_number)) {
      found.push({ name: node.company_name || node.company_number, number: node.company_number });
    }
    queue.push(...node.children);
  }
  return found;
}

/** Where to look next, from this report's own data only: the company's pages on Companies
 * House, and a check of each UK company that owns it. */
export function trailsFor(report: Report): Trail[] {
  const base = companyUrl(report.company.company_number);
  return [
    ...ownerCompanies(report.ownership).map((o) => ({
      title: `Check ${o.name}`, text: "It owns part of this company. Run the same check on it.", href: `/company/${o.number}`, external: false,
    })),
    { title: "Every filing", text: "Accounts, confirmation statements and changes, on Companies House.", href: `${base}/filing-history`, external: true },
    { title: "All officers, past and present", text: "Including directors who have left, on Companies House.", href: `${base}/officers`, external: true },
    { title: "Owners on record", text: "The people with significant control as filed, on Companies House.", href: `${base}/persons-with-significant-control`, external: true },
  ];
}

/** "Keep digging": a Midnight card of next places to look. Not printed. */
export function KeepDigging({ report }: { report: Report }) {
  const card = "press arrow-link flex min-h-11 flex-col gap-0.5 rounded-xl border border-white/12 bg-white/6 px-3.5 py-3 text-on-dark hover:bg-white/10";
  return (
    <section aria-labelledby="dig-title" className="on-dark rounded-[18px] bg-midnight p-5 text-on-dark print:hidden" data-keep-digging>
      <h2 id="dig-title" className="text-base font-semibold">Keep digging</h2>
      <p className="mt-1 text-[13px] text-on-dark-soft">Where to look next, one click away.</p>
      <ul className="mt-3 space-y-2">
        {trailsFor(report).map((t) => {
          const body = (
            <>
              <span className="font-semibold">{t.title} <span className="arrow" aria-hidden="true">→</span></span>
              <span className="text-[13px] text-on-dark-soft">{t.text}</span>
              {t.external && <span className="sr-only"> (opens in a new tab)</span>}
            </>
          );
          return (
            <li key={t.href}>
              {t.external
                ? <a href={t.href} target="_blank" rel="noopener noreferrer" className={card}>{body}</a>
                : <Link href={t.href} className={card}>{body}</Link>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
