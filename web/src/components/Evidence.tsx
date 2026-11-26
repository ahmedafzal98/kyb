import { COMPANIES_HOUSE, companyUrl, words } from "@/lib/format";
import { withDisplayNames } from "@/lib/people";
import type { Evidence } from "@/lib/types";

function isChLink(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(COMPANIES_HOUSE);
}

function isEmpty(value: unknown): boolean {
  return value === null || value === undefined || value === "";
}

type Names = Map<string, string>;

function Value({ value, names }: { value: unknown; names: Names }) {
  if (isEmpty(value)) return <span className="text-slate-600">not given</span>;
  if (typeof value === "boolean") return <>{value ? "yes" : "no"}</>;
  if (isChLink(value)) {
    return (
      <a href={value} className="underline" target="_blank" rel="noopener noreferrer">
        View the filing on Companies House<span className="sr-only"> (opens in a new tab)</span>
      </a>
    );
  }
  if (Array.isArray(value)) {
    return <>{value.map((v, i) => <span key={i}>{i > 0 && ", "}<Value value={v} names={names} /></span>)}</>;
  }
  if (typeof value === "object") return <Fields value={value as Record<string, unknown>} names={names} />;
  const text = String(value);
  // Codes such as "not_available" or "compulsory_strike_off" read as words
  if (/^[a-z]+(_[a-z]+)+$/.test(text)) return <>{words(text)}</>;
  return <>{withDisplayNames(text, names)}</>;
}

/** An object as label/value rows. Every row has a value, so no row looks empty. */
function Fields({ value, names }: { value: Record<string, unknown>; names: Names }) {
  const entries = Object.entries(value).filter(([k]) => k !== "links");
  return (
    <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-3 gap-y-0.5">
      {entries.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-slate-600">{words(k)}</dt>
          <dd>
            <Value value={v} names={names} />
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

/** The evidence items on their own, for a panel that opens and closes elsewhere. */
export function EvidenceItems({ evidence, names = new Map() }: { evidence: Evidence[]; names?: Names }) {
  const items = evidence.filter((e) => !isEmpty(e.value));
  if (!items.length) return null;
  return (
        <ul className="mt-2 space-y-2 text-sm">
          {items.map((item, i) => (
            <li key={i} className="rounded bg-slate-50 p-2">
              {typeof item.value === "object" && item.value !== null && !Array.isArray(item.value) ? (
                // An object is a group of facts: its label is a heading, not an empty line
                <>
                  <p className="mb-1 font-medium text-slate-700">{words(item.field)}</p>
                  <Fields value={item.value as Record<string, unknown>} names={names} />
                </>
              ) : (
                <>
                  <span className="font-medium text-slate-700">{words(item.field)}: </span>
                  <Value value={item.value} names={names} />
                </>
              )}
            </li>
          ))}
        </ul>
  );
}

export function EvidenceList({ evidence, fullReason, names = new Map() }: { evidence: Evidence[]; fullReason?: string; names?: Names }) {
  const items = evidence.filter((e) => !isEmpty(e.value));
  if (!items.length && !fullReason) return null;
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-sm font-medium text-slate-700">
        {fullReason ? "Details and evidence" : `Evidence (${items.length})`}
      </summary>
      {fullReason && <p className="mt-2 text-sm text-slate-900">{withDisplayNames(fullReason, names)}</p>}
      <EvidenceItems evidence={evidence} names={names} />
    </details>
  );
}
