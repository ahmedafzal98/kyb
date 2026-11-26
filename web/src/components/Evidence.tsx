import { COMPANIES_HOUSE, companyUrl, words } from "@/lib/format";
import type { Evidence } from "@/lib/types";

function isChLink(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(COMPANIES_HOUSE);
}

function Value({ value }: { value: unknown }) {
  if (value === null || value === undefined || value === "") return <span className="text-slate-600">not given</span>;
  if (typeof value === "boolean") return <>{value ? "yes" : "no"}</>;
  if (isChLink(value)) {
    return (
      <a href={value} className="underline" target="_blank" rel="noopener noreferrer">
        View the filing on Companies House<span className="sr-only"> (opens in a new tab)</span>
      </a>
    );
  }
  if (Array.isArray(value)) {
    return <>{value.map((v, i) => <span key={i}>{i > 0 && ", "}<Value value={v} /></span>)}</>;
  }
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).filter(([k]) => k !== "links");
    return (
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        {entries.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-slate-600">{words(k)}</dt>
            <dd>
              <Value value={v} />
              {k === "company_number" && typeof v === "string" && (
                <>
                  {" "}
                  <a href={companyUrl(v)} className="underline" target="_blank" rel="noopener noreferrer">
                    Companies House<span className="sr-only"> page for {v} (opens in a new tab)</span>
                  </a>
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
    );
  }
  return <>{String(value)}</>;
}

export function EvidenceList({ evidence }: { evidence: Evidence[] }) {
  if (!evidence.length) return null;
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-sm font-medium text-slate-700">Evidence ({evidence.length})</summary>
      <ul className="mt-2 space-y-2 text-sm">
        {evidence.map((item, i) => (
          <li key={i} className="rounded bg-slate-50 p-2">
            <span className="font-medium text-slate-700">{words(item.field)}: </span>
            <Value value={item.value} />
          </li>
        ))}
      </ul>
    </details>
  );
}
