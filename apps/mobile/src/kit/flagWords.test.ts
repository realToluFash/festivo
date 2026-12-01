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
  it('words allergies, the other allergy, diets and the other diet in that order', () => {
    expect(
      flagWords(i18n.t, {
        allergens: ['peanuts'],
        allergenOther: 'Kiwi',
        diet: ['halal'],
        dietOther: 'No pork',
      }),
    ).toEqual(['Peanut allergy', 'Other allergy · Kiwi', 'Halal', 'No pork']);
  });

  it('draws the other allergy as one flag with what it is, never as two', () => {
    expect(
      flagWords(i18n.t, {
        allergens: ['peanuts', 'other'],
        allergenOther: 'kiwi',
        diet: [],
        dietOther: null,
      }),
    ).toEqual(['Peanut allergy', 'Other allergy · kiwi']);
    expect(
      flagWords(i18n.t, { allergens: ['other'], allergenOther: null, diet: [], dietOther: null }),
    ).toEqual(['Other allergy']);
  });

  it('leaves out an empty other allergy or diet, so no blank flag line shows', () => {
    expect(
      flagWords(i18n.t, { allergens: [], allergenOther: '', diet: [], dietOther: '' }),
    ).toEqual([]);
  });
});
