import { membersOrDirectors } from "./headlines";
import type { Flag } from "./types";

/** One plain-English line per flag: why an analyst should care. No jargon, no accusation. */
export const WHY_IT_MATTERS: Record<string, string> = {
  NOT_ACTIVE: "A company that is dissolved or in an insolvency process cannot enter into a normal business relationship.",
  STATUS_UNKNOWN: "Without a status we cannot confirm that the company still exists and can trade.",
  YOUNG_COMPANY: "New companies have little history to check, and short-lived companies are sometimes set up to commit fraud.",
  OVERDUE_FILINGS: "Companies must file accounts and a yearly confirmation statement; late filings can mean the company is badly run or no longer trading.",
  ADDRESS_ISSUE: "If post cannot reach the registered office, the company may not be contactable and its records may be out of date.",
  RECENT_NAME_CHANGE: "A recent new name can be harmless, but it can also hide a poor history under the old name.",
  INSOLVENCY_HISTORY: "Past or current insolvency means creditors may not have been paid, which raises the financial risk.",
  MANY_SIC_CODES: "A long list of business activities is common in large groups; it is shown for information only.",
  REGULATED_SIC: "Financial services usually need authorisation from a regulator; check that the company holds it.",
  HIGH_RISK_ACTIVITY: "Some trades, such as gambling, precious metals or used cars, are more often used to move criminal money.",
  CASH_INTENSIVE_ACTIVITY: "Businesses that take a lot of cash are harder to check, because cash leaves less of a trail.",
  NO_PSC_UNEXPLAINED: "Every company must say who controls it, or why it cannot; without this we do not know who is behind it.",
  NON_UK_PSC: "An owner abroad is often normal for international groups, but its records are harder for us to check.",
  HIGH_RISK_JURISDICTION_PSC: "Owners in secrecy or high-risk jurisdictions can make it hard to find the real people in control.",
  OWNER_LIVES_OVERSEAS: "An owner who lives abroad is often normal, but their identity and money are harder for us to check.",
  STATE_OWNER: "A state or government owner is shown for information; check whether the state is subject to sanctions or other restrictions.",
  UK_PSC_NO_NUMBER: "Without a company number we cannot look up the UK owner and follow the ownership further.",
  JURISDICTION_UNCLEAR: "If we cannot tell where an owner is registered, we cannot check it.",
  PSC_NAME_MISMATCH: "The owner's name does not match the company with the number given, so the ownership record may be wrong.",
  PSC_NAME_NEAR_MATCH: "The names are almost the same; this is usually a spelling difference and is shown for information.",
  OWNER_NOT_FOUND: "The owner's company number does not exist at Companies House, so the ownership cannot be confirmed.",
  PARENT_NOT_ACTIVE: "A parent company that is dissolved or insolvent may no longer support or control this company.",
  CIRCULAR_OWNERSHIP: "When ownership loops back on itself, the real person in control can be hidden.",
  OWNERSHIP_DEPTH_LIMIT: "The ownership chain is long, so we stopped following it; the rest needs a manual look.",
  NOMINEE_DIRECTOR_PATTERN: "Many short-lived, mostly dissolved appointments are often seen with nominee directors, who act for someone else.",
  MANY_DIRECTORSHIPS: "A director of many companies may have little time for each, or may be acting for others.",
  MANY_NEW_APPOINTMENTS: "Many new appointments in a short time can point to a director who lends their name to companies.",
  CORPORATE_DIRECTOR: "When a company is an officer, the people actually in charge are one step further away.",
  IDV_INCOMPLETE: "Directors and owners must verify their identity with Companies House; until they do, we cannot rely on who they are.",
  DIRECTOR_LIVES_HIGH_RISK: "A director in a high-risk or secrecy jurisdiction is harder to check and to hold to account, and money can move out of reach.",
  ALL_DIRECTORS_OVERSEAS: "With no director in the UK, the company is harder to contact and to hold to account.",
  RAPID_CHANGES: "Many changes to directors, owners, address or name in a short time can be a sign of a takeover or of hiding something.",
  SANCTIONS_MATCH: "Dealing with someone on the UK Sanctions List can be against the law; a person must confirm whether the entry is really about them.",
  SANCTIONS_POSSIBLE_MATCH: "A similar name is on the UK Sanctions List; a person must check whether it is the same person or company.",
  DIRECTOR_DISQUALIFIED: "A disqualified person must not act as a director or be involved in running a company; a person must check whether the register entry is really about them.",
  DIRECTOR_PREVIOUSLY_DISQUALIFIED: "A past disqualification means a court or the Insolvency Service found serious problems in how they ran a company; a person must check whether it is the same person.",
};


/** The flag's "why it matters" line, worded for LLP members when the flag is about them. */
export function whyItMatters(flag: Flag): string | undefined {
  if (flag.code === "OVERDUE_FILINGS" && flag.severity === "info") {
    return "Accounts are not usually filed while a company is in an insolvency process, so this is shown for information.";
  }
  const text = WHY_IT_MATTERS[flag.code];
  if (!text || membersOrDirectors(flag).one !== "member") return text;
  return text.replace(/\bDirectors\b/g, "Members").replace(/\bdirectors\b/g, "members").replace(/\bdirector\b/g, "member");
}
