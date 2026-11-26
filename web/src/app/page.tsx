import Link from "next/link";

import { EXAMPLES } from "@/components/examples";
import { SearchForm } from "@/components/SearchForm";


export default function Home() {
  return (
    <div className="py-8">
      <h1 className="text-4xl font-bold text-slate-900">Check a UK company</h1>
      <p className="mt-3 text-lg text-slate-800">
        Who runs it, who owns it, what changed recently, and what to look at more closely, in plain English.
      </p>
      <div className="mt-8">
        <SearchForm large />
      </div>
      <h2 className="mt-10 text-base font-semibold text-slate-900">Or try an example</h2>
      <ul className="mt-3 flex flex-col gap-3 sm:flex-row">
        {EXAMPLES.map((e) => (
          <li key={e.number}>
            <Link
              href={`/company/${e.number}`}
              prefetch={false}
              className="block rounded-lg border border-slate-300 bg-white px-4 py-3 text-slate-900 hover:border-slate-500"
            >
              <span className="block font-medium">{e.label}</span>
              <span className="text-sm text-slate-700">{e.number}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
