/** A Companies House number: 8 digits, or 2 letters and 6 digits. Short digit-only
 * numbers are padded ("445790" -> "00445790"), as Companies House does. */
export function normaliseCompanyNumber(input: string): string | null {
  const text = input.replace(/[\s.-]/g, "").toUpperCase();
  if (/^\d{1,8}$/.test(text) && Number(text) > 0) return text.padStart(8, "0");
  const match = /^([A-Z]{2})(\d{1,6})$/.exec(text);
  if (match) return match[1] + match[2].padStart(6, "0");
  return null;
}

/** True when the input is clearly meant as a number, not a name ("tesco 2" is a name). */
export function looksLikeCompanyNumber(input: string): boolean {
  const text = input.trim();
  return /^\d{6,8}$/.test(text) || /^[A-Za-z]{2}\d{6}$/.test(text);
}
