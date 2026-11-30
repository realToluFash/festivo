import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import { flagWords } from './flagWords.ts';

const i18n = createInstance();

beforeAll(async () => {
  await i18n.init({
    resources: { en: { translation: en } },
    lng: 'en',
    interpolation: { escapeValue: false },
  });
});

describe('flagWords', () => {
  it('words allergens, the other allergy, diets and the other diet in that order', () => {
    expect(
      flagWords(i18n.t, {
        allergens: ['peanuts'],
        allergenOther: 'Kiwi',
        diet: ['halal'],
        dietOther: 'No pork',
      }),
    ).toEqual(['Peanuts', 'Kiwi', 'Halal', 'No pork']);
  });

  it('leaves out an empty other allergy or diet, so no blank flag line shows', () => {
    expect(
      flagWords(i18n.t, { allergens: [], allergenOther: '', diet: [], dietOther: '' }),
    ).toEqual([]);
  });
});
