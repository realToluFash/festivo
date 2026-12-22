import { createInstance } from 'i18next';
import { describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import fr from '../../i18n/locales/fr.json';
import { pickerRows, ZONE_LISTS } from '../zoneRow/zoneRows.ts';
import { pickerNoMatch } from './pickerNoMatch.ts';

const i18n = createInstance();
void i18n.init({
  resources: { en: { translation: en }, fr: { translation: fr } },
  lng: 'en',
  interpolation: { escapeValue: false },
  initAsync: false,
});
const t = i18n.t;

describe('a picker search that finds nothing (sc-200765)', () => {
  it('names the kind of option and what was typed', () => {
    expect(pickerNoMatch('countryCode', 'zzqq', 0, t)).toBe('No country matches “zzqq”.');
    expect(pickerNoMatch('currency', 'zzqq', 0, t)).toBe('No currency matches “zzqq”.');
    expect(pickerNoMatch('locale', 'zzqq', 0, t)).toBe('No language matches “zzqq”.');
  });

  it('says what Account says for a time zone, in the app’s language', () => {
    expect(pickerNoMatch('timezone', ' zzqq ', 0, t)).toBe(
      'No time zone matches “zzqq”. Try a city, a country or an offset like UTC+01.',
    );
    const french = i18n.getFixedT('fr');
    expect(pickerNoMatch('timezone', 'zzqq', 0, french)).toBe(
      french('timeZone.noneMatch', { typed: 'zzqq' }),
    );
    expect(pickerNoMatch('timezone', 'zzqq', 0, french)).toContain('Aucun fuseau');
  });

  it('says nothing for a cleared search, one of only spaces, or one that finds some', () => {
    expect(pickerNoMatch('countryCode', '', 0, t)).toBeNull();
    expect(pickerNoMatch('currency', '   ', 0, t)).toBeNull();
    expect(pickerNoMatch('timezone', 'Lagos', 1, t)).toBeNull();
  });

  it('shows the whole zone list again for a search of only spaces', () => {
    const all = pickerRows(ZONE_LISTS.en, 'Europe/London', '', 'en');

    expect(pickerRows(ZONE_LISTS.en, 'Europe/London', 'zzqq', 'en')).toHaveLength(0);
    expect(pickerRows(ZONE_LISTS.en, 'Europe/London', '   ', 'en')).toEqual(all);
  });
});
