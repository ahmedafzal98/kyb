// The parts of the KYB API report that the website uses.

export type Severity = "hard_stop" | "high" | "medium" | "low" | "info";
export type Level = "Low" | "Medium" | "High";

export interface Evidence {
  field: string;
  value: unknown;
}

export interface Flag {
  code: string;
  severity: Severity;
  points: number;
  reason: string;
  evidence: Evidence[];
}

export interface OwnershipNode {
  company_number: string | null;
  company_name: string | null;
  status: string | null;
  depth: number;
  control: string[];
  end: string | null;
  detail: string | null;
  jurisdiction?: string | null;
  state_owner?: boolean;
  children: OwnershipNode[];
}

export interface Appointments {
  total: number;
  active: number;
  dissolved: number;
  other: number;
  same_group: number;
  short_appointments: number;
  outside_group: { new_last_12_months: number; total: number; active?: number; dissolved?: number; other?: number };
}

export interface BirthDate {
  month: number | null;
  year: number | null;
}

export interface Officer {
  name: string | null;
  officer_id?: string | null;
  date_of_birth?: BirthDate | null;
  role: string | null;
  appointed_on: string | null;
  nationality: string | null;
  country_of_residence: string | null;
  identity_verification: string;
  identity_verification_due_on: string | null;
  appointments: Appointments | null;
}

export interface Psc {
  name: string | null;
  date_of_birth?: BirthDate | null;
  kind: string | null;
  appointed_on: string | null;
  nationality: string | null;
  country_of_residence: string | null;
  natures_of_control: string[];
  state_owner?: boolean;
  identification?: {
    legal_form: string | null;
    legal_authority: string | null;
    country_registered: string | null;
    place_registered: string | null;
    registration_number: string | null;
  } | null;
}

export interface TimelineEvent {
  date: string;
  kind: string;
  description: string;
  link: string;
  /** Set when the same change was filed more than once: shown once, counted once */
  filings?: number;
  links?: string[];
}

export interface SanctionsMatch {
  result: "match" | "possible";
  who: string;
  subject_name: string;
  list_name: string | null;
  list_entry_id: string;
  regime: string | null;
  designated_on?: string | null;
  similarity: number;
  dob_comparison: string;
  matched_on: string;
}

export interface Report {
  risk: { level: Level; score: number; explanation: string };
  company: {
    company_number: string;
    company_name: string;
    company_status: string;
    type: string | null;
    date_of_creation: string | null;
    date_of_cessation?: string | null;
    dissolution?: {
      kind: "voluntary_strike_off" | "compulsory_strike_off" | "after_liquidation" | "statutory_instrument" | "unknown";
      date: string | null;
      description: string;
      link: string;
    } | null;
    age_months: number | null;
    registered_office_address: string;
    sic_descriptions: { code: string; description: string }[];
    accounts: { overdue: boolean; next_due: string | null; last_made_up_to: string | null };
    confirmation_statement: { overdue: boolean; next_due: string | null };
    previous_company_names: { name: string; effective_from: string | null; ceased_on: string | null }[];
  };
  active_officers: Officer[];
  active_pscs: Psc[];
  psc_statements: { statement: string | null }[];
  exemptions: { type: string; since: string | null }[];
  ownership: OwnershipNode;
  ownership_summary: string;
  timeline: { months: number; events: TimelineEvent[]; capped: boolean };
  sanctions: {
    checked: boolean;
    names_checked: number;
    subjects?: { role: string; name: string; kind: "person" | "entity" }[];
    list_published_on: string | null;
    matches: SanctionsMatch[];
    summary: string;
  };
  red_flags: Flag[];
  limitations: string[];
  generated_at: string;
  data_source: {
    api_requests: number;
    cached_responses: number;
    oldest_fetched_at: string | null;
    newest_fetched_at: string | null;
  } | null;
}

export interface SearchResult {
  company_number: string;
  name: string;
  status: string | null;
  created: string | null;
  address: string | null;
}

/** Every error the website can show. Codes from the API, plus our own. */
export interface ApiFailure {
  ok: false;
  status: number;
  code: string;
  message: string;
  retryAfter: number | null;
}

export type ApiResult<T> = { ok: true; data: T } | ApiFailure;
