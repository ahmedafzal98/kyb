import { sentenceCase, words } from "./format";

/** Companies House company types in plain English. */
const TYPES: Record<string, string> = {
  ltd: "Private limited company",
  plc: "Public limited company",
  llp: "Limited liability partnership",
  "limited-partnership": "Limited partnership",
  "scottish-partnership": "Scottish qualifying partnership",
  "private-unlimited": "Private unlimited company",
  "private-unlimited-nsc": "Private unlimited company without share capital",
  "private-limited-guarant-nsc": "Private company limited by guarantee",
  "private-limited-guarant-nsc-limited-exemption": "Private company limited by guarantee",
  "private-limited-shares-section-30-exemption": "Private limited company",
  "old-public-company": "Old public company",
  "converted-or-closed": "Converted or closed company",
  "protected-cell-company": "Protected cell company",
  "assurance-company": "Assurance company",
  "oversea-company": "Overseas company",
  "uk-establishment": "UK branch of an overseas company",
  "registered-overseas-entity": "Registered overseas entity",
  eeig: "European economic interest grouping",
  "european-public-limited-liability-company-se": "European public limited company (SE)",
  "icvc-securities": "Investment company with variable capital",
  "icvc-warrant": "Investment company with variable capital",
  "icvc-umbrella": "Investment company with variable capital",
  "investment-company-with-variable-capital": "Investment company with variable capital",
  "registered-society-non-jurisdictional": "Registered society",
  "industrial-and-provident-society": "Industrial and provident society",
  "northern-ireland": "Northern Ireland company",
  "northern-ireland-other": "Other Northern Ireland company",
  "royal-charter": "Royal charter company",
  "unregistered-company": "Unregistered company",
  "charitable-incorporated-organisation": "Charitable incorporated organisation",
  "scottish-charitable-incorporated-organisation": "Scottish charitable incorporated organisation",
  "further-education-or-sixth-form-college-corporation": "Further education or sixth form college corporation",
  other: "Other company type",
};

export function companyTypeName(type: string | null | undefined): string {
  if (!type) return "not available";
  return TYPES[type] ?? sentenceCase(words(type));
}
