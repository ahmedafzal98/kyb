import { Suspense } from "react";

import { CompanyReport } from "@/components/CompanyReport";
import { LoadingSteps } from "@/components/LoadingSteps";
import { Page } from "@/components/Page";

export default function CompanyPage(props: PageProps<"/company/[number]">) {
  return (
    <Page>
      <Suspense fallback={<LoadingSteps />}>
        <CompanyReport params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </Page>
  );
}
