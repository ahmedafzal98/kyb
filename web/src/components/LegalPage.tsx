import type { ReactNode } from "react";

import { Page } from "./Page";
import { formatDate } from "@/lib/format";
import { SITE } from "@/lib/site";

/** The frame of /terms and /privacy: a title, "Last updated" at the top, then sections. */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Page>
      <article className="mx-auto max-w-3xl">
        <h1 className="text-3xl font-bold tracking-tight text-foreground">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground" data-last-updated>
          Last updated {formatDate(SITE.legalUpdated)}
        </p>
        <div className="mt-8 space-y-8 leading-relaxed text-foreground [&_a]:text-primary [&_a]:underline [&_li]:mt-1 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
          {children}
        </div>
      </article>
    </Page>
  );
}

export function LegalSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="text-xl font-semibold tracking-tight">{title}</h2>
      <div className="mt-2 space-y-3">{children}</div>
    </section>
  );
}

export function ContactEmail() {
  return <a href={`mailto:${SITE.email}`}>{SITE.email}</a>;
}
