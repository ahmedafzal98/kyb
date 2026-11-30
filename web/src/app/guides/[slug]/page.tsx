import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { GUIDES } from "../../../../content";
import { ContentArticle, contentMetadata } from "@/components/ContentArticle";
import { guidePath } from "@/lib/seo";

const find = (slug: string) => GUIDES.find((g) => g.slug === slug);

export function generateStaticParams() {
  return GUIDES.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata(props: PageProps<"/guides/[slug]">): Promise<Metadata> {
  const guide = find((await props.params).slug);
  return guide ? contentMetadata(guide, guidePath(guide.slug)) : {};
}

export default async function GuidePage(props: PageProps<"/guides/[slug]">) {
  const guide = find((await props.params).slug);
  if (!guide) notFound();
  return <ContentArticle page={guide} kind="Guide" />;
}
