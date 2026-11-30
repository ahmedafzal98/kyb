import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AUDIENCES } from "../../../../content";
import { ContentArticle, contentMetadata } from "@/components/ContentArticle";
import { audiencePath } from "@/lib/seo";

const find = (slug: string) => AUDIENCES.find((a) => a.slug === slug);

export function generateStaticParams() {
  return AUDIENCES.map((a) => ({ audience: a.slug }));
}

export async function generateMetadata(props: PageProps<"/for/[audience]">): Promise<Metadata> {
  const page = find((await props.params).audience);
  return page ? contentMetadata(page, audiencePath(page.slug)) : {};
}

export default async function AudiencePage(props: PageProps<"/for/[audience]">) {
  const page = find((await props.params).audience);
  if (!page) notFound();
  return <ContentArticle page={page} kind="Who it is for" />;
}
