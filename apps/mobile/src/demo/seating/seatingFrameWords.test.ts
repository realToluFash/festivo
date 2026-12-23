import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import fr from '../../i18n/locales/fr.json';
import { seatingFrameWordsOf } from './seatingFrameWords.ts';

const i18n = createInstance();

beforeAll(async () => {
  await i18n.init({
    resources: { en: { translation: en }, fr: { translation: fr } },
    lng: 'en',
    interpolation: { escapeValue: false },
  });
});

describe('Seating’s summary line and Print follow the frame’s locale (sc-3983, qa’s #195768)', () => {
  it('reads the French frame in the app’s fr words', () => {
    const words = seatingFrameWordsOf('fr', i18n.getFixedT('fr'));

    expect(words.summary(13, 84, 96, 36)).toBe('13 tables · 84 sur 96 placés · 36 places libres');
    expect(words.print).toBe('Imprimer');
  });

  it('keeps the demo’s English in the English frame', () => {
    const words = seatingFrameWordsOf('en', i18n.getFixedT('en'));

    expect(words.summary(13, 84, 96, 36)).toBe('13 tables · 84 of 96 seated · 36 seats free');
    expect(words.print).toBe('Print');
  });
});
