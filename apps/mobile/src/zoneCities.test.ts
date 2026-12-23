import { describe, expect, it, vi } from 'vitest';

import { currentLocale, initI18n, setLanguage } from './i18n/index.ts';
import { startZoneCities } from './zoneCities.ts';

const LISBON: Record<string, string> = { en: 'Lisbon', fr: 'Lisbonne' };
const held = vi.hoisted(() => ({ answer: () => {} }));
const timezones = vi.hoisted(() =>
  vi.fn(async (language: string) => {
    if (language === 'fr') await new Promise<void>((done) => (held.answer = done));

    return [{ id: 'Europe/Lisbon', city: LISBON[language] }];
  }),
);

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  },
}));
vi.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: 'en-GB' }] }));
vi.mock('./api.ts', () => ({ api: { timezones } }));

describe('the event’s city after a language change (sc-120018)', () => {
  it('keeps the old language shown until the new language’s cities are in', async () => {
    await initI18n();
    await startZoneCities();

    const changing = setLanguage('fr');
    await vi.waitFor(() => expect(timezones).toHaveBeenCalledWith('fr'));
    expect(currentLocale()).toBe('en');

    held.answer();
    await changing;

    expect(currentLocale()).toBe('fr');
  });
});
