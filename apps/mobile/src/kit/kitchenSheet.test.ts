import { ApiError, ApiUnreachableError, type FinalNumbers } from '@soirely/api-client';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import {
  KITCHEN_START,
  type Kitchen,
  type KitchenAction,
  attemptWords,
  canGive,
  copyLine,
  dueDay,
  pressOutcome,
  reduceKitchen,
  verbOf,
} from './kitchenSheet.ts';

const i18n = createInstance();
beforeAll(() =>
  i18n.init({
    resources: { en: { translation: en } },
    lng: 'en',
    interpolation: { escapeValue: false },
  }),
);

const copy = (id: string, by = 'Ada Obi') => ({ id, recordedAt: '2026-12-24T16:05:00Z', by });
const final = (...ids: string[]) =>
  ({ due: '2026-12-28', copies: ids.map((id) => copy(id)) }) as unknown as FinalNumbers;
const after = (from: Kitchen, ...actions: KitchenAction[]) => actions.reduce(reduceKitchen, from);
const READY = after(KITCHEN_START, { type: 'loaded', final: final('c1'), unresolved: false });
const PRESSED = after(READY, { type: 'ask' }, { type: 'press' });
const CHECKING = after(PRESSED, { type: 'lost' });
const UNKNOWN = after(CHECKING, { type: 'checkFailed' });

describe('Kitchen sheet (sc-209019)', () => {
  it('withholds Give until the page has loaded', () => {
    expect(canGive(KITCHEN_START)).toBe(false);
    expect(canGive(after(KITCHEN_START, { type: 'loadFailed' }))).toBe(false);
    expect(after(KITCHEN_START, { type: 'ask' }).asking).toBe(false);
    expect(canGive(READY)).toBe(true);
  });

  it('cannot be closed, nor pressed again, while the PDF is made', () => {
    expect(PRESSED).toMatchObject({ asking: true, attempt: 'making' });
    expect(after(PRESSED, { type: 'keep' })).toBe(PRESSED);
    expect(after(PRESSED, { type: 'press' })).toBe(PRESSED);
  });

  it('closes on a recorded copy, and offers Try again on a confirmed failure', () => {
    expect(after(PRESSED, { type: 'recorded' })).toMatchObject({ asking: false, attempt: 'given' });
    const failed = after(PRESSED, { type: 'notMade' });
    expect(verbOf(failed)).toBe('tryAgain');
    expect(after(failed, { type: 'press' }).attempt).toBe('making');
  });

  it('checks a lost answer by itself, and gives nothing until it knows', () => {
    expect(verbOf(CHECKING)).toBeNull();
    expect(canGive(CHECKING)).toBe(false);
    expect(verbOf(UNKNOWN)).toBe('checkAgain');
    expect(after(UNKNOWN, { type: 'press' })).toBe(UNKNOWN);
    const closed = after(UNKNOWN, { type: 'keep' });
    expect(closed).toMatchObject({ asking: false, attempt: 'unknown' });
    expect(canGive(closed)).toBe(false);
    expect(after(closed, { type: 'ask' })).toBe(closed);
  });

  it('settles a check as saved with the copy listed, or not saved with another session’s copy named', () => {
    expect(after(CHECKING, { type: 'found', final: final('c2', 'c1') })).toMatchObject({
      asking: false,
      attempt: 'given',
      final: final('c2', 'c1'),
    });
    const same = after(CHECKING, { type: 'notSaved', final: final('c1'), after: 'c1' });
    expect(same).toMatchObject({ asking: true, attempt: 'nothing', other: null });
    expect(attemptWords(i18n.t, same, 'Africa/Lagos', 'en-GB')).toBe('This copy was not saved.');
    const other = after(CHECKING, { type: 'notSaved', final: final('c2', 'c1'), after: 'c1' });
    expect(attemptWords(i18n.t, other, 'Africa/Lagos', 'en-GB')).toMatch(
      /^This copy was not saved\. Another copy was given to the kitchen on Thursday.* at 17:05 by Ada Obi\.$/u,
    );
    expect(canGive(after(other, { type: 'keep' }))).toBe(true);
  });

  it('checks a press the app was closed on before it offers Give', () => {
    const reopened = after(KITCHEN_START, {
      type: 'loaded',
      final: final('c1'),
      unresolved: true,
    });

    expect(reopened.attempt).toBe('checking');
    expect(canGive(reopened)).toBe(false);
  });

  it('drops a settled line on coming back, and keeps an unresolved one', () => {
    expect(after(PRESSED, { type: 'recorded' }, { type: 'enter' }).attempt).toBe('none');
    expect(after(UNKNOWN, { type: 'enter' }).attempt).toBe('unknown');
    expect(after(PRESSED, { type: 'enter' })).toBe(PRESSED);
  });

  it('takes only the API’s own refusal as nothing saved', () => {
    const error = (status: number, type: string) =>
      new ApiError({
        type: `https://soirely.com/errors/${type}`,
        title: '',
        status,
      } as ConstructorParameters<typeof ApiError>[0]);

    expect(pressOutcome(error(503, 'service_unavailable'))).toBe('notMade');
    expect(pressOutcome(error(403, 'forbidden'))).toBe('notMade');
    expect(pressOutcome(error(409, 'conflict'))).toBe('closed');
    for (const status of [500, 502, 503, 504])
      expect(pressOutcome(error(status, 'internal_error'))).toBe('lost');
    expect(pressOutcome(new ApiUnreachableError())).toBe('lost');
    expect(pressOutcome(new Error('aborted'))).toBe('lost');
  });

  it('words a copy in the event’s zone and the due day as a day', () => {
    expect(copyLine(i18n.t, copy('c1') as never, 'Africa/Lagos', 'en-GB')).toMatch(
      /^Given to the kitchen on Thursday.*24 Dec.* at 17:05 by Ada Obi$/u,
    );
    expect(dueDay('2026-12-28', 'en-GB')).toMatch(/^Mon.*28 Dec$/u);
  });
});
