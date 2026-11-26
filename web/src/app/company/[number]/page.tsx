import { Suspense } from "react";

import { CompanyReport } from "@/components/CompanyReport";
import { LoadingSteps } from "@/components/LoadingSteps";

export default function CompanyPage(props: PageProps<"/company/[number]">) {
  return (
    <Suspense fallback={<LoadingSteps />}>
      <CompanyReport params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
