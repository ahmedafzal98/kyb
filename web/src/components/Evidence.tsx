import { Expander } from "./Expander";
import { evidenceLines, isSanctionsFlag } from "@/lib/evidenceText";
import { withDisplayNames } from "@/lib/people";
import type { Flag, Report } from "@/lib/types";

type Names = Map<string, string>;

function ExternalLink({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} className="underline" target="_blank" rel="noopener noreferrer">
      {label}<span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/** The evidence as plain sentences. Sanctions flags point to the sanctions section,
 * where every match is shown in full. */
export function EvidenceItems({ flag, company, names = new Map() }: { flag: Flag; company?: Report["company"]; names?: Names }) {
  if (isSanctionsFlag(flag)) {
    return (
      <p className="mt-2 text-sm">
        <a href="#sanctions" className="font-medium text-primary underline">See the sanctions matches</a>
      </p>
    );
  }
  const lines = evidenceLines(flag, company);
  if (!lines.length) return null;
  return (
    <ul className="mt-2 space-y-2 text-sm">
      {lines.map((line, i) => (
        <li key={i} className="rounded bg-slate-50 p-2 text-foreground">
          {withDisplayNames(line.text, names)}
          {line.link && <>{" "}<ExternalLink href={line.link.href} label={line.link.label} /></>}
        </li>
      ))}
    </ul>
  );
}

/** A flag's reason and evidence behind the shared expander. */
export function EvidenceList({ flag, company, fullReason, names = new Map() }: {
  flag: Flag; company?: Report["company"]; fullReason?: string; names?: Names;
}) {
  const count = isSanctionsFlag(flag) ? 0 : evidenceLines(flag, company).length;
  if (!count && !fullReason && !isSanctionsFlag(flag)) return null;
  return (
    <Expander label={fullReason ? "details and evidence" : `the evidence (${count})`} className="mt-2">
      {fullReason && <p className="text-sm text-slate-900">{withDisplayNames(fullReason, names)}</p>}
      <EvidenceItems flag={flag} company={company} names={names} />
    </Expander>
  );
}
