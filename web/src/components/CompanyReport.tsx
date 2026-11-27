import { ErrorPanel } from "./ErrorPanel";
import { Page } from "./Page";
import { ReportView } from "./ReportView";
import { normaliseCompanyNumber } from "@/lib/companyNumber";
import { getReportOnce } from "@/lib/kyb";

export function isRefresh(value: string | string[] | undefined): boolean {
  return value === "1" || value === "true";
}

export async function CompanyReport({
  params,
  searchParams,
}: {
  params: Promise<{ number: string }>;
  searchParams: Promise<{ refresh?: string | string[] }>;
}) {
  const raw = decodeURIComponent((await params).number);
  const number = normaliseCompanyNumber(raw);
  if (!number) {
    return (
      <Page>
        <ErrorPanel error={{ ok: false, status: 422, code: "invalid_company_number", message: "", retryAfter: null }} />
      </Page>
    );
  }
  const refresh = (await searchParams).refresh;
  const result = await getReportOnce(number, isRefresh(refresh));
  if (!result.ok) return <Page><ErrorPanel error={result} companyNumber={number} /></Page>;
  return <ReportView report={result.data} />;
}
