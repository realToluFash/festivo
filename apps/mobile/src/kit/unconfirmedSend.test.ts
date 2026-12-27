import { ApiError, ApiUnreachableError, type GuestMessageDetails } from '@soirely/api-client';
import { NotReached } from '@soirely/domain';
import i18next, { type TFunction } from 'i18next';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import en from '../i18n/locales/en.json';
import { BLANK, answering, sendKey, sendProblem } from './guestMessages.ts';
import {
  NeverLeft,
  foundLine,
  lookUp,
  mayBeAccepted,
  sendKept,
  withoutPending,
} from './unconfirmedSend.ts';

const refusal = (status: number) => new ApiError({ type: 'about:blank', title: '', status });

describe('a send whose answer was lost (sc-203546)', () => {
  it.each([
    ['no answer in time', new NotReached(), true],
    [
      'the connection dropped',
      new ApiUnreachableError(new TypeError('Network request failed')),
      true,
    ],
    ['a gateway answered', refusal(502), true],
    ['a request timeout', refusal(408), true],
    ['the sign-in could not be renewed first', new ApiUnreachableError(), false],
    ['a refusal', refusal(422), false],
    ['lost access', refusal(403), false],
    ['Soirely’s stop', refusal(409), false],
    ['offline before it left', new NeverLeft(), false],
  ])('%s: may be accepted is %s', (_, error, may) => {
    expect(mayBeAccepted(error)).toBe(may);
  });

  it('is kept on the device before it leaves', async () => {
    const order: string[] = [];
    await sendKept(
      async () => true,
      async () => void order.push('kept'),
      async () => void order.push('sent'),
    );

    expect(order).toEqual(['kept', 'sent']);
  });

  it('neither leaves nor is kept offline, and reads as the offline failure', async () => {
    const keep = vi.fn(async () => {});
    const attempt = vi.fn(async () => {});
    const error: unknown = await sendKept(async () => false, keep, attempt).catch(
      (failed: unknown) => failed,
    );

    expect(keep).not.toHaveBeenCalled();
    expect(attempt).not.toHaveBeenCalled();
    expect(sendProblem(error).kind).toBe('lost');
    expect(mayBeAccepted(error)).toBe(false);
  });

  it('goes when the connection cannot be read', async () => {
    const attempt = vi.fn(async () => 'sent');

    await expect(
      sendKept(
        () => Promise.reject(new Error('no module')),
        async () => {},
        attempt,
      ),
    ).resolves.toBe('sent');
  });

  it('holds the check as an unanswered Send does', () => {
    expect(answering({ notSent: null, unsure: { tries: 1, looking: false } })).toBe(true);
  });

  it('says no more for a lookup that failed than for one that found nothing', async () => {
    await expect(lookUp(() => Promise.reject(new NotReached()))).resolves.toEqual({
      state: 'unknown',
    });
    await expect(lookUp(() => Promise.reject(refusal(500)))).resolves.toEqual({ state: 'unknown' });
    await expect(lookUp(() => Promise.resolve({ state: 'refused' }))).resolves.toEqual({
      state: 'refused',
    });
  });

  it.each([403, 404])('stops at lost access (%s)', async (status) => {
    await expect(lookUp(() => Promise.reject(refusal(status)))).resolves.toEqual({
      state: 'forbidden',
    });
  });

  it('shows one row for an attempt the list already has', () => {
    const rows = [{ id: 'a', attempt: 'k1' }, { id: 'b', attempt: 'k2' }, { id: 'c' }];

    expect(withoutPending(rows, new Set(['k1'])).map((row) => row.id)).toEqual(['b', 'c']);
    expect(withoutPending(rows, new Set(['']))).toEqual(rows);
  });

  it('mints a new key for the Send after Soirely closed the old one', () => {
    const written = { ...BLANK, message: 'Hello' };
    const first = sendKey(null, written, () => 'one');

    expect(sendKey(first, written, () => 'two').key).toBe('one');
    expect(sendKey({ ...first, of: '' }, written, () => 'two').key).toBe('two');
  });
});

describe('what Check status found, said as its record opens (sc-203546)', () => {
  let t: TFunction;

  beforeAll(async () => {
    const i18n = i18next.createInstance();
    await i18n.init({
      lng: 'en',
      resources: { en: { translation: en } },
      interpolation: { escapeValue: false },
    });
    t = i18n.t.bind(i18n);
  });

  const found = (over: Partial<GuestMessageDetails>) =>
    foundLine(
      {
        state: 'sent',
        sending: false,
        reached: 1,
        deliveries: [{ guestId: 'one' }, { guestId: 'two' }],
        endedAt: null,
        cancelledBy: null,
        reason: null,
        ...over,
      } as GuestMessageDetails,
      t,
      { timeZone: 'Africa/Lagos', clockLocale: 'en', locale: 'en-GB', organisation: 'Ade Events' },
    );

  it('says how far a sent message got, in its receipt’s words', () => {
    expect(found({})).toBe('Reached 1 of 2');
    expect(found({ sending: true })).toBe('Sending… · Reached 1 of 2 so far');
    expect(found({ sending: true, reached: 0 })).toBe('Sending…');
    expect(found({ noRecipientsLeft: true })).toBe('No recipients remain on the guest list');
  });

  it('says that nobody matched, and when', () => {
    expect(found({ state: 'nobody_matched', endedAt: '2026-12-24T09:00:00Z' })).toMatch(
      /^At 10:00.* no guest matched its conditions, so it sent nothing\.$/u,
    );
  });

  it('says who cancelled it', () => {
    expect(
      found({ state: 'cancelled', cancelledBy: 'Ada', endedAt: '2026-12-24T09:00:00Z' }),
    ).toMatch(/^Cancelled by Ada at 10:00.*\. It was not sent\.$/u);
  });

  it('leaves a countdown to say its own seconds', () => {
    expect(found({ state: 'countdown' })).toBeNull();
  });
});
