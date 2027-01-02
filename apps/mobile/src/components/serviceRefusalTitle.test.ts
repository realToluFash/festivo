import { createInstance } from 'i18next';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import { serviceRefusalTitle } from './serviceRefusalTitle.ts';

const i18n = createInstance();
const tab = readFileSync(join('src', 'components', 'ServiceTab.tsx'), 'utf8');

beforeAll(async () => {
  await i18n.init({
    resources: { en: { translation: en }, es: { translation: es } },
    lng: 'en',
  });
});

describe('a refused threshold names the course as a word in the sentence (sc-4009)', () => {
  it('lowercases the course name in the threshold refusal title', () => {
    expect(serviceRefusalTitle(i18n.t, 'en', 'threshold', 'Main')).toBe(
      'The threshold for main was not changed.',
    );
    expect(serviceRefusalTitle(i18n.getFixedT('es'), 'es', 'threshold', 'Dessert')).toBe(
      'No se ha cambiado el umbral de dessert.',
    );
  });

  it('titles the Service tab’s refusal card through it', () => {
    expect(tab).toContain('title={serviceRefusalTitle(t, language, refusal.at, refusal.course)}');
  });
});
