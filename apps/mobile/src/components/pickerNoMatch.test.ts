import { createInstance } from 'i18next';
import { describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import { pickerNoMatch } from './pickerNoMatch.ts';

const i18n = createInstance();
void i18n.init({
  resources: {
    en: { translation: en },
    es: { translation: es },
    fr: { translation: fr },
    pt: { translation: pt },
  },
  lng: 'en',
  interpolation: { escapeValue: false },
  initAsync: false,
});
const t = i18n.t;

describe('a picker search that finds nothing (sc-200765)', () => {
  it.each([
    ['en', 'No country matches “ZzQq”.', 'No language matches “ZzQq”.'],
    ['es', 'Ningún país coincide con «ZzQq».', 'Ningún idioma coincide con «ZzQq».'],
    [
      'fr',
      'Aucun pays ne correspond à\u00a0«\u00a0ZzQq\u00a0».',
      'Aucune langue ne correspond à\u00a0«\u00a0ZzQq\u00a0».',
    ],
    ['pt', 'Nenhum país corresponde a «ZzQq».', 'Nenhum idioma corresponde a «ZzQq».'],
  ])('uses the settled country and language messages in %s', (locale, country, language) => {
    const translated = i18n.getFixedT(locale);
    expect(pickerNoMatch('countryCode', ' ZzQq ', 0, translated)).toBe(country);
    expect(pickerNoMatch('locale', ' ZzQq ', 0, translated)).toBe(language);
  });

  it.each(['en', 'es', 'fr', 'pt'])('uses the Account and event messages in %s', (locale) => {
    const translated = i18n.getFixedT(locale);
    const typed = 'ZzQq';

    expect(pickerNoMatch('timezone', typed, 0, translated)).toBe(
      translated('timeZone.noneMatch', { typed }),
    );
    expect(pickerNoMatch('currency', typed, 0, translated)).toBe(
      translated('eventEdit.noCurrency', { typed }),
    );
  });

  it('says nothing for a cleared search, one of only spaces, or one that finds some', () => {
    expect(pickerNoMatch('countryCode', '', 0, t)).toBeNull();
    expect(pickerNoMatch('currency', '   ', 0, t)).toBeNull();
    expect(pickerNoMatch('timezone', 'Lagos', 1, t)).toBeNull();
  });
});
