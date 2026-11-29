import type { Metadata } from "next";

import { Page } from "@/components/Page";
import { WaitlistForm } from "@/components/report/WaitlistForm";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: `Join the waitlist · ${SITE.name}` };

/** The waitlist on its own page, for the home page's "Coming soon" band and the footer. The
 * same form as on a report page. */
export default function WaitlistPage() {
  return (
    <Page>
      <div className="mx-auto max-w-2xl">
        <h1 className="text-3xl font-bold tracking-tight">Coming soon: watch a company</h1>
        <p className="mt-2 text-muted-foreground">
          An email when a company&apos;s owners, directors or status change. Join the waitlist to get it first.
        </p>
        <div className="mt-6">
          <WaitlistForm title="Join the waitlist" />
        </div>
      </div>
    </Page>
  );
}
