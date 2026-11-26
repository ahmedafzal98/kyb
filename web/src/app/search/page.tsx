import { Suspense } from "react";

import { SearchForm } from "@/components/SearchForm";
import { SearchResults } from "@/components/SearchResults";

export default function SearchPage(props: PageProps<"/search">) {
  return (
    <div>
      <div className="mb-8">
        <SearchForm />
      </div>
      <Suspense fallback={<p role="status" className="text-slate-800">Searching…</p>}>
        <SearchResults searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
