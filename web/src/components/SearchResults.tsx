import Link from "next/link";
import { redirect } from "next/navigation";

import { ChevronRight, SearchX } from "lucide-react";

import { StatusChip } from "./StatusChip";
import { ErrorPanel } from "./ErrorPanel";
import { looksLikeCompanyNumber, normaliseCompanyNumber } from "@/lib/companyNumber";
import { formatDate } from "@/lib/format";
import { searchCompanies } from "@/lib/kyb";

export async function SearchResults({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const raw = (await searchParams).q;
  const query = (Array.isArray(raw) ? raw[0] : raw ?? "").trim();
  if (looksLikeCompanyNumber(query)) {
    const number = normaliseCompanyNumber(query);
    if (number) redirect(`/company/${number}`);
  }
  if (query.length < 2) {
    return <p className="text-slate-800">Type at least 2 characters of a company name, or a company number.</p>;
  }
  const result = await searchCompanies(query);
  if (!result.ok) return <ErrorPanel error={result} />;
  const items = result.data.results;
  if (!items.length) {
    return (
      <div className="flex flex-col items-center rounded-2xl border bg-card px-6 py-12 text-center">
        <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <SearchX className="size-6" />
        </span>
        <h1 className="mt-4 text-xl font-bold tracking-tight text-foreground">No companies found for “{query}”</h1>
        <p className="mt-2 max-w-md text-muted-foreground">
          Check the spelling, try fewer words, or search by company number: 8 characters, for example 00445790 or SC123456.
        </p>
      </div>
    );
  }
  return (
    <>
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Companies matching “{query}”</h1>
        <p className="text-sm text-muted-foreground">{items.length} {items.length === 1 ? "result" : "results"}</p>
      </div>
      <ul className="grid gap-3">
        {items.map((c) => (
          <li key={c.company_number}>
            <Link href={`/company/${c.company_number}`} prefetch={false}
              className="group flex items-start justify-between gap-4 rounded-xl border bg-card p-4 shadow-xs transition hover:border-primary/40 hover:shadow-md sm:p-5">
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-foreground group-hover:text-primary">{c.name}</span>
                  <StatusChip status={c.status} />
                </span>
                <span className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-muted-foreground">
                  <span>No. {c.company_number}</span>
                  <span>Created {formatDate(c.created)}</span>
                </span>
                {c.address && <span className="mt-1 block text-sm text-muted-foreground">{c.address}</span>}
              </span>
              <ChevronRight aria-hidden="true" className="mt-1 size-5 shrink-0 text-muted-foreground group-hover:text-primary" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
