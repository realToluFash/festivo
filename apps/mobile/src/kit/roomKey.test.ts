import { createInstance } from 'i18next';
import { describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';

import { KEY_WORDS, keyLine } from './roomKey.ts';

const CATALOGUES = { en, es, fr, pt };

async function keyIn(lng: keyof typeof CATALOGUES): Promise<string[]> {
  const i18n = createInstance();
  await i18n.init({
    lng,
    resources: { [lng]: { translation: CATALOGUES[lng] } },
    interpolation: { escapeValue: false },
  });
  const t = i18n.getFixedT(lng);

  return [
    ...KEY_WORDS.map((word) => keyLine(t, word, 20)),
    t('service.room.key.request'),
    t('service.room.key.flaggedMeans'),
  ];
}

describe("Service's Key says what Behind and the flag mean, in words (sc-119118)", () => {
  it.each(['en', 'es', 'fr', 'pt'] as const)('has no placeholder in %s', async (lng) => {
    for (const line of await keyIn(lng)) {
      expect(line).not.toMatch(/[{}]/u);
      expect(line).not.toMatch(/^service\./u);
    }
  });

  it('says when a table is Behind, with the minute the API sends, and what the flag counts', async () => {
    const lines = await keyIn('en');

    expect(lines[0]).toBe('Behind: waiting 20 min or more, nothing on its way');
    expect(lines.at(-1)).toBe('Flagged: the number of guests with a flag still to serve');
  });

  it('writes the minute in the language’s number format', async () => {
    const i18n = createInstance();
    await i18n.init({ lng: 'en', resources: { en: { translation: en } } });

    expect(keyLine(i18n.t, 'behind', 1200)).toBe(
      'Behind: waiting 1,200 min or more, nothing on its way',
    );
  });
});
