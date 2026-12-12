/** ISO 3166-1 alpha-2: every code the API's `Regions::isCountry()` accepts. */
export const COUNTRY_CODES: readonly string[] = [
  'AD',
  'AE',
  'AF',
  'AG',
  'AI',
  'AL',
  'AM',
  'AO',
  'AQ',
  'AR',
  'AS',
  'AT',
  'AU',
  'AW',
  'AX',
  'AZ',
  'BA',
  'BB',
  'BD',
  'BE',
  'BF',
  'BG',
  'BH',
  'BI',
  'BJ',
  'BL',
  'BM',
  'BN',
  'BO',
  'BQ',
  'BR',
  'BS',
  'BT',
  'BV',
  'BW',
  'BY',
  'BZ',
  'CA',
  'CC',
  'CD',
  'CF',
  'CG',
  'CH',
  'CI',
  'CK',
  'CL',
  'CM',
  'CN',
  'CO',
  'CR',
  'CU',
  'CV',
  'CW',
  'CX',
  'CY',
  'CZ',
  'DE',
  'DJ',
  'DK',
  'DM',
  'DO',
  'DZ',
  'EC',
  'EE',
  'EG',
  'EH',
  'ER',
  'ES',
  'ET',
  'FI',
  'FJ',
  'FK',
  'FM',
  'FO',
  'FR',
  'GA',
  'GB',
  'GD',
  'GE',
  'GF',
  'GG',
  'GH',
  'GI',
  'GL',
  'GM',
  'GN',
  'GP',
  'GQ',
  'GR',
  'GS',
  'GT',
  'GU',
  'GW',
  'GY',
  'HK',
  'HM',
  'HN',
  'HR',
  'HT',
  'HU',
  'ID',
  'IE',
  'IL',
  'IM',
  'IN',
  'IO',
  'IQ',
  'IR',
  'IS',
  'IT',
  'JE',
  'JM',
  'JO',
  'JP',
  'KE',
  'KG',
  'KH',
  'KI',
  'KM',
  'KN',
  'KP',
  'KR',
  'KW',
  'KY',
  'KZ',
  'LA',
  'LB',
  'LC',
  'LI',
  'LK',
  'LR',
  'LS',
  'LT',
  'LU',
  'LV',
  'LY',
  'MA',
  'MC',
  'MD',
  'ME',
  'MF',
  'MG',
  'MH',
  'MK',
  'ML',
  'MM',
  'MN',
  'MO',
  'MP',
  'MQ',
  'MR',
  'MS',
  'MT',
  'MU',
  'MV',
  'MW',
  'MX',
  'MY',
  'MZ',
  'NA',
  'NC',
  'NE',
  'NF',
  'NG',
  'NI',
  'NL',
  'NO',
  'NP',
  'NR',
  'NU',
  'NZ',
  'OM',
  'PA',
  'PE',
  'PF',
  'PG',
  'PH',
  'PK',
  'PL',
  'PM',
  'PN',
  'PR',
  'PS',
  'PT',
  'PW',
  'PY',
  'QA',
  'RE',
  'RO',
  'RS',
  'RU',
  'RW',
  'SA',
  'SB',
  'SC',
  'SD',
  'SE',
  'SG',
  'SH',
  'SI',
  'SJ',
  'SK',
  'SL',
  'SM',
  'SN',
  'SO',
  'SR',
  'SS',
  'ST',
  'SV',
  'SX',
  'SY',
  'SZ',
  'TC',
  'TD',
  'TF',
  'TG',
  'TH',
  'TJ',
  'TK',
  'TL',
  'TM',
  'TN',
  'TO',
  'TR',
  'TT',
  'TV',
  'TW',
  'TZ',
  'UA',
  'UG',
  'UM',
  'US',
  'UY',
  'UZ',
  'VA',
  'VC',
  'VE',
  'VG',
  'VI',
  'VN',
  'VU',
  'WF',
  'WS',
  'YE',
  'YT',
  'ZA',
  'ZM',
  'ZW',
];

const choicesIn = new Map<string, readonly { code: string; name: string }[]>();

/** Each code with its name in the reader's language, sorted as that language sorts; the code where the engine cannot name it. Made once per language, with one collator: on an Android phone a `localeCompare` builds its own each call, and naming and sorting all 249 that way held Add a phone number's opening past two seconds (sc-91027). */
export function countryChoices(locale: string): readonly { code: string; name: string }[] {
  const made = choicesIn.get(locale) ?? namedCountries(locale);
  choicesIn.set(locale, made);

  return made;
}

function namedCountries(locale: string): readonly { code: string; name: string }[] {
  const names =
    typeof Intl.DisplayNames === 'function'
      ? new Intl.DisplayNames([locale], { type: 'region' })
      : null;
  const order = new Intl.Collator(locale);

  return COUNTRY_CODES.map((code) => ({ code, name: names?.of(code) ?? code })).sort((a, b) =>
    order.compare(a.name, b.name),
  );
}

/** "Buenos Aires" for America/Argentina/Buenos_Aires: IANA's English city, the part after the last slash. */
export function zoneCity(identifier: string): string {
  return identifier.split('/').at(-1)?.replaceAll('_', ' ') ?? identifier;
}

/** The zone's city as `GET /api/auth/timezones` names it in that list's language, else IANA's (TR35's fallback, sc-120018). */
export function listedZoneCity(
  identifier: string,
  listed: ReadonlyMap<string, string> | null,
): string {
  return listed?.get(identifier) || zoneCity(identifier);
}

const MUTE_H_CITIES = new Set([
  'Halifax',
  'Harare',
  'Hébron',
  'Helsinki',
  'Hermosillo',
  'Hobart',
  'Honolulu',
]);

/** The article "de" contracts with before a city: "l" is French "de l’", "elided" French "d’". Every key a city line reads has each as its i18next context. */
export const CITY_CONTEXTS = ['elided', 'le', 'la', 'l', 'los', 'las'] as const;

type CityContext = (typeof CITY_CONTEXTS)[number];

const PT_ARTICLE_ZONES = new Map<string, CityContext>([
  ...[
    'Africa/Cairo',
    'Europe/Vatican',
    'Africa/Djibouti',
    'Asia/Kuwait',
    'Asia/Bahrain',
    'Asia/Qatar',
    'Asia/Brunei',
    'Europe/Luxembourg',
    'America/Panama',
    'Pacific/Tahiti',
    'America/Recife',
    'Europe/Monaco',
    'America/Belize',
    'America/El_Salvador',
  ].map((zone) => [zone, 'le'] as const),
  ...[
    'Atlantic/Madeira',
    'America/Bahia',
    'America/Bahia_Banderas',
    'America/Guyana',
    'America/Jamaica',
    'America/Martinique',
    'America/Dominica',
    'America/Costa_Rica',
    'America/Guatemala',
    'Indian/Reunion',
    'Pacific/Easter',
    'Europe/Isle_of_Man',
    'Atlantic/South_Georgia',
    'America/Mexico_City',
    'Asia/Ho_Chi_Minh',
    'Australia/Lord_Howe',
    'Indian/Christmas',
    'Indian/Mauritius',
  ].map((zone) => [zone, 'la'] as const),
  ...[
    'Atlantic/Canary',
    'Indian/Maldives',
    'Indian/Comoro',
    'Atlantic/Faroe',
    'Atlantic/Bermuda',
    'Pacific/Galapagos',
    'Pacific/Marquesas',
    'Pacific/Fiji',
    'America/Cayman',
    'Indian/Cocos',
    'Indian/Kerguelen',
    'Pacific/Gambier',
    'Pacific/Chatham',
    'Pacific/Pitcairn',
  ].map((zone) => [zone, 'las'] as const),
  ['Atlantic/Azores', 'los'],
]);

const FR_ARTICLE_ZONES = new Map<string, CityContext>([
  ...[
    'Africa/Cairo',
    'Europe/Vatican',
    'America/Belize',
    'Asia/Brunei',
    'Asia/Qatar',
    'Asia/Kuwait',
    'America/Panama',
    'Europe/Luxembourg',
    'America/Guatemala',
    'America/Costa_Rica',
    'America/Guyana',
    'Atlantic/Cape_Verde',
    'Asia/Kamchatka',
  ].map((zone) => [zone, 'le'] as const),
  ...[
    'America/Barbados',
    'America/Jamaica',
    'America/Martinique',
    'America/Guadeloupe',
    'America/Dominica',
    'America/Grenada',
    'Atlantic/South_Georgia',
  ].map((zone) => [zone, 'la'] as const),
  ...['Europe/Isle_of_Man', 'Pacific/Easter'].map((zone) => [zone, 'l'] as const),
  ...[
    'Atlantic/Azores',
    'Atlantic/Bermuda',
    'Atlantic/Canary',
    'Atlantic/Faroe',
    'America/Cayman',
    'Indian/Maldives',
    'Indian/Comoro',
    'Pacific/Marquesas',
    'Pacific/Fiji',
    'Pacific/Galapagos',
    'Pacific/Palau',
    'Indian/Cocos',
    'Indian/Kerguelen',
    'Pacific/Gambier',
    'Indian/Chagos',
    'Pacific/Chatham',
  ].map((zone) => [zone, 'las'] as const),
]);

const FR_LEADING_ARTICLE = { le: /^Le\s+(?=\S)/u, la: /^La\s+(?=\S)/u } as const;

/** "d’Helsinki", "du Caire", "de l’Île de Man", "dos Açores": the city an "heure de" or "hora de" line takes, and its i18next context, named for the article "de" contracts with; per [l10n] (sc-120018, sc-122847, sc-122966, sc-124580). The article goes by the zone, not the city's spelling, so a renamed city keeps its article; a French city no zone lists still reads « du » for a leading « Le », as docs/i18n/fr.md has it. */
export function cityWords(
  city: string,
  language: string,
  zone: string,
): { city: string; context?: CityContext } {
  const base = language.split('-')[0];
  if (base === 'pt') {
    const context = PT_ARTICLE_ZONES.get(zone);

    return context == null ? { city } : { city, context };
  }
  if (base !== 'fr') return { city };
  const context = FR_ARTICLE_ZONES.get(zone);
  if (context === 'le' || context === 'la') {
    return { city: city.replace(FR_LEADING_ARTICLE[context], ''), context };
  }
  if (context != null) return { city, context };
  const withoutLe = city.replace(FR_LEADING_ARTICLE.le, '');
  if (withoutLe !== city) return { city: withoutLe, context: 'le' };
  if (/^[aeiou]/i.test(city.normalize('NFD')) || MUTE_H_CITIES.has(city)) {
    return { city, context: 'elided' };
  }

  return { city };
}

/** "Lagos · Africa/Lagos": the city a person recognises, then the identifier that is stored. */
export function timezoneLabel(identifier: string, city = zoneCity(identifier)): string {
  return city === identifier ? identifier : `${city} · ${identifier}`;
}

/** The city Organisation General's zone picker names: Portuguese reads Account's, "Nova Iorque" (sc-122966); the other languages keep IANA's, as sc-120018 left them. */
export function pickerZoneCity(
  identifier: string,
  language: string,
  listed: ReadonlyMap<string, string> | null,
): string {
  return pickerListsCity(language) ? listedZoneCity(identifier, listed) : zoneCity(identifier);
}

/** Whether Organisation General's zone picker needs Account's city list in this language at all. */
export function pickerListsCity(language: string): boolean {
  return language.split('-')[0] === 'pt';
}

/** ISO 4217's currencies in use today: every code the API's `Regions::isCurrency()` accepts. */
export const CURRENCY_CODES: readonly string[] = [
  'AED',
  'AFN',
  'ALL',
  'AMD',
  'AOA',
  'ARS',
  'AUD',
  'AWG',
  'AZN',
  'BAM',
  'BBD',
  'BDT',
  'BHD',
  'BIF',
  'BMD',
  'BND',
  'BOB',
  'BRL',
  'BSD',
  'BTN',
  'BWP',
  'BYN',
  'BZD',
  'CAD',
  'CDF',
  'CHF',
  'CLP',
  'CNY',
  'COP',
  'CRC',
  'CUP',
  'CVE',
  'CZK',
  'DJF',
  'DKK',
  'DOP',
  'DZD',
  'EGP',
  'ERN',
  'ETB',
  'EUR',
  'FJD',
  'FKP',
  'GBP',
  'GEL',
  'GHS',
  'GIP',
  'GMD',
  'GNF',
  'GTQ',
  'GYD',
  'HKD',
  'HNL',
  'HTG',
  'HUF',
  'IDR',
  'ILS',
  'INR',
  'IQD',
  'IRR',
  'ISK',
  'JMD',
  'JOD',
  'JPY',
  'KES',
  'KGS',
  'KHR',
  'KMF',
  'KPW',
  'KRW',
  'KWD',
  'KYD',
  'KZT',
  'LAK',
  'LBP',
  'LKR',
  'LRD',
  'LSL',
  'LYD',
  'MAD',
  'MDL',
  'MGA',
  'MKD',
  'MMK',
  'MNT',
  'MOP',
  'MRU',
  'MUR',
  'MVR',
  'MWK',
  'MXN',
  'MYR',
  'MZN',
  'NAD',
  'NGN',
  'NIO',
  'NOK',
  'NPR',
  'NZD',
  'OMR',
  'PAB',
  'PEN',
  'PGK',
  'PHP',
  'PKR',
  'PLN',
  'PYG',
  'QAR',
  'RON',
  'RSD',
  'RUB',
  'RWF',
  'SAR',
  'SBD',
  'SCR',
  'SDG',
  'SEK',
  'SGD',
  'SHP',
  'SLE',
  'SOS',
  'SRD',
  'SSP',
  'STN',
  'SVC',
  'SYP',
  'SZL',
  'THB',
  'TJS',
  'TMT',
  'TND',
  'TOP',
  'TRY',
  'TTD',
  'TWD',
  'TZS',
  'UAH',
  'UGX',
  'USD',
  'UYU',
  'UZS',
  'VED',
  'VES',
  'VND',
  'VUV',
  'WST',
  'XAF',
  'XCD',
  'XCG',
  'XOF',
  'XPF',
  'YER',
  'ZAR',
  'ZMW',
  'ZWG',
];

/** CLDR's names for codes newer than the ICU browsers ship, which names them by their code. */
const RECENT_CURRENCY_NAMES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  SLE: {
    en: 'Sierra Leonean Leone',
    es: 'leona sierraleonesa',
    fr: 'leone sierra-léonais',
    pt: 'Leone de Serra Leoa',
  },
  VED: { en: 'Bolívar Soberano' },
  XCG: {
    en: 'Caribbean guilder',
    es: 'florín caribeño',
    fr: 'florin caribéen',
    pt: 'Florim do Caribe',
  },
  ZWG: {
    en: 'Zimbabwean Gold',
    es: 'oro zimbabuense',
    fr: 'or du Zimbabwe',
    pt: 'Ouro zimbabueano',
  },
};

/** "Nigerian Naira", in the reader's language, or none when nothing names the code. */
function currencyName(code: string, locale: string): string | null {
  const recent = RECENT_CURRENCY_NAMES[code];
  const engine = new Intl.DisplayNames([locale], { type: 'currency' }).of(code);

  return engine !== code
    ? (engine ?? null)
    : (recent?.[locale.split('-')[0] ?? locale] ?? recent?.en ?? null);
}

/** "Nigerian Naira (NGN)", in the reader's language. */
export function currencyLabel(code: string, locale: string): string {
  const name = currencyName(code, locale);

  return name == null ? code : `${name} (${code})`;
}

/** An organisation's own currency as a row shows it, including one no longer offered and none at all. */
export function heldCurrencyLabel(
  code: string,
  locale: string,
  retired: (code: string) => string,
): string {
  if (code === '') return '';

  return CURRENCY_CODES.includes(code) ? currencyLabel(code, locale) : retired(code);
}

/** Sorted by name; a held code no longer offered comes first, so a save never replaces it. */
export function currencyChoices(
  held: string,
  locale: string,
  retired: (code: string) => string,
): { code: string; name: string }[] {
  const offered = CURRENCY_CODES.map((code) => ({ code, name: currencyLabel(code, locale) })).sort(
    (a, b) => a.name.localeCompare(b.name, locale),
  );

  return held === '' || CURRENCY_CODES.includes(held)
    ? offered
    : [{ code: held, name: heldCurrencyLabel(held, locale, retired) }, ...offered];
}

/** An event's currency first, then the rest by name, each named without its code for a row that shows the code beside it. */
export function heldFirstCurrencyChoices(
  held: string,
  locale: string,
  retired: string,
): { code: string; name: string }[] {
  const named = currencyChoices(held, locale, () => retired).map(({ code }) => ({
    code,
    name: CURRENCY_CODES.includes(code) ? (currencyName(code, locale) ?? code) : retired,
  }));

  return [
    ...named.filter(({ code }) => code === held),
    ...named.filter(({ code }) => code !== held),
  ];
}

/** The device's country, for a form that starts on it: the first language that names one, else its likeliest. */
export function deviceCountry(languages: readonly string[]): string | null {
  for (const tag of languages) {
    const region = safeLocale(tag)?.region;
    if (region != null && COUNTRY_CODES.includes(region)) return region;
  }

  for (const tag of languages) {
    const region = safeLocale(tag)?.maximize().region;
    if (region != null && COUNTRY_CODES.includes(region)) return region;
  }

  return null;
}

/** The phone's Region setting first (UTS #35 `rg`), then the languages' country, else none: never an assumed one. */
export function deviceRegion(region: string | null, languages: readonly string[]): string | null {
  const setting = region?.toUpperCase() ?? null;

  return setting != null && COUNTRY_CODES.includes(setting) ? setting : deviceCountry(languages);
}

function safeLocale(tag: string): Intl.Locale | null {
  try {
    return new Intl.Locale(tag);
  } catch {
    return null;
  }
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
