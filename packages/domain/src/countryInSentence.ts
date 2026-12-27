import { countryChoices } from './regions.ts';

const TAKES_THE = new Set(
  'AE BS CC CD CF CG CK DO FK FO GB GM IM IO KM KY MH MP MV NL PH SB TC TF UM US VG VI'.split(' '),
);

/** A country inside an English sentence: "the United States", "Canada". Other languages keep the bare name, which their copy fits around. */
export function countryInSentence(code: string, locale: string): string {
  const name = countryChoices(locale).find((country) => country.code === code)?.name ?? code;

  return /^en\b/iu.test(locale) && TAKES_THE.has(code) ? `the ${name}` : name;
}
