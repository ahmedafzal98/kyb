import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import type { ContentPage } from "../../content";
import { Page } from "./Page";
import { NO_INDEX } from "@/lib/metadata";
import { alternates, openGraph } from "@/lib/seo";
import { SITE } from "@/lib/site";

/** Title, description and indexing for a guide or audience page. A draft is noindex. */
export function contentMetadata(page: ContentPage, path: string): Metadata {
  const title = `${page.title} · ${SITE.name}`;
  return {
    title, description: page.description, alternates: alternates(path),
    openGraph: openGraph(title, page.description, path),
    ...(page.draft ? { robots: NO_INDEX } : {}),
  };
}

/** The frame of a content page. Until the page is written (a draft), it shows its outline. */
export function ContentArticle({ page, kind, children }: { page: ContentPage; kind: string; children?: ReactNode }) {
  return (
    <Page>
      <article className="mx-auto max-w-3xl py-4" data-draft={page.draft || undefined}>
        <p className="text-sm font-semibold uppercase tracking-[0.06em] text-muted-foreground">{kind}</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">{page.title}</h1>
        <p className="mt-3 text-lg text-slate-700">{page.description}</p>
        {page.draft ? (
          <section aria-labelledby="outline-title" className="mt-8 rounded-[18px] border bg-card p-6">
            <p className="text-sm text-muted-foreground">This page is being written.</p>
            <h2 id="outline-title" className="mt-2 text-xl font-semibold">What it will cover</h2>
            <ol className="mt-3 list-decimal space-y-1 pl-5 text-foreground">
              {page.outline.map((item) => <li key={item}>{item}</li>)}
            </ol>
          </section>
        ) : children}
        <p className="mt-10">
          <Link href="/" className="link arrow-link font-semibold">Check a company <span className="arrow" aria-hidden="true">→</span></Link>
        </p>
      </article>
    </Page>
  );
}
