import { ShieldCheck } from "lucide-react";
import Link from "next/link";

export function Logo({ compactOnPhones = false }: { compactOnPhones?: boolean }) {
  return (
    <Link href="/" className="flex min-h-11 shrink-0 items-center gap-2.5 rounded-lg font-semibold text-foreground">
      <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <ShieldCheck className="size-5" />
      </span>
      <span className={compactOnPhones ? "sr-only sm:not-sr-only sm:whitespace-nowrap" : "whitespace-nowrap"}>UK Company Check</span>
    </Link>
  );
}
