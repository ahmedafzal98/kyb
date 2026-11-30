import type { Business, Flag, Report } from "@/lib/types";

import CASES from "./fixtures/business_cases.json";

/** "What this company does" for each kind of profile, made by the engine (scripts/make_web_fixtures.py). */
export const BUSINESS = CASES as Record<string, Business>;

const base: Report = {
  business: BUSINESS.normal,
  risk: { level: "Low", score: 0, explanation: "Low risk: the company is 78 years old, its filings are up to date, and its ownership ends at a listed company." },
  company: {
    company_number: "00445790", company_name: "TESCO PLC", company_status: "active", type: "plc",
    date_of_creation: "1947-11-27", age_months: 948,
    registered_office_address: "Tesco House, Shire Park, Kestrel Way, Welwyn Garden City, AL7 1GA, United Kingdom",
    sic_descriptions: [{ code: "47110", description: "Retail sale in non-specialised stores" }],
    accounts: { overdue: false, next_due: "2027-08-26", last_made_up_to: "2026-02-28" },
    confirmation_statement: { overdue: false, next_due: "2027-07-02" },
    previous_company_names: [{ name: "TESCO STORES (HOLDINGS) LIMITED", effective_from: "1947-11-27", ceased_on: "1981-12-14" }],
  },
  active_officers: [{
    name: "EXAMPLE, Alex", role: "director", appointed_on: "2020-10-01", nationality: "British",
    country_of_residence: "United Kingdom", identity_verification: "complete", identity_verification_due_on: null,
    appointments: { total: 2, active: 2, dissolved: 0, other: 0, same_group: 2, short_appointments: 0,
      outside_group: { new_last_12_months: 0, total: 0 } },
  }],
  active_pscs: [],
  psc_statements: [],
  exemptions: [{ type: "psc-exempt-as-trading-on-uk-regulated-market", since: "2018-06-18" }],
  ownership: { company_number: "00445790", company_name: "TESCO PLC", status: "active", depth: 0, control: [],
    end: "exemption", detail: "psc-exempt-as-trading-on-uk-regulated-market", children: [] },
  ownership_summary: "No owners above this company; ends at a listed company (PSC exemption).",
  timeline: { months: 24, capped: false, events: [{ date: "2026-11-01", kind: "director_appointed",
    description: "Director appointed: Example Person", link: "https://find-and-update.company-information.service.gov.uk/company/00445790/filing-history/T1/document?format=pdf&download=0" }] },
  sanctions: { checked: true, names_checked: 14, list_published_on: "2026-11-26", matches: [],
    summary: "No matches among 14 names checked against the UK Sanctions List published on 2026-11-26." },
  red_flags: [],
  limitations: ["Companies House does not verify all the data that companies file."],
  generated_at: "2026-11-27T10:00:00+00:00",
  data_source: { api_requests: 0, cached_responses: 27, oldest_fetched_at: "2026-11-27T09:00:00+00:00", newest_fetched_at: "2026-11-27T09:00:05+00:00" },
};

const flag = (code: string, severity: Flag["severity"], points: number, reason: string, evidence: Flag["evidence"] = []): Flag =>
  ({ code, severity, points, reason, evidence });

export const LOW = base;

export const MEDIUM: Report = {
  ...base,
  risk: { level: "Medium", score: 30, explanation: "Medium risk: an owner is registered in the British Virgin Islands." },
  company: { ...base.company, company_number: "06898471", company_name: "PORTS OF KNIGHTSBRIDGE LIMITED" },
  red_flags: [
    flag("HIGH_RISK_JURISDICTION_PSC", "high", 30, "Elite Mind Group Ltd, an owner of PORTS OF KNIGHTSBRIDGE LIMITED (06898471), is registered in a high-risk or secrecy jurisdiction (British Virgin Islands)",
      [{ field: "ownership", value: { company_number: "06898471", company_name: "PORTS OF KNIGHTSBRIDGE LIMITED", depth: 0, owner_name: "Elite Mind Group Ltd", jurisdiction: "British Virgin Islands" } }]),
    flag("MANY_SIC_CODES", "info", 0, "Company lists 3 SIC codes"),
  ],
  ownership: { ...base.ownership, company_number: "06898471", company_name: "PORTS OF KNIGHTSBRIDGE LIMITED", end: null, detail: null,
    children: [{ company_number: null, company_name: "Elite Mind Group Ltd", status: null, depth: 1, control: ["ownership-of-shares-75-to-100-percent"],
      end: "high_risk_jurisdiction", detail: "British Virgin Islands", children: [] }] },
  ownership_summary: "Owned directly; ends at a company in a high-risk jurisdiction.",
};

export const HIGH_HARD_STOP: Report = {
  ...base,
  risk: { level: "High", score: 15, explanation: "High risk: its status is 'dissolved' and Companies House moved it to its default address." },
  company: { ...base.company, company_number: "16630719", company_name: "ASHRAF ECOMMERCE LTD", company_status: "dissolved" },
  business: BUSINESS.dissolved,
  red_flags: [
    flag("ADDRESS_ISSUE", "medium", 15, "Companies House moved the company to its default address; registered office address is in dispute"),
    flag("NOT_ACTIVE", "hard_stop", 0, "Company status is 'dissolved', not active", [{ field: "company_status", value: "dissolved" }]),
  ],
  sanctions: { ...base.sanctions, matches: [{ result: "possible", who: "a director", subject_name: "Example Name",
    list_name: "Example NAME", list_entry_id: "RUS0001", regime: "The Russia (Sanctions) (EU Exit) Regulations 2019",
    similarity: 91, dob_comparison: "not_available", matched_on: "name" }],
    summary: "1 possible match among 3 names checked against the UK Sanctions List published on 2026-11-26; a person must confirm each one." },
};
