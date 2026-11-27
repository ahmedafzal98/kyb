/** The example companies on the home page. Descriptions are worded carefully: they
 * describe public records, which can change. */
export const EXAMPLES = [
  { number: "00445790", label: "A large listed company", level: "low" as const, chip: "Low risk",
    text: "Clean record; ownership ends at the stock market." },
  { number: "SL027245", label: "Owners in a secrecy jurisdiction", level: "high" as const, chip: "High risk",
    text: "Two owners in Belize, an overdue filing, and post returned." },
  { number: "16630719", label: "A dissolved company", level: "stop" as const, chip: "Hard stop",
    text: "Struck off the register by Companies House." },
];
