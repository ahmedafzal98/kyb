// This is a draft and not legal advice. Have it reviewed before the service goes live.
import type { Metadata } from "next";
import Link from "next/link";

import { ContactEmail, LegalPage, LegalSection } from "@/components/LegalPage";
import { OGL, SITE } from "@/lib/site";
import { alternates } from "@/lib/seo";

export const metadata: Metadata = {
  title: `Terms of use · ${SITE.name}`,
  description: `The terms of use of ${SITE.name}: what the checks show, what they do not, and the public data they come from.`,
  alternates: alternates("/terms"),
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use">
      <LegalSection id="who" title="Who we are">
        <p>{SITE.name} is run by {SITE.owner}. You can contact us at <ContactEmail />.</p>
        <p>By using this website or its API, you agree to these terms.</p>
      </LegalSection>

      <LegalSection id="data" title="Where the reports come from">
        <p>
          Each report is built from public data: the Companies House register and the UK Sanctions List.
          Companies House does not check most of what companies file, and both sources can be wrong,
          incomplete or out of date. A report shows the data as it was when we fetched it, which can be
          up to {SITE.retention.cacheHours} hours old.
        </p>
      </LegalSection>

      <LegalSection id="advice" title="Not advice: the decision is yours">
        <p>
          A report is information to help you decide what to look at more closely. It is not legal,
          compliance or financial advice, and it is not a full due diligence check. The risk level is our
          summary of what the public data shows, not a judgement about any person or company.
          You decide whether to deal with a company, and you are responsible for that decision and for
          any checks the law requires you to make.
        </p>
      </LegalSection>

      <LegalSection id="sanctions" title="Sanctions results">
        <p>
          A sanctions result is a possible match between a name in the report and a name on the UK
          Sanctions List. Similar names are common. A person must confirm whether the entry is really about
          the same person or company before acting on it.
        </p>
      </LegalSection>

      <LegalSection id="warranty" title="No warranty, and limits to our liability">
        <p>
          The service is provided &quot;as is&quot;. We do our best to keep it accurate and available, but we
          do not promise that it is free of errors or always available.
        </p>
        <p>
          As far as the law allows, we are not liable for any loss that comes from using the service or
          relying on a report, including lost profits, lost business or decisions you make. Nothing in these
          terms limits liability that cannot be limited by law, such as for death or personal injury caused
          by negligence, or for fraud.
        </p>
      </LegalSection>

      <LegalSection id="fair-use" title="Fair use">
        <p>Please use the service for checking the companies you deal with. Do not:</p>
        <ul>
          <li>scrape the website or copy reports automatically;</li>
          <li>download reports in bulk, or try to get around the limits on how many you can make;</li>
          <li>use a report to harass, threaten or embarrass anyone named in it;</li>
          <li>try to break, overload or get unauthorised access to the service.</li>
        </ul>
        <p>We may block access that breaks these rules.</p>
      </LegalSection>

      <LegalSection id="api" title="API keys">
        <p>
          An API key is for you or your organisation only. Keep it secret and do not share it. Each key
          has a limit on how many requests it can make per minute. We may withdraw a key that is shared
          or misused.
        </p>
      </LegalSection>

      <LegalSection id="licence" title="Public sector information">
        <p>
          Reports contain public sector information licensed under the{" "}
          <a href={OGL.url} target="_blank" rel="noopener noreferrer">
            Open Government Licence v3.0
          </a>, from Companies House and the UK Sanctions List.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="Changes to these terms">
        <p>
          We may change these terms. The date at the top shows when they last changed. If you keep using
          the service after a change, the new terms apply. How we handle personal data is in our{" "}
          <Link href="/privacy">privacy policy</Link>.
        </p>
      </LegalSection>

      <LegalSection id="law" title="Law">
        <p>These terms are governed by the law of England and Wales.</p>
      </LegalSection>
    </LegalPage>
  );
}
