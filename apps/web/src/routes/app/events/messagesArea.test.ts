import type {
  GuestMessageDetails,
  GuestMessageRow,
  GuestMessageSummary,
} from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { firstRefused, refusalsOf, withCounting } from './messagesArea.ts';

const all = { kind: 'all' } as const;

describe('refusalsOf', () => {
  it('refuses a blank message, spaces only included', () => {
    expect(refusalsOf(all, '', '  \n ')).toEqual({ message: 'enterMessage' });
  });

  it('holds the limits at 150 and 10,000, the ends trimmed, an emoji counted once', () => {
    expect(refusalsOf(all, ` ${'s'.repeat(150)} `, 'Hi')).toEqual({});
    expect(refusalsOf(all, 's'.repeat(151), 'Hi')).toEqual({ subject: 'subjectTooLong' });
    expect(refusalsOf(all, '👍'.repeat(150), 'Hi')).toEqual({});
    expect(refusalsOf(all, '', 'm'.repeat(10_000))).toEqual({});
    expect(refusalsOf(all, '', 'm'.repeat(10_001))).toEqual({ message: 'messageTooLong' });
  });

  it('refuses every failing field at once, focus going to the first in the form', () => {
    const refusals = refusalsOf({ kind: 'chosen', ids: [] }, 's'.repeat(151), '');

    expect(refusals).toEqual({
      who: 'chooseOne',
      subject: 'subjectTooLong',
      message: 'enterMessage',
    });
    expect(firstRefused(refusals)).toBe('who');
    expect(firstRefused({ message: 'enterMessage', subject: 'subjectTooLong' })).toBe('subject');
  });
});

describe('withCounting (qa2 #166521 on sc-134137)', () => {
  const summary: Omit<GuestMessageSummary, 'id' | 'follows'> = {
    subject: null,
    firstLine: 'Doors at six',
    audience: 'all',
    conditions: null,
    channels: ['email'],
    sentBy: 'Ada',
    sentAt: '2026-12-13T18:00:00Z',
    reached: 0,
    sending: false,
    state: 'countdown',
    goes: 'countdown',
    goesAt: null,
    sendsAt: '2026-12-13T18:00:13Z',
    countdownShownAt: null,
    wentAt: null,
    people: 2,
    paused: false,
    tooLateAfterHours: 24,
    cancelledBy: null,
    reason: null,
    endedAt: null,
    version: 1,
    kind: 'message',
  };
  const first: GuestMessageRow = {
    ...summary,
    id: 'first',
    follows: null,
    state: 'sent',
    deliveries: 2,
  };
  const followUp: GuestMessageDetails = {
    ...summary,
    id: 'follow',
    follows: 'first',
    message: 'Doors at six',
    guestIds: [],
    deliveries: [
      {
        guestId: 'g1',
        name: null,
        channel: 'email',
        state: 'queued',
        reason: null,
        code: null,
        at: null,
      },
      {
        guestId: 'g1',
        name: null,
        channel: 'sms',
        state: 'queued',
        reason: null,
        code: null,
        at: null,
      },
    ],
  };

  it('puts the message counting down first, as the newest row, until the list has it', () => {
    const [row, ...rest] = withCounting([first], followUp);

    expect(rest).toEqual([first]);
    expect(row).toMatchObject({ id: 'follow', state: 'countdown', deliveries: 1 });
    expect(row).not.toHaveProperty('message');
  });

  it("leaves the list's own row once the list has it", () => {
    const listed: GuestMessageRow = { ...first, id: 'follow', follows: 'first', state: 'sent' };

    expect(withCounting([listed, first], followUp)).toEqual([listed, first]);
  });

  it('is the list as it is with nothing counting down', () => {
    expect(withCounting([first], undefined)).toEqual([first]);
  });
});
