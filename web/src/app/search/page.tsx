import { Suspense } from "react";

import { Page } from "@/components/Page";
import { SearchSkeleton } from "@/components/Skeletons";
import { SearchResults } from "@/components/SearchResults";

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
