// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

import { initI18n, setLanguage } from './i18n/index.ts';
import { startZoneCities, useDateTitle } from './zoneCities.ts';

const CITIES: Record<string, Record<string, string>> = vi.hoisted(() => ({
  en: { 'Europe/Lisbon': 'Lisbon', 'Africa/Cairo': 'Cairo' },
  es: { 'Europe/Lisbon': 'Lisboa', 'Africa/Cairo': 'El Cairo' },
  fr: { 'Europe/Lisbon': 'Lisbonne', 'Africa/Cairo': 'Le Caire' },
  pt: { 'Europe/Lisbon': 'Lisboa', 'Africa/Cairo': 'Cairo' },
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  },
}));
vi.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: 'en-GB' }] }));
vi.mock('./api.ts', () => ({
  api: {
    timezones: async (language: string) =>
      Object.entries(CITIES[language] ?? {}).map(([id, city]) => ({ id, city })),
  },
}));

beforeAll(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  await initI18n();
  await startZoneCities();
});
afterAll(() => vi.unstubAllGlobals());

function over(timeZone: string): string {
  const host = document.createElement('div');
  const root = createRoot(host);
  const Title = () => useDateTitle(timeZone)('Starts').title;
  act(() => root.render(<Title />));
  const words = host.textContent;
  act(() => root.unmount());

  return words;
}

it.each([
  ['en', 'Buenos Aires time', 'Lisbon time', 'Cairo time'],
  ['es', 'Hora de Buenos Aires', 'Hora de Lisboa', 'Hora de El Cairo'],
  ['fr', 'Heure de Buenos Aires', 'Heure de Lisbonne', 'Heure du Caire'],
  ['pt', 'Hora de Buenos Aires', 'Hora de Lisboa', 'Hora do Cairo'],
] as const)(
  'names the Time zone field’s city over an event’s date: %s (sc-221460)',
  async (language, buenosAires, lisbon, cairo) => {
    await act(() => setLanguage(language));

    expect(over('America/Argentina/Buenos_Aires')).toBe(buenosAires);
    expect(over('Europe/Lisbon')).toBe(lisbon);
    expect(over('Africa/Cairo')).toBe(cairo);
    expect(over('')).toBe('Starts');
  },
);
