import type { Metadata } from "next";
import { Suspense } from "react";

import { Page } from "@/components/Page";
import { SearchSkeleton } from "@/components/Skeletons";
import { SearchResults } from "@/components/SearchResults";
import { NO_INDEX } from "@/lib/metadata";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: `Search · ${SITE.name}`, robots: NO_INDEX };

/** The search field is in the top bar on this page. */
export default function SearchPage(props: PageProps<"/search">) {
  return (
    <Page>
      <Suspense fallback={<SearchSkeleton />}>
        <SearchResults searchParams={props.searchParams} />
      </Suspense>
    </Page>
  );
}
