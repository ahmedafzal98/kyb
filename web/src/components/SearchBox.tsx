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
/** With fewer matching names than this, the list ends with "See all results". */
export const SEE_ALL_BELOW = 3;

/** A search form with suggestions. Without JavaScript it is a plain form that goes to
 * /search. Suggestions wait 400 ms after typing stops, need 3 characters, and go through
 * this website's server, which applies the per-visitor limit. */
export type SearchBoxSize = "hero" | "bar" | "page";

export function SearchBox({ defaultValue = "", size = "page", buttonLabel = "Search", hint }: {
  defaultValue?: string; size?: SearchBoxSize; buttonLabel?: string; hint?: string;
}) {
  const large = size === "hero";
  const bar = size === "bar";
  const inputId = useId();
  const hintId = useId();
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState(defaultValue);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [message, setMessage] = useState("");
  // Suggestions only after the person types: not for words already in the box on page load
  const [typed, setTyped] = useState(false);
  const aborter = useRef<AbortController | null>(null);

  const q = query.trim();
  // Suggestions only for names of 3 or more characters (a number goes straight to its report)
  const eligible = typed && q.length >= MIN_CHARS && !looksLikeCompanyNumber(q);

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
        setMessage(body.results?.length ? "" : `No company names match “${q}”`);
        setActive(-1);
        setOpen(true);
      } catch {
        // aborted by newer typing, or offline: the form still works
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [q, eligible]);

  const showList = eligible && open && (results.length > 0 || Boolean(message));
  // Few names match: offer the full search as the last line (not after a "too many searches" message)
  const seeAll = showList && results.length < SEE_ALL_BELOW && !message.startsWith("Too many");
  const optionCount = results.length + (seeAll ? 1 : 0);
  const searchHref = `/search?q=${encodeURIComponent(q)}`;

  function go(result: SearchResult) {
    setOpen(false);
    router.push(`/company/${result.company_number}`);
  }

  function goSeeAll() {
    setOpen(false);
    router.push(searchHref);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!showList || !optionCount) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => (i + 1) % optionCount); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => (i <= 0 ? optionCount - 1 : i - 1)); }
    else if (e.key === "Enter" && active >= 0) { e.preventDefault(); if (active < results.length) go(results[active]); else goSeeAll(); }
    else if (e.key === "Escape") { setOpen(false); }
  }

  return (
    <form action="/search" method="get" role="search" aria-label={bar ? "Search companies" : undefined}
      className={cn("relative flex w-full gap-2", large ? "flex-col sm:flex-row sm:flex-wrap" : "flex-row")}>
      <div className="relative min-w-0 flex-1">
        <label htmlFor={inputId} className="sr-only">Company name or number</label>
        <Search aria-hidden="true" className={cn("pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted-foreground",
          large ? "left-4 size-5" : "left-3 size-4")} />
        <input
          id={inputId} name="q" type="search" required minLength={2} maxLength={100}
          aria-describedby={hint ? hintId : undefined}
          value={query} onChange={(e) => { setQuery(e.target.value); setTyped(true); }} onKeyDown={onKeyDown}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder={bar ? "Search a company name or number" : "Company name or number"} autoComplete="off"
          role="combobox" aria-expanded={Boolean(showList)} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          className={cn("w-full rounded-xl border border-input bg-card text-foreground shadow-xs placeholder:text-muted-foreground",
            large ? "h-14 pl-12 pr-4 text-lg" : bar ? "h-11 pl-10 pr-3 text-sm" : "h-12 pl-11 pr-4 text-base")}
        />
        {showList && (
          <ul id={listId} role="listbox" aria-label="Suggested companies"
            className="absolute left-0 right-0 top-full z-50 mt-1 max-h-[29.5rem] overflow-auto rounded-xl border border-border bg-white p-1 shadow-xl ring-1 ring-black/5">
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
            {seeAll && (
              <li id={`${listId}-${results.length}`} role="option" aria-selected={active === results.length} data-see-all
                onMouseDown={(e) => { e.preventDefault(); goSeeAll(); }}
                className={cn("cursor-pointer rounded-lg border-t px-3 py-2.5 text-sm font-medium text-primary",
                  active === results.length ? "bg-accent" : "hover:bg-muted")}>
                See all results for ‘{q}’
              </li>
            )}
          </ul>
        )}
      </div>
      {/* The label never wraps, at any width */}
      <button type="submit"
        className={cn("shrink-0 whitespace-nowrap rounded-xl font-semibold",
          large ? "h-14 bg-primary px-7 text-lg text-primary-foreground hover:bg-primary/90"
            : bar ? "h-11 bg-foreground px-4 text-sm text-background hover:bg-foreground/90"
              : "h-12 bg-primary px-6 text-primary-foreground hover:bg-primary/90")}>
        {buttonLabel}
      </button>
      {/* In the normal flow, on its own line: whatever comes next sits below it */}
      {hint && <p id={hintId} className="basis-full text-sm text-muted-foreground" data-search-hint>{hint}</p>}
    </form>
  );
}
