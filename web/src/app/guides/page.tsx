import type { Metadata } from "next";
import Link from "next/link";

import { GUIDES } from "../../../content";
import { Page } from "@/components/Page";
import { NO_INDEX } from "@/lib/metadata";
import { alternates, guidePath, published } from "@/lib/seo";
import { SITE } from "@/lib/site";

const guides = published(GUIDES);

export const metadata: Metadata = {
  title: `Guides · ${SITE.name}`,
  description: "Plain-English guides to checking a UK company with public records.",
  alternates: alternates("/guides"),
  // Not indexed until there is a guide to read
  ...(guides.length ? {} : { robots: NO_INDEX }),
};

/** Published guides only; drafts are never listed. */
export default function GuidesPage() {
  return (
    <Page>
      <div className="mx-auto max-w-3xl py-4">
        <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">Guides</h1>
        {guides.length ? (
          <ul className="mt-6 space-y-4">
            {guides.map((g) => (
              <li key={g.slug} className="rounded-[18px] border bg-card p-5">
                <h2 className="text-lg font-semibold"><Link href={guidePath(g.slug)} className="link">{g.title}</Link></h2>
                <p className="mt-1 text-muted-foreground">{g.description}</p>
              </li>
            ))}
          </ul>
        ) : <p className="mt-4 text-lg text-slate-700">Guides are on the way.</p>}
      </div>
    </Page>
  );
}
