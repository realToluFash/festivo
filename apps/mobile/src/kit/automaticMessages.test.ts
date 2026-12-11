import { ApiError, ApiUnreachableError, type AutomaticMessageRow } from '@soirely/api-client';
import { createInstance, type TFunction } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import {
  confirmWords,
  entryLineOf,
  pressOf,
  rowView,
  saidWords,
  switchRefusal,
} from './automaticMessages.ts';

let t: TFunction;

beforeAll(async () => {
  const i18n = createInstance();
  await i18n.init({
    resources: { en: { translation: en } },
    lng: 'en',
    interpolation: { escapeValue: false },
  });
  t = i18n.t;
});

const ROW: AutomaticMessageRow = {
  key: 'reminders',
  on: true,
  available: true,
  unavailable: false,
  noReplyBy: false,
  time: '10:00',
  next: { date: '2026-12-04', count: 61 },
  waiting: 130,
};

const card = (row: Partial<AutomaticMessageRow> = {}, published = true) => ({
  published,
  rows: [{ ...ROW, ...row }],
});

const refusal = (status: number) =>
  new ApiError({ type: 'about:blank', title: 'Said by the API', status });

describe('the Messages list’s Automatic messages row (sc-3974)', () => {
  it('names the one switch and whether it is on', () => {
    expect(entryLineOf(t, { kind: 'loaded', card: card() })).toBe('Reminders to answer · On');
    expect(entryLineOf(t, { kind: 'loaded', card: card({ on: false }) })).toBe(
      'Reminders to answer · Off',
    );
  });

  it('never names Before you come', () => {
    expect(entryLineOf(t, { kind: 'loaded', card: card() })).not.toContain('Before you come');
  });

  it('reads Off while the row is unavailable, whatever was stored', () => {
    expect(
      entryLineOf(t, { kind: 'loaded', card: card({ available: false, unavailable: true }) }),
    ).toBe('Reminders to answer · Off');
  });

  it('says the card’s draft line while the event is a draft', () => {
    expect(
      entryLineOf(t, { kind: 'loaded', card: card({ on: false, available: false }, false) }),
    ).toBe('These are off while the event is a draft, and turn on when you publish it.');
  });

  it('has no line while the card loads or has failed to', () => {
    expect(entryLineOf(t, { kind: 'loading' })).toBeUndefined();
    expect(entryLineOf(t, { kind: 'failed' })).toBeUndefined();
  });
});

describe('the Reminders to answer row (sc-3974)', () => {
  it('says when, the limit and the send time', () => {
    const view = rowView(t, ROW, 'en-GB', true);

    expect(view.name).toBe('Reminders to answer');
    expect(view.when).toContain('3 days before replies close.');
    expect(view.limit).toBe('At most one a day and four per event to each guest.');
    expect(view.time).toBe('Sent at 10:00, the event’s time.');
  });

  it('asks Maybe guests 14 days before the event with no reply-by date', () => {
    expect(rowView(t, { ...ROW, noReplyBy: true }, 'en-GB', true).when).toContain(
      '14 days before the event.',
    );
  });

  it('says the next send only while on, counting guests', () => {
    expect(rowView(t, ROW, 'en-US', true).next).toBe(
      'Next on Friday, Dec 4, to 61 guests as things stand.',
    );
    expect(rowView(t, { ...ROW, next: { date: '2026-12-04', count: 1 } }, 'en-US', true).next).toBe(
      'Next on Friday, Dec 4, to 1 guest as things stand.',
    );
    expect(rowView(t, { ...ROW, next: { date: '2026-12-04', count: 0 } }, 'en-US', true).next).toBe(
      'Next on Friday, Dec 4, to nobody as things stand.',
    );
    expect(rowView(t, { ...ROW, on: false }, 'en-US', true).next).toBeNull();
    expect(rowView(t, { ...ROW, next: null }, 'en-US', true).next).toBeNull();
  });

  it('shows the next send again once switched back on', () => {
    const off = rowView(t, { ...ROW, on: false }, 'en-US', true);
    const on = rowView(t, ROW, 'en-US', true);

    expect(off.shownOn).toBe(false);
    expect(off.next).toBeNull();
    expect(on.shownOn).toBe(true);
    expect(on.next).not.toBeNull();
  });

  it('asks for a reply-by date when unavailable, and cannot be pressed', () => {
    const view = rowView(
      t,
      { ...ROW, available: false, unavailable: true, noReplyBy: true, next: null },
      'en-GB',
      true,
    );

    expect(view.unavailable).toBe('Set a reply-by date to use this.');
    expect(view.shownOn).toBe(false);
    expect(view.disabled).toBe(true);
    expect(view.next).toBeNull();
  });

  it('cannot be pressed while a draft', () => {
    expect(rowView(t, { ...ROW, on: false, available: false }, 'en-GB', true).disabled).toBe(true);
    expect(pressOf({ ...ROW, on: false, available: false }, true)).toEqual({ kind: 'none' });
  });

  it('without messages.manage shows On and says why it cannot be pressed', () => {
    const view = rowView(t, ROW, 'en-GB', false);

    expect(view.shownOn).toBe(true);
    expect(view.disabled).toBe(true);
    expect(view.hint).toBe(
      `Only someone who can change Messages can turn these on or off. ${view.when}`,
    );
    expect(pressOf(ROW, false)).toEqual({ kind: 'none' });
  });

  it('with messages.manage gives the when line as its hint', () => {
    const view = rowView(t, ROW, 'en-GB', true);

    expect(view.disabled).toBe(false);
    expect(view.hint).toBe(view.when);
  });
});

describe('pressing the switch (sc-3974)', () => {
  it('asks before turning off with messages waiting', () => {
    expect(pressOf(ROW, true)).toEqual({ kind: 'confirm' });
    expect(confirmWords(t, 130)).toEqual({
      title: 'Turn off reminders to answer?',
      body: 'The 130 messages waiting to go are cancelled.',
    });
    expect(confirmWords(t, 1).body).toBe('The message waiting to go is cancelled.');
  });

  it('turns off at once with nothing waiting', () => {
    expect(pressOf({ ...ROW, waiting: 0 }, true)).toEqual({ kind: 'switch', on: false });
  });

  it('turns on at once', () => {
    expect(pressOf({ ...ROW, on: false }, true)).toEqual({ kind: 'switch', on: true });
  });

  it('says the switch’s new state', () => {
    expect(saidWords(t, true)).toBe('Reminders to answer is on.');
    expect(saidWords(t, false)).toBe('Reminders to answer is off.');
  });

  it('reads a 403 or 409 in the API’s words and anything else as nothing', () => {
    expect(switchRefusal(refusal(403))).toBe('Said by the API');
    expect(switchRefusal(refusal(409))).toBe('Said by the API');
    expect(switchRefusal(refusal(500))).toBeNull();
    expect(switchRefusal(new ApiUnreachableError())).toBeNull();
  });
});
