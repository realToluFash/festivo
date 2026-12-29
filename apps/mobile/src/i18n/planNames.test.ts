import { getFixedT } from 'i18next';
import { beforeAll, expect, it, vi } from 'vitest';

import { initI18n } from './index.ts';

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null },
}));
vi.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: 'en-GB' }] }));

beforeAll(async () => {
  await initI18n();
});

it.each([
  ['en', 'Free', 'Plan'],
  ['es', 'Gratuito', 'Plan'],
  ['fr', 'Gratuit', 'Forfait'],
  ['pt', 'Gratuito', 'Plano'],
])('loads the %s plan name alongside the Plan settings title', (locale, planName, title) => {
  const t = getFixedT(locale);

  expect(t('plan.name.free', { fallbackLng: false })).toBe(planName);
  expect(t('plan.title', { fallbackLng: false })).toBe(title);
});
