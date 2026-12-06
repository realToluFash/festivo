export type PrintPaper = 'a4' | 'letter';

/** CLDR supplementalData paperSize, type "US-Letter", as the API's Paper holds it. */
const LETTER_COUNTRIES = new Set([
  'BZ',
  'CA',
  'CL',
  'CO',
  'CR',
  'GT',
  'MX',
  'NI',
  'PA',
  'PH',
  'PR',
  'SV',
  'US',
  'VE',
]);

/** The paper usual in the organisation's country (sc-127585): Letter where CLDR says so, A4 for every other code, one it does not know included. */
export function usualPaper(countryCode: string): PrintPaper {
  return LETTER_COUNTRIES.has(countryCode.toUpperCase()) ? 'letter' : 'a4';
}

/** A country's name in the reader's language (CLDR), read case-blind; the code as it was given where CLDR cannot name it. */
export function countryName(countryCode: string, locale: string): string {
  try {
    return (
      new Intl.DisplayNames([locale], { type: 'region', fallback: 'code' }).of(
        countryCode.toUpperCase(),
      ) ?? countryCode
    );
  } catch {
    return countryCode;
  }
}
