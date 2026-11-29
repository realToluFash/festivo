export type PrintPaper = 'a4' | 'letter';

/** CLDR's paperSize: the regions where Letter is the usual sheet. */
const LETTER_REGIONS = new Set([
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

export function usualPaper(locale: string): PrintPaper {
  try {
    const region = new Intl.Locale(locale).maximize().region;

    return region != null && LETTER_REGIONS.has(region) ? 'letter' : 'a4';
  } catch {
    return 'a4';
  }
}
