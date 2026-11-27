"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";

import { clearRecent, parseRecent, readRaw, rememberCompany, subscribeRecent } from "@/lib/recent";

/** Records a company the visitor opened. Renders nothing. */
export function RememberCompany({ name, number }: { name: string; number: string }) {
  useEffect(() => { rememberCompany({ name, number }); }, [name, number]);
  return null;
}

/** The last five companies opened in this browser, under the home search box. Nothing is
 * shown on the server or when the list is empty. */
export function RecentSearches() {
  // The raw string is the snapshot, so it compares equal until the list really changes
  const raw = useSyncExternalStore(subscribeRecent, readRaw, () => "[]");
  const recent = parseRecent(raw);
  if (!recent.length) return null;
  return (
    <section aria-labelledby="recent-title" className="mt-4 text-sm">
      <div className="flex items-center gap-3">
        <h2 id="recent-title" className="font-medium text-muted-foreground">Recent searches</h2>
        <button type="button" onClick={clearRecent}
          className="rounded-md px-1 text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          Clear<span className="sr-only"> recent searches</span>
        </button>
      </div>
      <ul className="mt-2 flex flex-wrap gap-2">
        {recent.map((c) => (
          <li key={c.number}>
            <Link href={`/company/${c.number}`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border bg-background px-3 hover:bg-muted">
              <span className="font-medium text-foreground">{c.name}</span>
              <span className="text-muted-foreground">{c.number}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
