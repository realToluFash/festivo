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
    expect(pickerNoMatch('countryCode', 'zzqq', 0, t, 'en')).toBe('No country matches “zzqq”.');
    expect(pickerNoMatch('currency', 'zzqq', 0, t, 'en')).toBe('No currency matches “zzqq”.');
    expect(pickerNoMatch('locale', 'zzqq', 0, t, 'en')).toBe('No language matches “zzqq”.');
  });

  it('says what Account says for a time zone, in the app’s language', () => {
    expect(pickerNoMatch('timezone', ' zzqq ', 0, t, 'en')).toBe(
      'No time zone matches “zzqq”. Try a city, a country or an offset like UTC+01.',
    );
    const french = i18n.getFixedT('fr');
    expect(pickerNoMatch('timezone', 'zzqq', 0, french, 'fr')).toBe(
      french('timeZone.noneMatch', { typed: 'zzqq' }),
    );
    expect(pickerNoMatch('timezone', 'zzqq', 0, french, 'fr')).toContain('Aucun fuseau');
  });

  it('names a country and a language in the words sc-200777 settled', () => {
    const said = (locale: string) => pickerNoMatch('locale', 'zzqq', 0, t, locale);
    expect(said('es')).toBe('Ningún idioma coincide con «zzqq».');
    expect(said('fr')).toBe('Aucune langue ne correspond à\u00a0«\u00a0zzqq\u00a0».');
    expect(said('pt')).toBe('Nenhum idioma corresponde a «zzqq».');
    expect(pickerNoMatch('countryCode', 'zzqq', 0, t, 'fr')).toBe(
      'Aucun pays ne correspond à\u00a0«\u00a0zzqq\u00a0».',
    );
  });

  it('says nothing for a cleared search, one of only spaces, or one that finds some', () => {
    expect(pickerNoMatch('countryCode', '', 0, t, 'en')).toBeNull();
    expect(pickerNoMatch('currency', '   ', 0, t, 'en')).toBeNull();
    expect(pickerNoMatch('timezone', 'Lagos', 1, t, 'en')).toBeNull();
  });

  it('shows the whole zone list again for a search of only spaces', () => {
    const all = pickerRows(ZONE_LISTS.en, 'Europe/London', '', 'en');

    expect(pickerRows(ZONE_LISTS.en, 'Europe/London', 'zzqq', 'en')).toHaveLength(0);
    expect(pickerRows(ZONE_LISTS.en, 'Europe/London', '   ', 'en')).toEqual(all);
  });
});
