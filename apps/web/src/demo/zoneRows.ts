import { formerName, matchingZones, type ZoneRow, zoneCity, zoneLabel } from '@soirely/domain';

export type ZoneLanguage = 'en' | 'fr' | 'pt';

export const ZONE_WORDS = {
  title: 'Time zone',
  search: 'Search time zones',
  cancel: 'Cancel',
};

/** New event's and the event's Dates states that open with the list already open. */
export function zoneStateOpen(): boolean {
  const state = new URLSearchParams(window.location.search).get('state');

  return state === 'zonePicker' || state === 'datesZone';
}

/** GET /api/auth/timezones on 4 Dec 2026, the rows the board draws: every zone at +05, and the ones the states and the samples name. */
export const ZONE_LISTS: Record<ZoneLanguage, readonly ZoneRow[]> = {
  en: [
    { id: 'Africa/Accra', city: 'Accra', country: 'Ghana', offset: '+00:00' },
    { id: 'Africa/Johannesburg', city: 'Johannesburg', country: 'South Africa', offset: '+02:00' },
    { id: 'Africa/Lagos', city: 'Lagos', country: 'Nigeria', offset: '+01:00' },
    { id: 'Africa/Nairobi', city: 'Nairobi', country: 'Kenya', offset: '+03:00' },
    {
      id: 'America/Argentina/Buenos_Aires',
      city: 'Buenos Aires',
      country: 'Argentina',
      offset: '-03:00',
    },
    {
      id: 'America/Los_Angeles',
      city: 'Los Angeles',
      country: 'United States',
      offset: '-08:00',
      aliases: ['PST8PDT', 'Pacific'],
    },
    {
      id: 'America/Mexico_City',
      city: 'Mexico City',
      country: 'Mexico',
      offset: '-06:00',
      aliases: ['General'],
    },
    {
      id: 'America/New_York',
      city: 'New York',
      country: 'United States',
      offset: '-05:00',
      aliases: ['EST5EDT', 'Eastern'],
    },
    {
      id: 'America/Sao_Paulo',
      city: 'Sao Paulo',
      country: 'Brazil',
      offset: '-03:00',
      aliases: ['East'],
    },
    {
      id: 'America/St_Johns',
      city: 'St. John’s',
      ianaCity: 'St Johns',
      country: 'Canada',
      offset: '-03:30',
      aliases: ['Newfoundland'],
    },
    {
      id: 'America/Toronto',
      city: 'Toronto',
      country: 'Canada',
      offset: '-05:00',
      aliases: ['Montreal', 'Nipigon', 'Thunder Bay', 'Eastern'],
    },
    { id: 'Antarctica/Mawson', city: 'Mawson', country: 'Antarctica', offset: '+05:00' },
    { id: 'Antarctica/Vostok', city: 'Vostok', country: 'Antarctica', offset: '+05:00' },
    { id: 'Asia/Almaty', city: 'Almaty', country: 'Kazakhstan', offset: '+05:00' },
    { id: 'Asia/Aqtau', city: 'Aqtau', country: 'Kazakhstan', offset: '+05:00' },
    { id: 'Asia/Aqtobe', city: 'Aqtobe', country: 'Kazakhstan', offset: '+05:00' },
    {
      id: 'Asia/Ashgabat',
      city: 'Ashgabat',
      country: 'Turkmenistan',
      offset: '+05:00',
      aliases: ['Ashkhabad'],
    },
    { id: 'Asia/Atyrau', city: 'Atyrau', country: 'Kazakhstan', offset: '+05:00' },
    { id: 'Asia/Colombo', city: 'Colombo', country: 'Sri Lanka', offset: '+05:30' },
    { id: 'Asia/Dubai', city: 'Dubai', country: 'United Arab Emirates', offset: '+04:00' },
    { id: 'Asia/Dushanbe', city: 'Dushanbe', country: 'Tajikistan', offset: '+05:00' },
    { id: 'Asia/Karachi', city: 'Karachi', country: 'Pakistan', offset: '+05:00' },
    {
      id: 'Asia/Kathmandu',
      city: 'Kathmandu',
      country: 'Nepal',
      offset: '+05:45',
      aliases: ['Katmandu'],
      formerName: 'Katmandu',
    },
    {
      id: 'Asia/Kolkata',
      city: 'Kolkata',
      country: 'India',
      offset: '+05:30',
      aliases: ['Calcutta'],
      formerName: 'Calcutta',
    },
    { id: 'Asia/Oral', city: 'Oral', country: 'Kazakhstan', offset: '+05:00' },
    {
      id: 'Asia/Qostanay',
      city: 'Kostanay',
      ianaCity: 'Qostanay',
      country: 'Kazakhstan',
      offset: '+05:00',
    },
    { id: 'Asia/Qyzylorda', city: 'Qyzylorda', country: 'Kazakhstan', offset: '+05:00' },
    { id: 'Asia/Samarkand', city: 'Samarkand', country: 'Uzbekistan', offset: '+05:00' },
    { id: 'Asia/Tashkent', city: 'Tashkent', country: 'Uzbekistan', offset: '+05:00' },
    { id: 'Asia/Tehran', city: 'Tehran', country: 'Iran', offset: '+03:30', aliases: ['Iran'] },
    { id: 'Asia/Tokyo', city: 'Tokyo', country: 'Japan', offset: '+09:00', aliases: ['Japan'] },
    { id: 'Asia/Yekaterinburg', city: 'Yekaterinburg', country: 'Russia', offset: '+05:00' },
    {
      id: 'Australia/Sydney',
      city: 'Sydney',
      country: 'Australia',
      offset: '+11:00',
      aliases: ['ACT', 'Canberra', 'NSW'],
    },
    { id: 'Europe/Amsterdam', city: 'Amsterdam', country: 'Netherlands', offset: '+01:00' },
    {
      id: 'Europe/Kyiv',
      city: 'Kyiv',
      country: 'Ukraine',
      offset: '+02:00',
      aliases: ['Kiev', 'Uzhgorod', 'Zaporozhye'],
      formerName: 'Kiev',
    },
    {
      id: 'Europe/Lisbon',
      city: 'Lisbon',
      country: 'Portugal',
      offset: '+00:00',
      aliases: ['Portugal', 'WET'],
    },
    {
      id: 'Europe/London',
      city: 'London',
      country: 'United Kingdom',
      offset: '+00:00',
      aliases: ['Belfast', 'GB', 'GB-Eire'],
    },
    { id: 'Europe/Madrid', city: 'Madrid', country: 'Spain', offset: '+01:00' },
    { id: 'Europe/Paris', city: 'Paris', country: 'France', offset: '+01:00' },
    {
      id: 'Indian/Kerguelen',
      city: 'Kerguelen',
      country: 'French Southern Territories',
      offset: '+05:00',
    },
    { id: 'Indian/Maldives', city: 'Maldives', country: 'Maldives', offset: '+05:00' },
    {
      id: 'Pacific/Chatham',
      city: 'Chatham',
      country: 'New Zealand',
      offset: '+13:45',
      aliases: ['NZ-CHAT'],
    },
    { id: 'UTC', city: 'UTC', country: '', offset: '+00:00' },
  ],
  fr: [
    { id: 'Africa/Accra', city: 'Accra', country: 'Ghana', offset: '+00:00' },
    {
      id: 'Africa/Johannesburg',
      city: 'Johannesburg',
      country: 'Afrique du Sud',
      offset: '+02:00',
    },
    { id: 'Africa/Lagos', city: 'Lagos', country: 'Nigeria', offset: '+01:00' },
    { id: 'Africa/Nairobi', city: 'Nairobi', country: 'Kenya', offset: '+03:00' },
    {
      id: 'America/Argentina/Buenos_Aires',
      city: 'Buenos Aires',
      country: 'Argentine',
      offset: '-03:00',
    },
    {
      id: 'America/Los_Angeles',
      city: 'Los Angeles',
      country: 'États-Unis',
      offset: '-08:00',
      aliases: ['PST8PDT', 'Pacific'],
    },
    {
      id: 'America/Mexico_City',
      city: 'Mexico',
      ianaCity: 'Mexico City',
      country: 'Mexique',
      offset: '-06:00',
      aliases: ['General'],
    },
    {
      id: 'America/New_York',
      city: 'New York',
      country: 'États-Unis',
      offset: '-05:00',
      aliases: ['EST5EDT', 'Eastern'],
    },
    {
      id: 'America/Sao_Paulo',
      city: 'São Paulo',
      ianaCity: 'Sao Paulo',
      country: 'Brésil',
      offset: '-03:00',
      aliases: ['East'],
    },
    {
      id: 'America/St_Johns',
      city: 'Saint-Jean de Terre-Neuve',
      ianaCity: 'St Johns',
      country: 'Canada',
      offset: '-03:30',
      aliases: ['Newfoundland'],
    },
    {
      id: 'America/Toronto',
      city: 'Toronto',
      country: 'Canada',
      offset: '-05:00',
      aliases: ['Montreal', 'Nipigon', 'Thunder Bay', 'Eastern'],
    },
    { id: 'Antarctica/Mawson', city: 'Mawson', country: 'Antarctique', offset: '+05:00' },
    { id: 'Antarctica/Vostok', city: 'Vostok', country: 'Antarctique', offset: '+05:00' },
    {
      id: 'Asia/Almaty',
      city: 'Alma Ata',
      ianaCity: 'Almaty',
      country: 'Kazakhstan',
      offset: '+05:00',
    },
    {
      id: 'Asia/Aqtau',
      city: 'Aktaou',
      ianaCity: 'Aqtau',
      country: 'Kazakhstan',
      offset: '+05:00',
    },
    {
      id: 'Asia/Aqtobe',
      city: 'Aktioubinsk',
      ianaCity: 'Aqtobe',
      country: 'Kazakhstan',
      offset: '+05:00',
    },
    {
      id: 'Asia/Ashgabat',
      city: 'Achgabat',
      ianaCity: 'Ashgabat',
      country: 'Turkménistan',
      offset: '+05:00',
      aliases: ['Ashkhabad'],
    },
    {
      id: 'Asia/Atyrau',
      city: 'Atyraou',
      ianaCity: 'Atyrau',
      country: 'Kazakhstan',
      offset: '+05:00',
    },
    { id: 'Asia/Colombo', city: 'Colombo', country: 'Sri Lanka', offset: '+05:30' },
    {
      id: 'Asia/Dubai',
      city: 'Dubaï',
      ianaCity: 'Dubai',
      country: 'Émirats arabes unis',
      offset: '+04:00',
    },
    {
      id: 'Asia/Dushanbe',
      city: 'Douchanbé',
      ianaCity: 'Dushanbe',
      country: 'Tadjikistan',
      offset: '+05:00',
    },
    { id: 'Asia/Karachi', city: 'Karachi', country: 'Pakistan', offset: '+05:00' },
    {
      id: 'Asia/Kathmandu',
      city: 'Katmandou',
      ianaCity: 'Kathmandu',
      country: 'Népal',
      offset: '+05:45',
      aliases: ['Katmandu'],
      formerName: 'Katmandu',
    },
    {
      id: 'Asia/Kolkata',
      city: 'Calcutta',
      ianaCity: 'Kolkata',
      country: 'Inde',
      offset: '+05:30',
      aliases: ['Calcutta'],
      formerName: 'Calcutta',
    },
    { id: 'Asia/Oral', city: 'Ouralsk', ianaCity: 'Oral', country: 'Kazakhstan', offset: '+05:00' },
    {
      id: 'Asia/Qostanay',
      city: 'Kostanaï',
      ianaCity: 'Qostanay',
      country: 'Kazakhstan',
      offset: '+05:00',
    },
    {
      id: 'Asia/Qyzylorda',
      city: 'Kzyl Orda',
      ianaCity: 'Qyzylorda',
      country: 'Kazakhstan',
      offset: '+05:00',
    },
    {
      id: 'Asia/Samarkand',
      city: 'Samarcande',
      ianaCity: 'Samarkand',
      country: 'Ouzbékistan',
      offset: '+05:00',
    },
    {
      id: 'Asia/Tashkent',
      city: 'Tachkent',
      ianaCity: 'Tashkent',
      country: 'Ouzbékistan',
      offset: '+05:00',
    },
    {
      id: 'Asia/Tehran',
      city: 'Téhéran',
      ianaCity: 'Tehran',
      country: 'Iran',
      offset: '+03:30',
      aliases: ['Iran'],
    },
    { id: 'Asia/Tokyo', city: 'Tokyo', country: 'Japon', offset: '+09:00', aliases: ['Japan'] },
    {
      id: 'Asia/Yekaterinburg',
      city: 'Ekaterinbourg',
      ianaCity: 'Yekaterinburg',
      country: 'Russie',
      offset: '+05:00',
    },
    {
      id: 'Australia/Sydney',
      city: 'Sydney',
      country: 'Australie',
      offset: '+11:00',
      aliases: ['ACT', 'Canberra', 'NSW'],
    },
    { id: 'Europe/Amsterdam', city: 'Amsterdam', country: 'Pays-Bas', offset: '+01:00' },
    {
      id: 'Europe/Kyiv',
      city: 'Kiev',
      ianaCity: 'Kyiv',
      country: 'Ukraine',
      offset: '+02:00',
      aliases: ['Kiev', 'Uzhgorod', 'Zaporozhye'],
      formerName: 'Kiev',
    },
    {
      id: 'Europe/Lisbon',
      city: 'Lisbonne',
      ianaCity: 'Lisbon',
      country: 'Portugal',
      offset: '+00:00',
      aliases: ['Portugal', 'WET'],
    },
    {
      id: 'Europe/London',
      city: 'Londres',
      ianaCity: 'London',
      country: 'Royaume-Uni',
      offset: '+00:00',
      aliases: ['Belfast', 'GB', 'GB-Eire'],
    },
    { id: 'Europe/Madrid', city: 'Madrid', country: 'Espagne', offset: '+01:00' },
    { id: 'Europe/Paris', city: 'Paris', country: 'France', offset: '+01:00' },
    {
      id: 'Indian/Kerguelen',
      city: 'Kerguelen',
      country: 'Terres australes françaises',
      offset: '+05:00',
    },
    { id: 'Indian/Maldives', city: 'Maldives', country: 'Maldives', offset: '+05:00' },
    {
      id: 'Pacific/Chatham',
      city: 'Chatham',
      country: 'Nouvelle-Zélande',
      offset: '+13:45',
      aliases: ['NZ-CHAT'],
    },
    { id: 'UTC', city: 'UTC', country: '', offset: '+00:00' },
  ],
  pt: [
    { id: 'Africa/Accra', city: 'Acra', ianaCity: 'Accra', country: 'Gana', offset: '+00:00' },
    {
      id: 'Africa/Johannesburg',
      city: 'Joanesburgo',
      ianaCity: 'Johannesburg',
      country: 'África do Sul',
      offset: '+02:00',
    },
    { id: 'Africa/Lagos', city: 'Lagos', country: 'Nigéria', offset: '+01:00' },
    { id: 'Africa/Nairobi', city: 'Nairobi', country: 'Quénia', offset: '+03:00' },
    {
      id: 'America/Argentina/Buenos_Aires',
      city: 'Buenos Aires',
      country: 'Argentina',
      offset: '-03:00',
    },
    {
      id: 'America/Los_Angeles',
      city: 'Los Angeles',
      country: 'Estados Unidos',
      offset: '-08:00',
      aliases: ['PST8PDT', 'Pacific'],
    },
    {
      id: 'America/Mexico_City',
      city: 'Cidade do México',
      ianaCity: 'Mexico City',
      country: 'México',
      offset: '-06:00',
      aliases: ['General'],
    },
    {
      id: 'America/New_York',
      city: 'Nova Iorque',
      ianaCity: 'New York',
      country: 'Estados Unidos',
      offset: '-05:00',
      aliases: ['EST5EDT', 'Eastern'],
    },
    {
      id: 'America/Sao_Paulo',
      city: 'São Paulo',
      ianaCity: 'Sao Paulo',
      country: 'Brasil',
      offset: '-03:00',
      aliases: ['East'],
    },
    {
      id: 'America/St_Johns',
      city: 'St. John’s',
      ianaCity: 'St Johns',
      country: 'Canadá',
      offset: '-03:30',
      aliases: ['Newfoundland'],
    },
    {
      id: 'America/Toronto',
      city: 'Toronto',
      country: 'Canadá',
      offset: '-05:00',
      aliases: ['Montreal', 'Nipigon', 'Thunder Bay', 'Eastern'],
    },
    { id: 'Antarctica/Mawson', city: 'Mawson', country: 'Antártida', offset: '+05:00' },
    { id: 'Antarctica/Vostok', city: 'Vostok', country: 'Antártida', offset: '+05:00' },
    { id: 'Asia/Almaty', city: 'Almaty', country: 'Cazaquistão', offset: '+05:00' },
    { id: 'Asia/Aqtau', city: 'Aqtau', country: 'Cazaquistão', offset: '+05:00' },
    { id: 'Asia/Aqtobe', city: 'Aqtobe', country: 'Cazaquistão', offset: '+05:00' },
    {
      id: 'Asia/Ashgabat',
      city: 'Asgabate',
      ianaCity: 'Ashgabat',
      country: 'Turquemenistão',
      offset: '+05:00',
      aliases: ['Ashkhabad'],
    },
    { id: 'Asia/Atyrau', city: 'Atyrau', country: 'Cazaquistão', offset: '+05:00' },
    { id: 'Asia/Colombo', city: 'Colombo', country: 'Sri Lanca', offset: '+05:30' },
    { id: 'Asia/Dubai', city: 'Dubai', country: 'Emirados Árabes Unidos', offset: '+04:00' },
    {
      id: 'Asia/Dushanbe',
      city: 'Duchambe',
      ianaCity: 'Dushanbe',
      country: 'Tajiquistão',
      offset: '+05:00',
    },
    {
      id: 'Asia/Karachi',
      city: 'Carachi',
      ianaCity: 'Karachi',
      country: 'Paquistão',
      offset: '+05:00',
    },
    {
      id: 'Asia/Kathmandu',
      city: 'Catmandu',
      ianaCity: 'Kathmandu',
      country: 'Nepal',
      offset: '+05:45',
      aliases: ['Katmandu'],
      formerName: 'Katmandu',
    },
    {
      id: 'Asia/Kolkata',
      city: 'Calcutá',
      ianaCity: 'Kolkata',
      country: 'Índia',
      offset: '+05:30',
      aliases: ['Calcutta'],
      formerName: 'Calcutta',
    },
    { id: 'Asia/Oral', city: 'Oral', country: 'Cazaquistão', offset: '+05:00' },
    {
      id: 'Asia/Qostanay',
      city: 'Kostanay',
      ianaCity: 'Qostanay',
      country: 'Cazaquistão',
      offset: '+05:00',
    },
    { id: 'Asia/Qyzylorda', city: 'Qyzylorda', country: 'Cazaquistão', offset: '+05:00' },
    {
      id: 'Asia/Samarkand',
      city: 'Samarcanda',
      ianaCity: 'Samarkand',
      country: 'Usbequistão',
      offset: '+05:00',
    },
    { id: 'Asia/Tashkent', city: 'Tashkent', country: 'Usbequistão', offset: '+05:00' },
    {
      id: 'Asia/Tehran',
      city: 'Teerão',
      ianaCity: 'Tehran',
      country: 'Irão',
      offset: '+03:30',
      aliases: ['Iran'],
    },
    {
      id: 'Asia/Tokyo',
      city: 'Tóquio',
      ianaCity: 'Tokyo',
      country: 'Japão',
      offset: '+09:00',
      aliases: ['Japan'],
    },
    {
      id: 'Asia/Yekaterinburg',
      city: 'Ecaterimburgo',
      ianaCity: 'Yekaterinburg',
      country: 'Rússia',
      offset: '+05:00',
    },
    {
      id: 'Australia/Sydney',
      city: 'Sydney',
      country: 'Austrália',
      offset: '+11:00',
      aliases: ['ACT', 'Canberra', 'NSW'],
    },
    {
      id: 'Europe/Amsterdam',
      city: 'Amesterdão',
      ianaCity: 'Amsterdam',
      country: 'Países Baixos',
      offset: '+01:00',
    },
    {
      id: 'Europe/Kyiv',
      city: 'Kiev',
      ianaCity: 'Kyiv',
      country: 'Ucrânia',
      offset: '+02:00',
      aliases: ['Kiev', 'Uzhgorod', 'Zaporozhye'],
      formerName: 'Kiev',
    },
    {
      id: 'Europe/Lisbon',
      city: 'Lisboa',
      ianaCity: 'Lisbon',
      country: 'Portugal',
      offset: '+00:00',
      aliases: ['Portugal', 'WET'],
    },
    {
      id: 'Europe/London',
      city: 'Londres',
      ianaCity: 'London',
      country: 'Reino Unido',
      offset: '+00:00',
      aliases: ['Belfast', 'GB', 'GB-Eire'],
    },
    { id: 'Europe/Madrid', city: 'Madrid', country: 'Espanha', offset: '+01:00' },
    { id: 'Europe/Paris', city: 'Paris', country: 'França', offset: '+01:00' },
    {
      id: 'Indian/Kerguelen',
      city: 'Kerguelen',
      country: 'Territórios Austrais Franceses',
      offset: '+05:00',
    },
    {
      id: 'Indian/Maldives',
      city: 'Maldivas',
      ianaCity: 'Maldives',
      country: 'Maldivas',
      offset: '+05:00',
    },
    {
      id: 'Pacific/Chatham',
      city: 'Chatham',
      country: 'Nova Zelândia',
      offset: '+13:45',
      aliases: ['NZ-CHAT'],
    },
    { id: 'UTC', city: 'UTC', country: '', offset: '+00:00' },
  ],
};

/** timeZone.was and timeZone.countryWas, as each catalogue words them on main. */
export const WAS_WORDS: Record<ZoneLanguage, { was: string; countryWas: string }> = {
  en: { was: 'was {{name}}', countryWas: '{{country}} · was {{name}}' },
  fr: { was: 'anciennement {{name}}', countryWas: '{{country}} · anciennement {{name}}' },
  pt: { was: 'ex-{{name}}', countryWas: '{{country}} · ex-{{name}}' },
};

export interface ShownZone {
  id: string;
  title: string;
  line: string | null;
}

function filled(words: string, values: Record<string, string>): string {
  return words.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? '');
}

/** Account's words for a row: "Tehran (UTC+03:30)" over "Iran", "India · was Calcutta" when a former name found it, and no line where there is no country. */
export function zoneRowWords(zone: ZoneRow, typed: string, language: ZoneLanguage): ShownZone {
  const was = formerName(zone, typed);
  const words = WAS_WORDS[language];
  const line =
    was == null
      ? zone.country
      : zone.country === ''
        ? filled(words.was, { name: was })
        : filled(words.countryWas, { country: zone.country, name: was });

  return { id: zone.id, title: zoneLabel(zone), line: line === '' ? null : line };
}

/** The zone an event or organisation holds, as the list names it; one the list lacks is its city alone, as zoneValue shows it. */
export function heldZoneName(held: string, zones: readonly ZoneRow[]): string {
  const row = zones.find((zone) => zone.id === held);

  return row == null ? zoneCity(held) : zoneLabel(row);
}

/** The picker's rows: A to Z by city in the reader's language, a held zone the list lacks first, then what the search finds by Account's rules. */
export function pickerRows(
  zones: readonly ZoneRow[],
  held: string,
  typed: string,
  language: ZoneLanguage,
): ShownZone[] {
  const order = new Intl.Collator(language, { sensitivity: 'base' });
  const sorted = [...zones].sort((a, b) => order.compare(a.city, b.city));
  const lacking = zones.some((zone) => zone.id === held)
    ? []
    : matchingZones([{ id: held, city: zoneCity(held), country: '', offset: '' }], typed).map(
        (zone) => ({ id: zone.id, title: zone.city, line: null }),
      );

  return [
    ...lacking,
    ...matchingZones(sorted, typed).map((zone) => zoneRowWords(zone, typed, language)),
  ];
}
