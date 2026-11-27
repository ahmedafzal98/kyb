import { Suspense } from "react";

import { SearchBox } from "@/components/SearchBox";
import { SearchSkeleton } from "@/components/Skeletons";
import { SearchResults } from "@/components/SearchResults";

export default function SearchPage(props: PageProps<"/search">) {
  return (
    <div>
      <div className="mb-8">
        <SearchBox />
      </div>
      <Suspense fallback={<SearchSkeleton />}>
        <SearchResults searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
