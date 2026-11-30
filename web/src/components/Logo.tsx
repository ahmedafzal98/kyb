import { ShieldCheck } from "lucide-react";
import Link from "next/link";

import { SITE } from "@/lib/site";

/** The shield in its Signal Blue square. */
export function LogoMark() {
  return (
    <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-signal text-white">
      <ShieldCheck className="size-5" />
    </span>
  );
}

/** The brand, on the Midnight header band. */
export function Logo({ compactOnPhones = false }: { compactOnPhones?: boolean }) {
  return (
    <Link href="/" className="flex min-h-11 shrink-0 items-center gap-2.5 rounded-lg font-heading text-lg font-bold text-white print:text-black">
      <LogoMark />
      <span className={compactOnPhones ? "sr-only sm:not-sr-only sm:whitespace-nowrap" : "whitespace-nowrap"}>{SITE.name}</span>
    </Link>
  );
}
