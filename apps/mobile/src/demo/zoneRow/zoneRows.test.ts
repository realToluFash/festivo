import { describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import pt from '../../i18n/locales/pt.json';
import { heldZoneName, pickerRows, WAS_WORDS, ZONE_LISTS } from './zoneRows.ts';

const EN = ZONE_LISTS.en;

describe('the shared time zone row', () => {
  it('reads as Account reads it: the city and offset, the country under it', () => {
    expect(pickerRows(EN, 'Africa/Lagos', 'Iran', 'en')).toEqual([
      { id: 'Asia/Tehran', title: 'Tehran (UTC+03:30)', line: 'Iran' },
    ]);
  });

  it('finds a country in the reader’s language, one row per zone', () => {
    expect(pickerRows(ZONE_LISTS.pt, 'Africa/Lagos', 'Irão', 'pt').map((row) => row.title)).toEqual(
      ['Teerão (UTC+03:30)'],
    );
    expect(pickerRows(EN, 'Africa/Lagos', 'Kazakhstan', 'en')).toHaveLength(7);
  });

  it('finds every zone at an hour’s offset, and only the exact one with minutes', () => {
    const offsets = new Set(
      pickerRows(EN, 'Africa/Lagos', '+5', 'en').map((row) => row.title.slice(-7, -1)),
    );
    expect([...offsets].sort()).toEqual(['+05:00', '+05:30', '+05:45']);
    expect(pickerRows(EN, 'Africa/Lagos', 'UTC+5:45', 'en').map((row) => row.id)).toEqual([
      'Asia/Kathmandu',
    ]);
  });

  it('says which former name found a row, in each language’s words', () => {
    expect(pickerRows(EN, 'Africa/Lagos', 'Calcutta', 'en')).toEqual([
      { id: 'Asia/Kolkata', title: 'Kolkata (UTC+05:30)', line: 'India · was Calcutta' },
    ]);
    expect(pickerRows(ZONE_LISTS.pt, 'Africa/Lagos', 'Calcutta', 'pt')[0]?.line).toBe(
      'Índia · ex-Calcutta',
    );
  });

  it('leaves the line out where there is no country', () => {
    expect(pickerRows(EN, 'Africa/Lagos', 'UTC', 'en')[0]).toEqual({
      id: 'UTC',
      title: 'UTC (UTC+00:00)',
      line: null,
    });
  });

  it('finds nothing for a place or an offset no zone has', () => {
    expect(pickerRows(EN, 'Africa/Lagos', 'Atlantis', 'en')).toEqual([]);
    expect(pickerRows(EN, 'Africa/Lagos', '+13:15', 'en')).toEqual([]);
  });

  it('shows the whole zone list again for a search of only spaces', () => {
    const all = pickerRows(EN, 'Europe/London', '', 'en');

    expect(pickerRows(EN, 'Europe/London', 'zzqq', 'en')).toHaveLength(0);
    expect(pickerRows(EN, 'Europe/London', '   ', 'en')).toEqual(all);
  });

  it('lists a held zone the list lacks first, by its city alone', () => {
    const rows = pickerRows(EN, 'Asia/Calcutta', '', 'en');
    expect(rows[0]).toEqual({ id: 'Asia/Calcutta', title: 'Calcutta', line: null });
    expect(heldZoneName('Asia/Calcutta', EN)).toBe('Calcutta');
    expect(heldZoneName('Africa/Lagos', EN)).toBe('Lagos (UTC+01:00)');
  });

  it('lists the rest A to Z by city in the reader’s language', () => {
    const cities = pickerRows(ZONE_LISTS.fr, 'Africa/Lagos', '', 'fr').map((row) => row.title);
    expect(cities.slice(0, 3)).toEqual([
      'Accra (UTC+00:00)',
      'Achgabat (UTC+05:00)',
      'Aktaou (UTC+05:00)',
    ]);
  });

  it('keeps the catalogue’s was words', () => {
    for (const [language, catalogue] of Object.entries({ en, es, fr, pt })) {
      expect(WAS_WORDS[language as keyof typeof WAS_WORDS]).toEqual({
        was: catalogue.timeZone.was,
        countryWas: catalogue.timeZone.countryWas,
      });
    }
  });
});
