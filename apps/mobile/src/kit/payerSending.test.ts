import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import { sendingLine, sendingOf, sendsFirst } from './payerSending.ts';

const i18n = createInstance();
const t = i18n.t.bind(i18n);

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

describe("a payer's link state (sc-1300)", () => {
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

  it('makes a link when none is live, and shares the live one again otherwise', () => {
    expect(sendsFirst(state({}))).toBe(true);
    expect(sendsFirst(state({ state: 'ended' }))).toBe(true);
    expect(sendsFirst(state({ state: 'sent' }))).toBe(false);
    expect(sendsFirst(state({ state: 'opened', opens: 2 }))).toBe(false);
  });

  it('reads what Send shared as sent until it is opened', () => {
    const link = {
      id: 'l',
      scope: 'payer',
      category: null,
      payer: { id: 'mum', name: 'Mum' },
      endsOn: null,
      passphrase: false,
      opens: 0,
      lastOpenedAt: null,
      createdBy: 'Folake',
      createdAt: '2030-11-01T10:00:00Z',
      revokedAt: null,
      live: true,
    } as const;

    expect(sendingOf(link).state).toBe('sent');
    expect(sendingOf({ ...link, opens: 2, lastOpenedAt: '2030-11-02T10:00:00Z' })).toEqual({
      state: 'opened',
      opens: 2,
      lastOpenedAt: '2030-11-02T10:00:00Z',
      passphrase: false,
    });
  });
});
