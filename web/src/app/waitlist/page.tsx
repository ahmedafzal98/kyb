import type { Metadata } from "next";
import { Suspense } from "react";

import { Page } from "@/components/Page";
import { WaitlistForm } from "@/components/report/WaitlistForm";
import { SITE } from "@/lib/site";
import { alternates } from "@/lib/seo";
import { PresetWaitlistForm, WAITLIST_PAGE_TITLE } from "@/components/WaitlistPreset";

export const metadata: Metadata = {
  title: `Join the waitlist · ${SITE.name}`,
  description: "Monitoring alerts, bulk checks and API access are coming soon. Join the waitlist and we will tell you when they start.",
  alternates: alternates("/waitlist"),
};

/** The waitlist on its own page, for the home page's "Coming soon" band and the footer. The
 * same form as on a report page. */
export default function WaitlistPage({ searchParams }: PageProps<"/waitlist">) {
  return (
    <Page>
      <div className="mx-auto max-w-2xl">
        <h1 className="text-3xl font-bold tracking-tight">Coming soon: watch a company</h1>
        <p className="mt-2 text-muted-foreground">
          An email when a company&apos;s owners, directors or status change. Join the waitlist to get it first.
        </p>
        <div className="mt-6">
          <Suspense fallback={<WaitlistForm title={WAITLIST_PAGE_TITLE} />}>
            <PresetWaitlistForm searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </Page>
  );
}
