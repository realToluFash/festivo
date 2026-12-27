/**
 * The languages this product speaks, for the clients.
 *
 * Read from /locales.json at the repository root — the same file the API reads.
 * A set declared separately in three places is three sets that will eventually
 * disagree, quietly, because each one works on its own.
 */
import declaration from '../../../locales.json' with { type: 'json' };

export type LocaleCode = string;

export interface Locale {
  code: LocaleCode;
  name: string;
  nativeName: string;
  dir: 'ltr' | 'rtl';
  plurals?: string;
}

export const LOCALES: readonly Locale[] = declaration.supported as Locale[];
export const DEFAULT_LOCALE: LocaleCode = declaration.default;
export const LOCALE_CODES: readonly LocaleCode[] = LOCALES.map((l) => l.code);

/** A language in its own name, as the guest page's menu names it; null for a code Soirely does not offer. */
export function ownLanguageName(code: string | null): string | null {
  return LOCALES.find((one) => one.code === code)?.nativeName ?? null;
}

export function isSupported(locale: string | null | undefined): boolean {
  return locale != null && LOCALE_CODES.includes(language(locale));
}

/**
 * Narrow anything to a supported locale, or to the default.
 *
 * Accepts the forms a client actually sends — `pt-BR`, `fr_FR`, `EN` — and
 * reduces them to the language, so a Brazilian reader gets Portuguese rather
 * than English. Matching on the exact tag is how that goes wrong.
 *
 * Mirrors SupportedLocales::narrow() on the server deliberately: the same input
 * must produce the same locale on both sides, or a guest sees one language in
 * the app and another in the email about it.
 */
export function narrowLocale(locale: string | null | undefined): LocaleCode {
  if (locale == null) return DEFAULT_LOCALE;
  const lang = language(locale);
  return LOCALE_CODES.includes(lang) ? lang : DEFAULT_LOCALE;
}

/** A region refines the shown language's dates, never replaces it: en-US on an American phone, plain `es` on a Spanish screen, and English with no region is the copy's own en-GB. */
export function formattingLocale(shown: LocaleCode, deviceTag: string | null | undefined): string {
  const alone = shown === 'en' ? 'en-GB' : shown;
  if (deviceTag == null || deviceTag.trim() === '' || language(deviceTag) !== shown) return alone;

  try {
    const tag = Intl.DateTimeFormat.supportedLocalesOf(deviceTag.trim().replace(/_/g, '-'))[0];

    return tag != null && REGION.test(tag) ? tag : alone;
  } catch {
    return alone;
  }
}

const REGION = /^[a-z]{2,3}(-[a-z]{4})?-([a-z]{2}|\d{3})(-|$)/i;

/** The tag a locale's copy is written for, whose plural rule and numbers it follows: `pt` is Portugal's, where 0 is plural and a million is «1 000 000». */
export function pluralLocale(locale: LocaleCode): string {
  return LOCALES.find((l) => l.code === locale)?.plurals ?? locale;
}

/** A number in the copy's own grouping, from the shown language and never the device region: Portuguese writes «1200» on a Brazilian phone too (sc-39398). */
export function numberFormat(
  locale: string | null | undefined,
  options?: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  return new Intl.NumberFormat(pluralLocale(narrowLocale(locale)), options);
}

/** A quantity with its unit's words, which are copy: English writes them as Britain does, «4 secs» and never «4 sec». */
export function unitFormat(
  locale: string | null | undefined,
  options: Intl.NumberFormatOptions & { unit: string },
): Intl.NumberFormat {
  return new Intl.NumberFormat(copyLocale(locale), { ...options, style: 'unit' });
}

/** The tag a sentence of copy is written in, from the shown language and never the device region: English copy is British (docs/i18n/en.md). */
export function copyLocale(locale: string | null | undefined): string {
  const shown = narrowLocale(locale);

  return shown === 'en' ? 'en-GB' : pluralLocale(shown);
}

/** A list in the copy's own punctuation, so no serial comma in English. */
export function listFormat(
  locale: string | null | undefined,
  options: Intl.ListFormatOptions,
): Intl.ListFormat {
  return new Intl.ListFormat(copyLocale(locale), options);
}

interface PluralResolver {
  getRule(code: string, options?: object): unknown;
}

/** i18next reads plural rules from the bare language, so each client routes it through pluralLocale. */
export function followPluralLocales(resolver: PluralResolver): void {
  const rule = resolver.getRule.bind(resolver);
  resolver.getRule = (code, options) => rule(pluralLocale(code), options);
}

interface Formatter {
  addCached(
    name: string,
    format: (lng: string | undefined, options: object) => (value: unknown) => string,
  ): void;
}

/** i18next writes `{{count, number}}` in the bare language, so each client routes it through pluralLocale too (sc-15361). */
export function followNumberLocales(formatter: Formatter): void {
  formatter.addCached('number', (lng, options) => {
    const format = numberFormat(lng, numberOptions(options as Record<string, unknown>));

    return (value) => format.format(value as number);
  });
}

const NUMBER_OPTIONS = [
  'style',
  'currencyDisplay',
  'currencySign',
  'unitDisplay',
  'minimumIntegerDigits',
  'minimumFractionDigits',
  'maximumFractionDigits',
  'minimumSignificantDigits',
  'maximumSignificantDigits',
  'useGrouping',
  'notation',
  'compactDisplay',
  'signDisplay',
  'roundingMode',
  'roundingPriority',
  'roundingIncrement',
  'trailingZeroDisplay',
  'numberingSystem',
] as const;

/** i18next hands the formatter every value of the sentence and its own options too. A `{{unit}}` beside a number became its Intl unit (sc-114679), and Hermes on Android refused the rest, leaving a plural line's count ungrouped (sc-34107), so Intl gets only the options it knows. */
function numberOptions(options: Record<string, unknown>): Intl.NumberFormatOptions {
  const known: Record<string, unknown> = {};
  for (const key of NUMBER_OPTIONS) if (options[key] !== undefined) known[key] = options[key];
  if (known.style === 'unit') known.unit = options.unit;
  if (known.style === 'currency') known.currency = options.currency;

  return known as Intl.NumberFormatOptions;
}

function language(locale: string): string {
  return locale.trim().replace(/_/g, '-').split('-')[0]!.toLowerCase();
}

/** "French · Français": the reader's word, then the language's own, so each is findable in its own words. */
export function languageChoices(
  word: (key: string) => string,
): { code: LocaleCode; name: string }[] {
  return LOCALES.map(({ code, nativeName }) => {
    const name = word(`languageNames.${code}`);

    return { code, name: name === nativeName ? name : `${name} · ${nativeName}` };
  });
}
