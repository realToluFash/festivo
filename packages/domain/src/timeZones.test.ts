import { describe, expect, it, vi } from 'vitest';

import {
  exactZone,
  formerName,
  matchingZones,
  pickerZoneTitle,
  pickerZones,
  type ZoneRow,
  zoneCityBook,
  zoneLabel,
  zoneValue,
} from './timeZones.ts';

const ZONES = [
  { id: 'Africa/Lagos', city: 'Lagos', country: 'Nigeria', offset: '+01:00' },
  { id: 'Africa/Kinshasa', city: 'Kinshasa', country: 'Congo - Kinshasa', offset: '+01:00' },
  { id: 'Europe/London', city: 'London', country: 'United Kingdom', offset: '+01:00' },
  { id: 'America/Sao_Paulo', city: 'Sao Paulo', country: 'Brazil', offset: '-03:00' },
  { id: 'Asia/Dubai', city: 'Dubai', country: 'United Arab Emirates', offset: '+04:00' },
  { id: 'Asia/Kolkata', city: 'Kolkata', country: 'India', offset: '+05:30' },
  { id: 'Asia/Kathmandu', city: 'Kathmandu', country: 'Nepal', offset: '+05:45' },
  { id: 'Australia/Sydney', city: 'Sydney', country: 'Australia', offset: '+11:00' },
  { id: 'Pacific/Tongatapu', city: 'Tongatapu', country: 'Tonga', offset: '+13:00' },
  { id: 'Etc/UTC', city: 'UTC', country: '', offset: '+00:00' },
];

describe('the time zone list', () => {
  it('labels a zone by its city and offset', () => {
    expect(zoneLabel(ZONES[0]!)).toBe('Lagos (UTC+01:00)');
  });

  it('matches a city, a country, or an offset, ignoring case and accents', () => {
    expect(matchingZones(ZONES, 'lag').map((z) => z.id)).toEqual(['Africa/Lagos']);
    expect(matchingZones(ZONES, 'nigeria').map((z) => z.id)).toEqual(['Africa/Lagos']);
    expect(matchingZones(ZONES, 'São').map((z) => z.id)).toEqual(['America/Sao_Paulo']);
    expect(matchingZones(ZONES, 'UTC+01').map((z) => z.id)).toEqual([
      'Africa/Lagos',
      'Africa/Kinshasa',
      'Europe/London',
    ]);
    expect(matchingZones(ZONES, '+04').map((z) => z.id)).toEqual(['Asia/Dubai']);
    expect(matchingZones(ZONES, 'utc+4').map((z) => z.id)).toEqual(['Asia/Dubai']);
    expect(matchingZones(ZONES, '-3').map((z) => z.id)).toEqual(['America/Sao_Paulo']);
  });

  it('matches an offset as a number, never as text', () => {
    const ids = (query: string) => matchingZones(ZONES, query).map((z) => z.id);
    const plusOne = ['Africa/Lagos', 'Africa/Kinshasa', 'Europe/London'];

    expect(ids('utc+1')).toEqual(plusOne);
    expect(ids('+1')).toEqual(plusOne);
    expect(ids('GMT + 1')).toEqual(plusOne);
    expect(ids('+5')).toEqual(['Asia/Kolkata', 'Asia/Kathmandu']);
    expect(ids('+5:30')).toEqual(['Asia/Kolkata']);
    expect(ids('+0530')).toEqual(['Asia/Kolkata']);
    expect(ids('+11')).toEqual(['Australia/Sydney']);
    expect(ids('\u22123')).toEqual(['America/Sao_Paulo']);
    expect(ids('+0')).toEqual(['Etc/UTC']);
    expect(ids('01:00')).toEqual([]);
  });

  it('still finds a picked label as it is edited, without matching the offset inside it', () => {
    const ids = (query: string) => matchingZones(ZONES, query).map((z) => z.id);

    expect(ids('Lagos (UTC+01:00)')).toEqual(['Africa/Lagos']);
    expect(ids('Lagos (UTC+01:0')).toEqual(['Africa/Lagos']);
    expect(ids('(utc+1')).toEqual([]);
    expect(ids('utc+1')).not.toContain('Australia/Sydney');
  });

  it('lists everything for an empty search, and nothing for no match', () => {
    expect(matchingZones(ZONES, '  ')).toHaveLength(ZONES.length);
    expect(matchingZones(ZONES, 'Lagso')).toEqual([]);
  });

  it('takes a typed city or label as its zone', () => {
    expect(exactZone(ZONES, 'lagos')?.id).toBe('Africa/Lagos');
    expect(exactZone(ZONES, 'London (UTC+01:00)')?.id).toBe('Europe/London');
    expect(exactZone(ZONES, 'Lon')).toBeNull();
  });
});

describe('cities in the reader’s language, and the names a zone once had', () => {
  const LOCAL = [
    {
      id: 'Europe/London',
      city: 'Londres',
      ianaCity: 'London',
      aliases: ['Belfast', 'GB'],
      formerName: null,
      country: 'Royaume-Uni',
      offset: '+01:00',
    },
    {
      id: 'Asia/Kolkata',
      city: 'Kolkata',
      ianaCity: 'Kolkata',
      aliases: ['Calcutta'],
      formerName: 'Calcutta',
      country: 'India',
      offset: '+05:30',
    },
    {
      id: 'America/Argentina/Buenos_Aires',
      city: 'Buenos Aires',
      ianaCity: 'Buenos Aires',
      aliases: [],
      formerName: null,
      country: 'Argentina',
      offset: '-03:00',
    },
    {
      id: 'America/St_Johns',
      city: 'St. John’s',
      ianaCity: 'St Johns',
      aliases: ['Newfoundland'],
      formerName: null,
      country: 'Canada',
      offset: '-02:30',
    },
    {
      id: 'Asia/Ho_Chi_Minh',
      city: 'Ho Chi Minh City',
      ianaCity: 'Ho Chi Minh',
      aliases: ['Saigon'],
      formerName: 'Saigon',
      country: 'Vietnam',
      offset: '+07:00',
    },
    {
      id: 'Europe/Kyiv',
      city: 'Kyiv',
      ianaCity: 'Kyiv',
      aliases: ['Kiev', 'Simferopol', 'Uzhgorod', 'Zaporozhye'],
      formerName: 'Kiev',
      country: 'Ukraine',
      offset: '+03:00',
    },
    {
      id: 'America/Sao_Paulo',
      city: 'São Paulo',
      ianaCity: 'Sao Paulo',
      aliases: ['East'],
      formerName: null,
      country: 'Brazil',
      offset: '-03:00',
    },
    {
      id: 'America/New_York',
      city: 'New York',
      ianaCity: 'New York',
      aliases: ['Eastern'],
      formerName: null,
      country: 'United States',
      offset: '-04:00',
    },
  ];
  const ids = (query: string) => matchingZones(LOCAL, query).map((z) => z.id);

  it('finds a city by its local name and by IANA’s, accents ignored', () => {
    expect(ids('londres')).toEqual(['Europe/London']);
    expect(ids('London')).toEqual(['Europe/London']);
    expect(ids('st john')).toEqual(['America/St_Johns']);
    expect(ids('St Johns')).toEqual(['America/St_Johns']);
    expect(ids("st. john's")).toEqual(['America/St_Johns']);
    expect(exactZone(LOCAL, "St. John's")?.id).toBe('America/St_Johns');
    expect(
      matchingZones([{ ...LOCAL[3]!, city: 'Saint-Jean de Terre-Neuve' }], 'saint jean'),
    ).toHaveLength(1);
  });

  it('finds a zone by a former name, and says which', () => {
    expect(ids('Calcutta')).toEqual(['Asia/Kolkata']);
    expect(formerName(LOCAL[1]!, 'calcutta')).toBe('Calcutta');
    expect(ids('saigon')).toEqual(['Asia/Ho_Chi_Minh']);
    expect(formerName(LOCAL[4]!, 'saigon')).toBe('Saigon');
    expect(formerName(LOCAL[5]!, 'kiev')).toBe('Kiev');
  });

  it('finds a zone by any other link, and never calls that link its former name', () => {
    const found = (query: string) =>
      matchingZones(LOCAL, query).map((zone) => [zone.id, formerName(zone, query)]);

    expect(found('zaporozhye')).toEqual([['Europe/Kyiv', null]]);
    expect(found('uzhgorod')).toEqual([['Europe/Kyiv', null]]);
    expect(found('east')).toEqual([
      ['America/Sao_Paulo', null],
      ['America/New_York', null],
    ]);
    expect(found('eastern')).toEqual([['America/New_York', null]]);
    expect(found('gb')).toEqual([['Europe/London', null]]);
  });

  it('shows no former name when the row’s own name, country or offset matched', () => {
    expect(formerName(LOCAL[2]!, 'Buenos Aires')).toBeNull();
    expect(formerName(LOCAL[1]!, 'india')).toBeNull();
    expect(formerName(LOCAL[1]!, 'utc+5:30')).toBeNull();
    expect(ids('utc+5:30')).toEqual(['Asia/Kolkata']);
  });

  it('saves a typed city in either spelling, never a typed former name', () => {
    expect(exactZone(LOCAL, 'london')?.id).toBe('Europe/London');
    expect(exactZone(LOCAL, 'Londres')?.id).toBe('Europe/London');
    expect(exactZone(LOCAL, 'Calcutta')).toBeNull();
  });
});

describe("the account's zone on its card", () => {
  it('names a listed zone, with its id under the name', () => {
    expect(zoneValue('Africa/Lagos', ZONES)).toEqual({
      kind: 'shown',
      name: 'Lagos (UTC+01:00)',
      id: 'Africa/Lagos',
    });
  });

  it('waits for the list rather than showing the id as the name', () => {
    expect(zoneValue('Asia/Kolkata', null)).toEqual({ kind: 'waiting' });
  });

  it('never waits with no zone set', () => {
    expect(zoneValue(null, null)).toEqual({ kind: 'unset' });
  });

  it("takes IANA's city when the list has no row for the zone, or never came", () => {
    expect(zoneValue('Asia/Calcutta', ZONES)).toEqual({
      kind: 'shown',
      name: 'Calcutta',
      id: 'Asia/Calcutta',
    });
    expect(zoneValue('America/Argentina/Buenos_Aires', [])).toEqual({
      kind: 'shown',
      name: 'Buenos Aires',
      id: 'America/Argentina/Buenos Aires',
    });
  });

  it('shows an id with no slash once', () => {
    expect(zoneValue('UTC', [])).toEqual({ kind: 'shown', name: 'UTC', id: null });
  });
});

describe('the zone cities of each language (sc-120018)', () => {
  it('asks once per language, in that language, and keeps what came', async () => {
    const load = vi.fn(async (language: string) => [
      { id: 'Europe/Lisbon', city: language === 'fr' ? 'Lisbonne' : 'Lisbon' },
    ]);
    const book = zoneCityBook(load);

    expect(book.known('fr')).toBeNull();
    await Promise.all([book.ask('fr'), book.ask('fr')]);
    await book.ask('fr');

    expect(load.mock.calls).toEqual([['fr']]);
    expect(book.known('fr')?.get('Europe/Lisbon')).toBe('Lisbonne');
    expect(book.known('en')).toBeNull();
  });

  it('asks again after a failed ask', async () => {
    const load = vi
      .fn<(language: string) => Promise<{ id: string; city: string }[]>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([{ id: 'Europe/Lisbon', city: 'Lisbonne' }]);
    const book = zoneCityBook(load);

    await expect(book.ask('fr')).rejects.toThrow('offline');
    await book.ask('fr');

    expect(book.known('fr')?.get('Europe/Lisbon')).toBe('Lisbonne');
  });

  it('waits for the cities no longer than it is told, and never throws', async () => {
    vi.useFakeTimers();
    const book = zoneCityBook(() => new Promise<ZoneRow[]>(() => {}));
    const ready = book.ready('fr', 2000);
    await vi.advanceTimersByTimeAsync(2000);

    await expect(ready).resolves.toBeUndefined();
    vi.useRealTimers();

    await expect(
      zoneCityBook(() => Promise.reject(new Error('offline'))).ready('fr', 2000),
    ).resolves.toBeUndefined();
  });

  it('writes a line in the language whose city it has, never the shown words round another language’s city', async () => {
    const book = zoneCityBook(async (language) => {
      if (language === 'es') throw new Error('503');

      return [{ id: 'Europe/Lisbon', city: language === 'fr' ? 'Lisbonne' : 'Lisbon' }];
    });

    expect(book.lineLanguage('fr')).toBe('en');
    await book.ask('en');
    await book.ask('fr');
    expect(book.lineLanguage('fr')).toBe('fr');
    await expect(book.ask('es')).rejects.toThrow('503');
    expect(book.lineLanguage('es')).toBe('fr');
    expect(book.lineLanguage('en')).toBe('en');
    expect(book.lineLanguage('es')).toBe('en');
  });
});

describe('the shared time zone list (sc-125903)', () => {
  const named: ZoneRow[] = [
    { id: 'Asia/Tehran', city: 'Teerão', ianaCity: 'Tehran', country: 'Irão', offset: '+03:30' },
    {
      id: 'Asia/Kolkata',
      city: 'Calcutá',
      ianaCity: 'Kolkata',
      aliases: ['Calcutta'],
      formerName: 'Calcutta',
      country: 'Índia',
      offset: '+05:30',
    },
    { id: 'Asia/Karachi', city: 'Karachi', country: 'Paquistão', offset: '+05:00' },
    { id: 'Asia/Kathmandu', city: 'Catmandu', country: 'Nepal', offset: '+05:45' },
    { id: 'Etc/UTC', city: 'UTC', country: '', offset: '+00:00' },
    { id: 'Etc/GMT+5', city: 'GMT+5', country: '', offset: '-05:00' },
    {
      id: 'America/New_York',
      city: 'Nova Iorque',
      ianaCity: 'New York',
      country: 'Estados Unidos',
      offset: '-05:00',
    },
  ];
  const offered = named.map((zone) => zone.id);
  const words = {
    was: (name: string) => `ex-${name}`,
    countryWas: (country: string, name: string) => `${country} · ex-${name}`,
  };
  const ids = (typed: string, list: ZoneRow[] | null = named, held = 'Asia/Tehran') =>
    pickerZones(offered, list, [held], typed, 'pt', words).map((row) => row.id);

  it('names each row as Account does, A to Z by city in the reader’s language', () => {
    const rows = pickerZones(offered, named, ['Asia/Tehran'], '', 'pt', words);

    expect(rows.map((row) => row.title)).toEqual([
      'Calcutá (UTC+05:30)',
      'Catmandu (UTC+05:45)',
      'GMT+5 (UTC-05:00)',
      'Karachi (UTC+05:00)',
      'Nova Iorque (UTC-05:00)',
      'Teerão (UTC+03:30)',
      'UTC (UTC+00:00)',
    ]);
    expect(rows.find((row) => row.id === 'Asia/Tehran')?.line).toBe('Irão');
    expect(rows.find((row) => row.id === 'Etc/UTC')?.line).toBeNull();
  });

  it('finds a zone by its country, its offset, its former name and what found it before', () => {
    expect(ids('irao')).toEqual(['Asia/Tehran']);
    expect(ids('Índia')).toEqual(['Asia/Kolkata']);
    for (const typed of ['+03:30', '+3:30', 'UTC+3:30', 'GMT+03:30']) {
      expect(ids(typed)).toEqual(['Asia/Tehran']);
    }
    expect(ids('+5')).toEqual(['Asia/Kolkata', 'Asia/Kathmandu', 'Asia/Karachi']);
    expect(ids('-5')).toEqual(['Etc/GMT+5', 'America/New_York']);
    expect(ids('−5')).toEqual(ids('-5'));
    expect(ids('Calcutta')).toEqual(['Asia/Kolkata']);
    expect(ids('New York')).toEqual(['America/New_York']);
    expect(ids('America/New_York')).toEqual(['America/New_York']);
    expect(ids('teerao')).toEqual(['Asia/Tehran']);
    expect(ids('Atlantis')).toEqual([]);
    expect(ids('+13:15')).toEqual([]);
    expect(ids('+25')).toEqual([]);
  });

  it('says the former name a row was found by', () => {
    const [row] = pickerZones(offered, named, ['Asia/Tehran'], 'Calcutta', 'pt', words);

    expect(row?.line).toBe('Índia · ex-Calcutta');
  });

  it('shows the city alone while the names are on their way, found by its city and identifier', () => {
    const rows = pickerZones(offered, null, ['Asia/Tehran'], '', 'pt', words);

    expect(rows.find((row) => row.id === 'Asia/Tehran')).toEqual({
      id: 'Asia/Tehran',
      title: 'Tehran',
      line: null,
    });
    expect(ids('Tehran', null)).toEqual(['Asia/Tehran']);
    expect(ids('Asia/Kolkata', null)).toEqual(['Asia/Kolkata']);
    expect(ids('+03:30', null)).toEqual([]);
    expect(ids('Tehran', [])).toEqual(['Asia/Tehran']);
  });

  it('lists Account’s zones once named, not the browser’s other spellings of them', () => {
    expect(
      pickerZones(['Asia/Calcutta', ...offered], named, ['Asia/Tehran'], 'Calcutta', 'pt', words),
    ).toEqual([{ id: 'Asia/Kolkata', title: 'Calcutá (UTC+05:30)', line: 'Índia · ex-Calcutta' }]);
  });

  it('puts a held zone the list lacks first, as its city alone', () => {
    const rows = pickerZones(offered, named, ['Asia/Calcutta'], '', 'pt', words);

    expect(rows[0]).toEqual({ id: 'Asia/Calcutta', title: 'Calcutta', line: null });
    expect(pickerZoneTitle('Asia/Calcutta', named)).toBe('Calcutta');
    expect(pickerZoneTitle('Asia/Tehran', named)).toBe('Teerão (UTC+03:30)');
    expect(pickerZoneTitle('Asia/Tehran', null)).toBe('Tehran');
  });

  it('keeps the held zone the list lacks once another is chosen, so the choice can go back to it', () => {
    const rows = pickerZones(offered, named, ['Asia/Calcutta', 'Asia/Tehran'], '', 'pt', words);

    expect(rows[0]).toEqual({ id: 'Asia/Calcutta', title: 'Calcutta', line: null });
    expect(rows.filter((row) => row.id === 'Asia/Tehran')).toHaveLength(1);
    expect(
      pickerZones(offered, named, ['Europe/Kiev', 'Asia/Calcutta'], '', 'pt', words)
        .slice(0, 2)
        .map((row) => row.id),
    ).toEqual(['Europe/Kiev', 'Asia/Calcutta']);
  });
});
