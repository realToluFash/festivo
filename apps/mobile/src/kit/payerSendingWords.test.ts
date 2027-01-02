import { sendingLine } from '@soirely/domain';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import { payersWords } from './payersView.ts';

const i18n = createInstance();
const t = payersWords(i18n.t.bind(i18n));

beforeAll(async () => {
  await i18n.init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
});

const state = (fields: Partial<Parameters<typeof sendingLine>[1]>) => ({
  state: 'never' as const,
  opens: 0,
  lastOpenedAt: null,
  passphrase: false,
  ...fields,
});

describe("a payer's link state in the app's English (sc-1300)", () => {
  it('says never sent, sent and not opened, and nothing once every link has ended', () => {
    expect(sendingLine(t, state({}), 'Europe/London', 'en-GB')).toBe('Not sent yet.');
    expect(sendingLine(t, state({ state: 'sent' }), 'Europe/London', 'en-GB')).toBe(
      'Sent, not opened yet.',
    );
    expect(sendingLine(t, state({ state: 'ended' }), 'Europe/London', 'en-GB')).toBeNull();
  });

  it('counts the opens and gives the last in the event’s zone on the 24-hour clock, with the passphrase line', () => {
    const opened = state({
      state: 'opened',
      opens: 3,
      lastOpenedAt: '2030-11-09T21:14:00Z',
      passphrase: true,
    });

    expect(sendingLine(t, opened, 'Europe/London', 'en-GB')).toMatch(
      /^Opened 3 times\. Last on .+ at 21:14\. Asks for a passphrase\.$/u,
    );
    expect(sendingLine(t, { ...opened, opens: 1 }, 'America/New_York', 'en-GB')).toMatch(
      /^Opened once\. Last on .+ at 16:14\. Asks for a passphrase\.$/u,
    );
  });
});
