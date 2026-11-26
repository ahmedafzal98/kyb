import type { Level } from "@/lib/types";
import { words } from "@/lib/format";

const RISK_STYLE: Record<Level, string> = {
  Low: "bg-green-700 text-white",
  Medium: "bg-amber-300 text-amber-950",
  High: "bg-red-700 text-white",
};

export function RiskBadge({ level }: { level: Level }) {
  return (
    <span className={`inline-block rounded-lg px-4 py-2 text-2xl font-bold ${RISK_STYLE[level]}`}>
      {level} risk
    </span>
  );
}

export function StatusBadge({ status }: { status: string | null }) {
  const active = status === "active";
  const label = status ? words(status) : "status unknown";
  return (
    <span
      className={`inline-block rounded-full px-3 py-0.5 text-sm font-medium capitalize ${
        active ? "bg-green-100 text-green-900" : "bg-slate-200 text-slate-900"
      }`}
    >
      {label}
    </span>
  );
}
