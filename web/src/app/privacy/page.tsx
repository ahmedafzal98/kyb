// This is a draft and not legal advice. Have it reviewed before the service goes live.
// What it says about logs, cookies and storage was checked against the code: kyb/api.py
// (one JSON line per request, uvicorn access log off), src/lib/rateLimit.ts (IP in memory
// only), src/lib/recent.ts and src/lib/beta.ts (the browser's localStorage). Update it if any of those change.
import type { Metadata } from "next";
import Link from "next/link";

import { ContactEmail, LegalPage, LegalSection } from "@/components/LegalPage";
import { ICO_URL, SITE } from "@/lib/site";
import { alternates } from "@/lib/seo";

export const metadata: Metadata = {
  title: `Privacy policy · ${SITE.name}`,
  description: `What personal data ${SITE.name} keeps, why, and for how long: no accounts, no cookies, and no IP addresses in logs.`,
  alternates: alternates("/privacy"),
};

export default function PrivacyPage() {
  const r = SITE.retention;
  return (
    <LegalPage title="Privacy policy">
      <LegalSection id="who" title="Who we are">
        <p>
          {SITE.name} is run by {SITE.owner}, who decides how the personal data described here is used.
          For anything about your data, email <ContactEmail />.
        </p>
      </LegalSection>

      <LegalSection id="register" title="Directors and owners named in reports">
        <p>
          Reports show what the public Companies House register says about a company&apos;s directors, members
          and owners (people with significant control): their names, month and year of birth, nationality and
          country of residence, their roles and their other appointments. We also check names against the
          UK Sanctions List.
        </p>
        <p>
          We use this data so that people can check who they are dealing with, which is why the register is
          public. Our legal basis is legitimate interests. We keep Companies House responses in a cache, so that
          repeated checks do not ask Companies House again. After {r.cacheHours} hours a cached response is no
          longer used, and it is deleted the next time the cache is updated. We never sell this data.
        </p>
      </LegalSection>

      <LegalSection id="feedback" title="Feedback answers">
        <p>
          If you answer &quot;Why are you checking this company?&quot; or &quot;Was this report useful?&quot;,
          we save your answer, any comment you write, the company type, the risk level and the date. We do not
          save your name, your IP address or which company you looked at. Please do not put personal details in
          a comment. We keep answers for up to {r.feedbackMonths} months.
        </p>
        <p>
          We also email a copy of this to our own mailbox so we can reply. If you ask us to delete your data, we
          delete that copy too.
        </p>
      </LegalSection>

      <LegalSection id="waitlist" title="The waitlist">
        <p>
          If you join the waitlist, we save your email address, the feature you are interested in and the date.
          We do not save which company you were looking at. We use your address only to tell you about the
          feature you chose, and only because you agreed to it. You can ask us to remove it at any time, and
          we will delete it. Otherwise we keep it until that feature launches or we close the waitlist, and never
          for more than {r.waitlistMonths} months.
        </p>
        <p>
          We also email a copy of this to our own mailbox so we can reply. If you ask us to delete your data, we
          delete that copy too.
        </p>
      </LegalSection>

      <LegalSection id="logs" title="Server logs">
        <p>
          The website does not keep a log of visits. To stop overuse, it uses your IP address to count how
          many requests come from your connection in the last minute. That count is held only in the
          server&apos;s memory. It is never written to a file or a log, and it is gone when the server restarts.
        </p>
        <p>
          Our API, which builds the reports, writes one line per request with: the address called (such as
          &quot;report&quot; or &quot;search&quot;), whether it worked, how long it took, the name of the API key
          used, the company number for a report, and how many Companies House requests and cached answers it
          used. If something goes wrong, it records only the kind of error. It does not log IP addresses,
          search text, people&apos;s names, email addresses or feedback comments. We keep these logs for up to{" "}
          {r.serverLogDays} days.
        </p>
      </LegalSection>

      <LegalSection id="recent" title="Recent searches, in your browser only">
        <p>
          The home page shows the last five companies you opened. Their names and numbers are stored only in
          your own browser (its &quot;local storage&quot;) and are never sent to us. To remove them, click
          &quot;Clear&quot; next to Recent searches on the <Link href="/">home page</Link>, or clear this
          site&apos;s data in your browser settings.
        </p>
        <p>
          If you close the &quot;Beta: test version&quot; notice, your browser also remembers that with a single
          yes/no value in the same local storage, so the notice does not come back. It is never sent to us.
        </p>
      </LegalSection>

      <LegalSection id="cookies" title="No cookies, and how we count visits">
        <p>
          We do not set cookies, and we do not use advertising tools. We use Cloudflare Web Analytics, which does
          not use cookies, to see how the website is used. It gives us page views, country, referrer (the site
          you came from) and device type. A company report&apos;s page address includes the company number.
        </p>
        <p>
          To do this, your browser loads a small script from Cloudflare and sends it information about the page
          view, so Cloudflare receives your IP address as part of that connection. We do not store IP addresses
          ourselves. Our fonts are served from our own server.
        </p>
      </LegalSection>

      <LegalSection id="hosting" title="Where your data is kept">
        <p>Our servers and the data on them are in {SITE.hosting}.</p>
        <p>
          We keep daily backups for up to 14 days, so a deleted entry can remain in a backup for up to 14 days
          before it is overwritten.
        </p>
      </LegalSection>

      <LegalSection id="rights" title="Your rights">
        <p>Under UK data protection law (the UK GDPR), you have the right to:</p>
        <ul>
          <li><strong>access</strong>: ask what data we hold about you and get a copy;</li>
          <li><strong>correction</strong>: ask us to correct data that is wrong;</li>
          <li><strong>deletion</strong>: ask us to delete your data;</li>
          <li><strong>objection</strong>: object to how we use your data.</li>
        </ul>
        <p>
          Data in a report comes from Companies House. If it is wrong, it must be corrected at Companies House;
          we can delete our cached copy straight away so that the next report shows the corrected data.
        </p>
        <p>To use any of these rights, email <ContactEmail />. We will reply within one month.</p>
      </LegalSection>

      <LegalSection id="complain" title="Complaints">
        <p>
          If you are unhappy with how we use your data, please tell us first. You also have the right to
          complain to the Information Commissioner&apos;s Office (ICO), the UK data protection regulator:{" "}
          <a href={ICO_URL} target="_blank" rel="noopener noreferrer">ico.org.uk/make-a-complaint</a>.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="Changes to this policy">
        <p>
          We will update this page if what we do with data changes. The date at the top shows when it last
          changed. See also our <Link href="/terms">terms of use</Link>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
