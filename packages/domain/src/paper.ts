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
