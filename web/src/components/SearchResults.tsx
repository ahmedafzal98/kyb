import Link from "next/link";
import { redirect } from "next/navigation";

import { ChevronRight } from "lucide-react";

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
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold tracking-tight text-foreground">
        {items.length ? `Companies matching “${query}”` : `No companies found for “${query}”`}
      </h1>
      {!items.length && (
        <p className="text-muted-foreground">Check the spelling, try fewer words, or search by company number (8 characters, for example 00445790).</p>
      )}
      <ul className="grid gap-3">
        {items.map((c) => (
          <li key={c.company_number}>
            <Link href={`/company/${c.company_number}`} prefetch={false}
              className="group flex items-start justify-between gap-4 rounded-xl border bg-card p-4 shadow-xs transition hover:border-primary/40 hover:shadow-sm">
              <span className="min-w-0">
                <span className="block font-semibold text-foreground group-hover:text-primary">{c.name}</span>
                <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
                  <span>{c.company_number}</span>
                  <span>Created {formatDate(c.created)}</span>
                </span>
                {c.address && <span className="mt-1 block text-sm text-muted-foreground">{c.address}</span>}
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <StatusChip status={c.status} />
                <ChevronRight aria-hidden="true" className="size-5 text-muted-foreground" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
