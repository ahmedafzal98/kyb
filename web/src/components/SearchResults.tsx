import Link from "next/link";
import { redirect } from "next/navigation";

import { StatusBadge } from "./Badges";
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
      <h1 className="mb-4 text-2xl font-bold text-slate-900">
        {items.length ? `Companies matching “${query}”` : `No companies found for “${query}”`}
      </h1>
      <ul className="space-y-2">
        {items.map((c) => (
          <li key={c.company_number}>
            <Link
              href={`/company/${c.company_number}`}
              prefetch={false}
              className="block rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-500"
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-900">{c.name}</span>
                <StatusBadge status={c.status} />
              </span>
              <span className="mt-1 block text-sm text-slate-700">
                {c.company_number} · created {formatDate(c.created)}
              </span>
              {c.address && <span className="block text-sm text-slate-700">{c.address}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
