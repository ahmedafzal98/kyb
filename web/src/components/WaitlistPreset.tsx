import { WaitlistForm } from "@/components/report/WaitlistForm";
import { presetInterest } from "@/lib/waitlist";

export const WAITLIST_PAGE_TITLE = "Join the waitlist";

/** The waitlist form with a choice already made by the link (/waitlist?interest=api), read
 * at request time. An unknown choice is ignored. */
export async function PresetWaitlistForm({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { interest } = await searchParams;
  return <WaitlistForm title={WAITLIST_PAGE_TITLE} initialInterest={presetInterest(interest)} />;
}
