import type { Metadata } from "next";
import { Suspense } from "react";

import { CompanyReport, isRefresh } from "@/components/CompanyReport";
import { LoadingSteps } from "@/components/LoadingSteps";
import { Page } from "@/components/Page";
import { normaliseCompanyNumber } from "@/lib/companyNumber";
import { getReportOnce } from "@/lib/kyb";
import { reportMetadata } from "@/lib/metadata";

export async function generateMetadata(props: PageProps<"/company/[number]">): Promise<Metadata> {
  const number = normaliseCompanyNumber(decodeURIComponent((await props.params).number));
  if (!number) return reportMetadata(null, null);
  const result = await getReportOnce(number, isRefresh((await props.searchParams).refresh));
  return reportMetadata(result.ok ? result.data.company : null, number);
}

export default function CompanyPage(props: PageProps<"/company/[number]">) {
  return (
    <Suspense fallback={<Page><LoadingSteps /></Page>}>
      <CompanyReport params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
