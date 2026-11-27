"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { StatusChip } from "./StatusChip";
import { looksLikeCompanyNumber } from "@/lib/companyNumber";
import type { SearchResult } from "@/lib/types";
import { cn } from "@/lib/utils";

export const DEBOUNCE_MS = 400;
export const MIN_CHARS = 3;

/** A search form with suggestions. Without JavaScript it is a plain form that goes to
 * /search. Suggestions wait 400 ms after typing stops, need 3 characters, and go through
 * this website's server, which applies the per-visitor limit. */
export function SearchBox({ defaultValue = "", large = false }: { defaultValue?: string; large?: boolean }) {
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState(defaultValue);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [message, setMessage] = useState("");
  const aborter = useRef<AbortController | null>(null);

  const q = query.trim();
  // Suggestions only for names of 3 or more characters (a number goes straight to its report)
  const eligible = q.length >= MIN_CHARS && !looksLikeCompanyNumber(q);

  useEffect(() => {
    if (!eligible) return;
    const timer = setTimeout(async () => {
      aborter.current?.abort();
      const controller = new AbortController();
      aborter.current = controller;
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: controller.signal });
        const body = await response.json();
        if (!response.ok) {
          setResults([]);
          setMessage(response.status === 429 ? "Too many searches for now: press Search to try again later." : "");
          setOpen(response.status === 429);
          return;
        }
        setResults(body.results ?? []);
        setMessage(body.results?.length ? "" : `No companies found for “${q}”`);
        setActive(-1);
        setOpen(true);
      } catch {
        // aborted by newer typing, or offline: the form still works
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [q, eligible]);

  const showList = eligible && open && (results.length > 0 || Boolean(message));

  function go(result: SearchResult) {
    setOpen(false);
    router.push(`/company/${result.company_number}`);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!showList || !results.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => (i + 1) % results.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => (i <= 0 ? results.length - 1 : i - 1)); }
    else if (e.key === "Enter" && active >= 0) { e.preventDefault(); go(results[active]); }
    else if (e.key === "Escape") { setOpen(false); }
  }

  return (
    <form action="/search" method="get" role="search" className="relative flex w-full flex-col gap-2 sm:flex-row">
      <div className="relative flex-1">
        <label htmlFor="q" className="sr-only">Company name or number</label>
        <Search aria-hidden="true" className={cn("pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground", large ? "size-6" : "size-5")} />
        <input
          id="q" name="q" type="search" required minLength={2} maxLength={100}
          value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKeyDown}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Company name or number" autoComplete="off"
          role="combobox" aria-expanded={Boolean(showList)} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          className={cn("w-full rounded-xl border border-input bg-card pl-11 pr-4 text-foreground shadow-xs placeholder:text-muted-foreground",
            large ? "py-4 text-xl" : "py-2.5 text-base")}
        />
        {showList && (
          <ul id={listId} role="listbox" aria-label="Suggested companies"
            className="absolute left-0 right-0 top-full z-40 mt-1 max-h-96 overflow-auto rounded-xl border bg-popover p-1 shadow-lg">
            {message && <li role="option" aria-disabled="true" aria-selected="false" className="px-3 py-2 text-sm text-muted-foreground">{message}</li>}
            {results.map((r, i) => (
              <li key={r.company_number} id={`${listId}-${i}`} role="option" aria-selected={i === active}
                onMouseDown={(e) => { e.preventDefault(); go(r); }}
                className={cn("flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2", i === active ? "bg-accent" : "hover:bg-muted")}>
                <span className="min-w-0">
                  <span className="block truncate font-medium text-foreground">{r.name}</span>
                  <span className="block text-xs text-muted-foreground">{r.company_number}</span>
                </span>
                <StatusChip status={r.status} />
              </li>
            ))}
          </ul>
        )}
      </div>
      <button type="submit"
        className={cn("rounded-xl bg-primary px-6 font-semibold text-primary-foreground hover:bg-primary/90", large ? "py-4 text-xl" : "py-2.5")}>
        Search
      </button>
    </form>
  );
}
