import { sanctionsListDate } from "@/lib/status";
import { cn } from "@/lib/utils";

/** The pulsing blue dot. Decorative: the words next to it say what it means. */
export function LiveDot({ className, still = false }: { className?: string; still?: boolean }) {
  return <span aria-hidden="true" className={cn("inline-block size-2 shrink-0 rounded-full",
    still ? "bg-on-dark-muted" : "pulse-dot bg-signal", className)} />;
}

/** The hero's pill: "Live Companies House data · Sanctions list updated 26 Nov". Hidden
 * when the list's date is not known. */
export async function HeroPill() {
  const date = await sanctionsListDate();
  if (!date) return null;
  return (
    <p className="fade-up inline-flex items-center gap-2.5 rounded-full border border-white/16 bg-white/8 px-3.5 py-1.5 text-[13px] font-semibold text-[#dce4ff]" data-live-pill>
      <LiveDot />
      Live Companies House data · Sanctions list updated {date}
    </p>
  );
}

/** The footer's status line, with the real list date; without one it says so. */
export async function FooterStatus() {
  const date = await sanctionsListDate();
  return (
    <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/6 px-3 py-1.5 text-[13px]" data-footer-status>
      <LiveDot still={!date} />
      {date ? `Service working · sanctions list from ${date}` : "Sanctions list date not available just now"}
    </p>
  );
}

/** The sanctions tile's badge: "List dated 26 Nov", or nothing when unknown. */
export async function TileListDate() {
  const date = await sanctionsListDate();
  if (!date) return null;
  return (
    <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-white px-2.5 py-1 text-xs font-bold text-tint-text">
      <LiveDot className="size-1.5" />List dated {date}
    </span>
  );
}
