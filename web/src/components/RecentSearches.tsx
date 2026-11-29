"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";

import { clearRecent, parseRecent, readRaw, rememberCompany, subscribeRecent } from "@/lib/recent";

/** Records a company the visitor opened. Renders nothing. */
export function RememberCompany({ name, number }: { name: string; number: string }) {
  useEffect(() => { rememberCompany({ name, number }); }, [name, number]);
  return null;
}

/** The last five companies opened in this browser, under the home search box (on Midnight). Nothing is
 * shown on the server or when the list is empty. */
export function RecentSearches() {
  // The raw string is the snapshot, so it compares equal until the list really changes
  const raw = useSyncExternalStore(subscribeRecent, readRaw, () => "[]");
  const recent = parseRecent(raw);
  if (!recent.length) return null;
  return (
    <section aria-labelledby="recent-title" className="mt-5 text-[13px]">
      <div className="flex items-center gap-2">
        <h2 id="recent-title" className="font-sans text-[13px] font-medium text-on-dark-muted">Recent searches</h2>
        <button type="button" onClick={clearRecent} className="link min-h-11 px-1 font-semibold">
          Clear<span className="sr-only"> recent searches</span>
        </button>
      </div>
      <ul className="flex flex-wrap gap-2">
        {recent.map((c) => (
          <li key={c.number}>
            <Link href={`/company/${c.number}`}
              className="press inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-white/12 bg-white/6 px-3 text-white transition-colors hover:bg-white/12">
              <span className="font-semibold">{c.name}</span>
              <span className="text-on-dark-muted">{c.number}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
