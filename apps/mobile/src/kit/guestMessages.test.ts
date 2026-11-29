import { ApiError, ApiUnreachableError, type GuestMessageRow } from '@soirely/api-client';
import { NotReached, TOKEN_CLOSE, TOKEN_OPEN } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import {
  BLANK,
  deliveryLines,
  firstOver,
  inputOf,
  messageTitle,
  missedBy,
  rowLine,
  sendKey,
  sendProblem,
  toWords,
} from './guestMessages.ts';

const t = ((key: string, values?: Record<string, unknown>) =>
  values == null ? key : `${key} ${Object.values(values).join(' ')}`) as unknown as TFunction;

const refusal = (status: number, violations: { propertyPath: string; code?: string }[] = []) =>
  new ApiError({
    type: 'about:blank',
    title: 'Said by the API',
    status,
    violations: violations.map(({ propertyPath, code = 'invalid' }) => ({
      propertyPath,
      code,
      message: `about ${propertyPath}`,
    })),
  });

describe('what To sends (sc-32077)', () => {
  it('sends All guests, and each other choice as the web’s condition', () => {
    const written = { ...BLANK, message: 'Hello' };

    expect(inputOf(written)).toEqual({ audience: 'all', subject: null, message: 'Hello' });
    expect(inputOf({ ...written, to: 'coming' })).toMatchObject({
      audience: 'conditions',
      conditions: [{ type: 'coming' }],
    });
    expect(inputOf({ ...written, to: 'notReplied', subject: '  ' })).toMatchObject({
      audience: 'conditions',
      conditions: [{ type: 'notReplied' }],
      subject: null,
    });
  });
});

describe('Try again after a lost answer (sc-32077)', () => {
  let minted = 0;
  const mint = () => `key-${(minted += 1)}`;

  it('keeps the key for the same message and takes a new one for a changed one', () => {
    const written = { ...BLANK, message: 'Parking is at the back' };
    const first = sendKey(null, written, mint);

    expect(sendKey(first, { ...written }, mint).key).toBe(first.key);
    expect(sendKey(first, { ...written, to: 'coming' }, mint).key).not.toBe(first.key);
    expect(sendKey(first, { ...written, message: 'Changed' }, mint).key).not.toBe(first.key);
  });
});

describe('a refused check or Send (sc-32077)', () => {
  it('reads no answer as lost', () => {
    for (const error of [new TypeError('x'), new NotReached(), new ApiUnreachableError('down')])
      expect(sendProblem(error)).toEqual({ kind: 'lost' });
  });

  it('reads a choice that reaches nobody, with conditions or an event with no guests', () => {
    expect(
      sendProblem(refusal(422, [{ propertyPath: 'conditions', code: 'nobody_matches' }])),
    ).toEqual({ kind: 'nobody' });
    expect(sendProblem(refusal(422, [{ propertyPath: 'audience', code: 'no_guests' }]))).toEqual({
      kind: 'nobody',
    });
  });

  it('puts a field’s 422 on its field, and says the rest over the composer', () => {
    expect(sendProblem(refusal(422, [{ propertyPath: 'message' }]))).toEqual({
      kind: 'fields',
      message: 'about message',
    });
    expect(sendProblem(refusal(403))).toMatchObject({ line: 'failRole' });
    expect(sendProblem(refusal(404))).toMatchObject({ line: 'failDeleted' });
    expect(sendProblem(refusal(409))).toMatchObject({ line: null, said: 'Said by the API' });
    expect(sendProblem(refusal(500))).toMatchObject({ line: 'failRefused' });
  });
});

describe('the limits (sc-32077)', () => {
  it('lets 150 and 10,000 code points through, and not one more', () => {
    const at = { ...BLANK, subject: ` ${'👍'.repeat(150)} `, message: 'a'.repeat(10_000) };

    expect(firstOver(at)).toBeNull();
    expect(firstOver({ ...at, subject: 'a'.repeat(151) })).toBe('subject');
    expect(firstOver({ ...at, message: 'a'.repeat(10_001) })).toBe('message');
    expect(firstOver({ ...at, subject: 'a'.repeat(151), message: 'a'.repeat(10_001) })).toBe(
      'subject',
    );
  });
});

describe('a sent message in the list (sc-32077)', () => {
  const row: GuestMessageRow = {
    id: 'm1',
    subject: null,
    firstLine: `${TOKEN_OPEN}date${TOKEN_CLOSE} {as typed}`,
    audience: 'conditions',
    conditions: [{ type: 'coming' }],
    channels: ['email'],
    sentBy: 'Amina',
    sentAt: '2026-11-29T09:00:00Z',
    reached: 3,
    deliveries: 5,
    sending: false,
    follows: null,
  };

  it('is named by its first line, a token as its word and a typed brace kept', () => {
    expect(messageTitle(t, row)).toBe('eventMessages.token.date {as typed}');
  });

  it('says whom it went to, how far it got and how many it missed', () => {
    expect(toWords(t, row)).toBe('eventMessages.toAudience eventMessages.coming');
    expect(rowLine(t, row)).toContain('eventMessages.reached 3 5');
    expect(missedBy(row)).toBe(2);
    expect(missedBy({ ...row, sending: true })).toBe(0);
    expect(rowLine(t, { ...row, sending: true })).toContain('eventMessages.reachedSoFar 3 5');
  });

  it('shows an address only where the API gave one', () => {
    const delivery = {
      guestId: 'g1',
      name: 'Kofi',
      channel: 'email' as const,
      state: 'bounced' as const,
      reason: null,
      code: '5.1.1',
      at: null,
    };

    expect(deliveryLines(t, delivery, String)).toEqual(['eventMessages.doesntExist (5.1.1)']);
    expect(deliveryLines(t, { ...delivery, address: 'kofi@example.com' }, String)).toContain(
      'kofi@example.com',
    );
  });
});
