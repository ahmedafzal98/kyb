/** Short definitions for terms an analyst may not know. */
export const GLOSSARY = {
  psc: { term: "PSC", text: "A person with significant control: someone who owns or controls more than 25% of a company, or controls it in another way. Companies must list them." },
  sic: { term: "SIC code", text: "A standard code for the kind of business a company does. Companies choose their own codes, and Companies House does not check them." },
  hardStop: { term: "Hard stop", text: "A finding serious enough that the company is High risk whatever its score, such as being dissolved or a strong possible sanctions match." },
  compulsoryStrikeOff: { term: "Compulsory strike-off", text: "Companies House removes a company from the register, usually because it did not file its accounts or confirmation statement." },
  voluntaryStrikeOff: { term: "Voluntary strike-off", text: "The company's directors ask Companies House to close a company that has stopped trading." },
  secrecyJurisdiction: { term: "Secrecy jurisdiction", text: "A country or territory where company ownership is kept private, which makes it hard to find out who is in control." },
  confirmationStatement: { term: "Confirmation statement", text: "A yearly filing in which a company confirms its details at Companies House are up to date." },
  nominee: { term: "Nominee director", text: "A person who is named as a director but acts on someone else's instructions." },
} as const;

export type GlossaryKey = keyof typeof GLOSSARY;
