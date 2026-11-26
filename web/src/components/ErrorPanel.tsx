import Link from "next/link";

import type { ApiFailure } from "@/lib/types";

/** A plain-English message for every error the website can meet. */
export function errorText(error: ApiFailure, companyNumber?: string): { title: string; body: string } {
  const wait = error.retryAfter ? `Please try again in ${error.retryAfter} seconds.` : "Please try again shortly.";
  switch (error.code) {
    case "company_not_found":
      return { title: "Company not found", body: `There is no company with number ${companyNumber ?? ""} at Companies House.`.replace("  ", " ") };
    case "invalid_company_number":
      return { title: "That is not a company number", body: "A UK company number has 8 characters: 8 digits, or 2 letters and 6 digits (for example 00445790 or SC123456)." };
    case "visitor_rate_limited":
      return { title: "Too many requests", body: `You have made a lot of requests in the last minute. ${wait}` };
    case "rate_limited":
    case "companies_house_rate_limited":
      return { title: "We are busy", body: `We have reached our limit for requests to Companies House. ${wait}` };
    case "companies_house_error":
      return { title: "Companies House is not responding", body: `We could not get the data from Companies House. ${wait}` };
    default:
      return { title: "Service unavailable", body: `The report service is not available at the moment. ${wait}` };
  }
}

export function ErrorPanel({ error, companyNumber }: { error: ApiFailure; companyNumber?: string }) {
  const { title, body } = errorText(error, companyNumber);
  return (
    <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-6">
      <h2 className="text-xl font-semibold text-red-900">{title}</h2>
      <p className="mt-2 text-red-950">{body}</p>
      <p className="mt-4">
        <Link href="/" className="font-medium text-slate-900 underline">
          Search for another company
        </Link>
      </p>
    </div>
  );
}
