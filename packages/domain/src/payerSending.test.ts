import { describe, expect, it } from 'vitest';

import { type PayerSendingInput, sendingLine, sendingOf, sendsFirst } from './payerSending.ts';

const t = (key: string, values?: Record<string, string | number>) =>
  values == null || Object.keys(values).length === 0 ? key : `${key} ${JSON.stringify(values)}`;

const state = (fields: Partial<PayerSendingInput>): PayerSendingInput => ({
  state: 'never',
  opens: 0,
  lastOpenedAt: null,
  passphrase: false,
  ...fields,
});

describe("a payer's link state (sc-1300)", () => {
  it('says never sent, sent and not opened, and nothing once every link has ended', () => {
    expect(sendingLine(t, state({}), 'Europe/London', 'en-GB')).toBe('notSent');
    expect(sendingLine(t, state({ state: 'sent' }), 'Europe/London', 'en-GB')).toBe(
      'sentNotOpened',
    );
    expect(sendingLine(t, state({ state: 'ended' }), 'Europe/London', 'en-GB')).toBeNull();
    expect(
      sendingLine(t, state({ state: 'ended', passphrase: true }), 'Europe/London', 'en-GB'),
    ).toBeNull();
  });

  it('counts the opens and gives the last in the event’s zone on the 24-hour clock', () => {
    const opened = state({ state: 'opened', opens: 3, lastOpenedAt: '2030-11-09T21:14:00Z' });

    expect(sendingLine(t, opened, 'Europe/London', 'en-GB')).toMatch(
      /^opened \{"count":3,"day":".+","time":"21:14"\}$/u,
    );
    expect(sendingLine(t, opened, 'America/New_York', 'en-GB')).toMatch(/"time":"16:14"/u);
  });

  it('adds the passphrase to whichever line the state has', () => {
    expect(sendingLine(t, state({ state: 'sent', passphrase: true }), 'UTC', 'en-GB')).toBe(
      'asksPassphrase {"line":"sentNotOpened"}',
    );
  });

  it('makes a link when none is live, and shares the live one again otherwise', () => {
    expect(sendsFirst(state({}))).toBe(true);
    expect(sendsFirst(state({ state: 'ended' }))).toBe(true);
    expect(sendsFirst(state({ state: 'sent' }))).toBe(false);
    expect(sendsFirst(state({ state: 'opened', opens: 2 }))).toBe(false);
  });

  it('reads what Send shared as sent until it is opened', () => {
    const link = { opens: 0, lastOpenedAt: null, passphrase: false };

    expect(sendingOf(link).state).toBe('sent');
    expect(sendingOf({ ...link, opens: 2, lastOpenedAt: '2030-11-02T10:00:00Z' })).toEqual({
      state: 'opened',
      opens: 2,
      lastOpenedAt: '2030-11-02T10:00:00Z',
      passphrase: false,
    });
  });
});
