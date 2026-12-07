import { SITE } from "@/lib/site";

/** The words on the home page, in one place. Anything that is an illustration (the scan
 * card, the quiz, the tile numbers, the "Example" findings) is about an invented company or
 * says "Example": none of it is presented as a fact about a real company. */

/** An invented name, checked on 29 Nov 2026: no company on the register is called this. */
export const INVENTED_COMPANY = "QUILLMERE TRADING LTD";
export const INVENTED_NOTE = "An invented company, to show how a check unfolds.";

export type Tone = "pass" | "fail";

/** The scan card: the rows tick in one by one, then the risk badge. */
export const SCAN_ROWS: { text: string; tone: Tone }[] = [
  { text: "Active, incorporated 4 years ago", tone: "pass" },
  { text: "Filings up to date", tone: "pass" },
  { text: "Owner: a company in Belize", tone: "fail" },
  { text: "Trail to a real person stops there", tone: "fail" },
  { text: "Directors live in the UK", tone: "pass" },
  { text: "No UK sanctions matches", tone: "pass" },
];
/** Seconds: the first row, the gap between rows, and the badge after the last row. */
export const SCAN_TIMING = { first: 0.4, step: 0.35, badgeAfter: 0.3 };

/** "Try:" chips: each fills the search box with a real search. A chip that fills in a
 * company number also says which company that is (`hint`), as its report shows today. */
export const TRIES = [
  { label: "Tesco PLC", query: "Tesco PLC" },
  { label: "Owned from Belize", query: "SL027245", hint: "A partnership with owners in Belize (SL027245)" },
  { label: "A dissolved company", query: "16630719", hint: "A company struck off the register (16630719)" },
];

export const QUIZ = {
  title: "One of these four facts should worry you. Which one?",
  company: "Quillmere Trading Ltd (an invented company)",
  facts: [
    "Incorporated 4 years ago",
    "Its only owner is a company registered in Belize",
    "Two directors, both living in the UK",
    "Accounts filed on time every year",
  ],
  answer: 1,
  explanation: "Belize is a secrecy jurisdiction: companies there do not publish who owns them, so the trail "
    + "to a real person stops. The other three facts are normal for many healthy companies.",
  /** A real example with owners registered in Belize (see EXAMPLES). */
  seeAlso: { href: "/company/SL027245", text: "See a real report with this pattern" },
  prompt: "Pick one to see the answer. Every report spots this for you.",
};

/** The 24-month strip on the "changes" tile: an illustration, one colour per month. */
export const CHANGE_STRIP: ("none" | "some" | "many")[] = [
  "none", "none", "some", "none", "none", "none", "none", "none", "some", "none", "none", "none",
  "none", "none", "none", "some", "none", "none", "many", "none", "some", "none", "none", "none",
];

/** "What we check": each card's "Example" is an illustration of a finding the engine makes. */
export const CHECKS = [
  { id: "status", title: "Status and filings", text: "Is it active, and are its accounts and confirmation statement on time?",
    example: "Struck off the register by Companies House for not filing.", tone: "high" },
  { id: "owners", title: "Who really owns it", text: "We follow the ownership chain until we reach a real person or a listed company.",
    example: "Owned through 2 UK companies; ends at a company listed on a stock exchange.", tone: "low" },
  { id: "directors", title: "Directors’ history", text: "Their other companies, and patterns often seen with nominee directors.",
    example: "A director has 52 other appointments; 45 of those companies are dissolved.", tone: "medium" },
  { id: "activity", title: "Business activity", text: "Trades that need a licence or are more often used to move criminal money.",
    example: "Lists “Banks” as its activity: check it holds the right licence.", tone: "medium" },
  { id: "changes", title: "Recent changes", text: "New directors, owners, addresses or names in the last 24 months.",
    example: "New owner, new director, new address and a new name, all within a few weeks.", tone: "medium" },
  { id: "sanctions", title: "UK Sanctions List", text: "The company, its previous names, its officers and its owners, checked against the UK sanctions list.",
    example: "A previous name of the company matches a list entry. A person must confirm.", tone: "high" },
] as const;

/** Every answer was checked against the product: the 24-hour cache (SITE.retention), the
 * hand-updated sanctions list (main.py sanctions update), the API log (kyb/api.py) and
 * recent searches (src/lib/recent.ts). */
export const FAQS = [
  { q: "Companies House is free. Why use this?",
    a: "Companies House shows the records. We read them for you: we follow the ownership chain, count a "
      + "director’s closed companies, check the UK Sanctions List and explain what deserves a closer look. "
      + "A report is usually a few seconds; a first report can take up to 10 seconds." },
  { q: "Is a High result a reason to refuse a client?",
    a: "Not on its own. It means look more closely before you decide. Every flag shows the evidence behind "
      + "it, with links to the Companies House records where there are any." },
  { q: "How fresh is the data?",
    a: "Each report is fetched from Companies House when you run it, or comes from our copy of the last "
      + `${SITE.retention.cacheHours} hours; the report says when. Names are checked against our copy of `
      + "the UK Sanctions List, and the report shows the date of that list." },
  { q: "Do you store who I check?",
    a: "We do not know who you are: there are no accounts and no cookies, and IP addresses are never logged. "
      + `Our server log records the company number of each report, for up to ${SITE.retention.serverLogDays} days. `
      + "Your recent searches stay in your own browser, and you can clear them at any time." },
];
