import { createInstance } from 'i18next';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';

import { budgetAsOf } from './budgetAge.ts';

const i18n = createInstance();
void i18n.init({
  lng: 'en',
  resources: { en: { translation: en } },
  interpolation: { escapeValue: false },
});
const t = i18n.t.bind(i18n);

/** 06:01 in London, the event's zone, as the API sends it. */
const READ = '2030-11-10T06:01:00+00:00';
const NOW = new Date('2030-11-10T06:13:00Z');

describe("the budget's as-of time on a device in Lagos, for a London event (sc-163260)", () => {
  const was = process.env.TZ;

  beforeAll(() => {
    process.env.TZ = 'Africa/Lagos';
  });

  afterAll(() => {
    if (was == null) delete process.env.TZ;
    else process.env.TZ = was;
  });

  it("reads the figures' time on the device's clock", () => {
    expect(budgetAsOf(t, READ, NOW, 'en-GB', { notUpdated: false, of: 'figures' })).toBe(
      'No connection. Figures as of 07:01, 12 minutes ago.',
    );
  });

  it("reads the payments' time on the device's clock when they did not update", () => {
    expect(budgetAsOf(t, new Date(READ), NOW, 'en-GB', { notUpdated: true, of: 'payments' })).toBe(
      'The payments did not update. Payments as of 07:01, 12 minutes ago.',
    );
  });
});
