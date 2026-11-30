import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Page } from "@/components/Page";
import { GLOSSARY_PAGES, alternates, glossaryPath, openGraph } from "@/lib/seo";
import { SITE } from "@/lib/site";

/** One page per term, from the definitions the report's "?" popovers use (src/lib/glossary.ts). */
const find = (slug: string) => GLOSSARY_PAGES.find((g) => g.slug === slug);

export function generateStaticParams() {
  return GLOSSARY_PAGES.map((g) => ({ term: g.slug }));
}

export async function generateMetadata(props: PageProps<"/glossary/[term]">): Promise<Metadata> {
  const entry = find((await props.params).term);
  if (!entry) return {};
  const title = `${entry.term}: what it means · ${SITE.name}`;
  return { title, description: entry.text, alternates: alternates(glossaryPath(entry.slug)),
    openGraph: openGraph(title, entry.text, glossaryPath(entry.slug)) };
}

export default async function GlossaryPage(props: PageProps<"/glossary/[term]">) {
  const entry = find((await props.params).term);
  if (!entry) notFound();
  return (
    <Page>
      <article className="mx-auto max-w-3xl py-4">
        <p className="text-sm font-semibold uppercase tracking-[0.06em] text-muted-foreground">Glossary</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">{entry.term}</h1>
        <p className="mt-4 text-lg leading-relaxed text-foreground">{entry.text}</p>
        <p className="mt-4 text-muted-foreground">Our reports explain this term wherever it appears.</p>
        <p className="mt-8">
          <Link href="/" className="link arrow-link font-semibold">Check a company <span className="arrow" aria-hidden="true">→</span></Link>
        </p>
        <nav aria-labelledby="other-terms" className="mt-12 border-t pt-6">
          <h2 id="other-terms" className="text-lg font-semibold">Other terms</h2>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
            {GLOSSARY_PAGES.filter((g) => g.slug !== entry.slug).map((g) => (
              <li key={g.slug}><Link href={glossaryPath(g.slug)} className="link inline-flex min-h-11 items-center font-semibold">{g.term}</Link></li>
            ))}
          </ul>
        </nav>
      </article>
    </Page>
  );
}
