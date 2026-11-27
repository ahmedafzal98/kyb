import Link from "next/link";

import { Page } from "@/components/Page";

export default function NotFound() {
  return (
    <Page>
      <h1 className="text-2xl font-bold text-foreground">Page not found</h1>
      <p className="mt-2">
        <Link href="/" className="text-primary underline">Search for a company</Link>
      </p>
    </Page>
  );
}
