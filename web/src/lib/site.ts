/** Who runs the site and how to reach them, in one place. The terms of use and the privacy
 * policy read everything from here, so change it here only. */
export const SITE = {
  name: "UK Company Check",
  owner: "Ahmed Afzal",
  email: "ahmed.afzal2070@gmail.com",
  /** Shown as "Last updated" on /terms and /privacy. Change it whenever either page changes. */
  legalUpdated: "2026-11-27",
  /** Where the servers and their data are. To be confirmed at deployment. */
  hosting: "the UK or the European Union (to be confirmed when the service goes live)",
  /** How long each kind of data is kept. */
  retention: {
    cacheHours: 24,
    feedbackMonths: 24,
    serverLogDays: 30,
  },
} as const;

/** Covers Companies House data and the UK Sanctions List. */
export const OGL = {
  before: "Contains public sector information licensed under the ",
  link: "Open Government Licence v3.0",
  url: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
};

export const ICO_URL = "https://ico.org.uk/make-a-complaint/";

/** The footer's disclaimer, on every page. */
export const FOOTER_DISCLAIMER =
  "Companies House does not verify what companies file. Not legal or compliance advice: the decision is yours.";
