import type {
  GuestMessageDetails,
  GuestMessageRow,
  GuestMessageSummary,
} from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { firstRefused, peopleOf, refusalsOf, withStream } from './messagesArea.ts';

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

describe('withStream (qa2 #166521 and the lead on #6741, sc-134137)', () => {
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
    told: {},
    textable: [],
    updated: {},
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

  const heard = (message: GuestMessageDetails, at: number) =>
    new Map([[message.id, { message, at }]]);

  it('counts a guest it went to with no channel in the row, as the head does, each guest once', () => {
    const pageOnly: GuestMessageDetails = {
      ...followUp,
      channels: [],
      deliveries: followUp.deliveries.slice(0, 1),
      untold: [
        { guestId: 'g1', name: null },
        { guestId: 'g2', name: null },
        { guestId: 'g3', name: null },
      ],
    };
    const [row] = withStream([], 1, heard({ ...pageOnly, deliveries: [] }, 2));
    const [resent] = withStream([], 1, heard(pageOnly, 2));

    expect(row).toMatchObject({ deliveries: 3 });
    expect(resent).toMatchObject({ deliveries: 3 });
    expect(peopleOf(pageOnly)).toBe(3);
  });

  it('puts a message the list has yet to hold first, as the newest row', () => {
    const [row, ...rest] = withStream([first], 1, heard(followUp, 2));

    expect(rest).toEqual([first]);
    expect(row).toMatchObject({ id: 'follow', state: 'countdown', deliveries: 1 });
    expect(row).not.toHaveProperty('message');
  });

  it('puts the messages the list has yet to hold newest first, whatever order they were read in', () => {
    const older: GuestMessageDetails = {
      ...followUp,
      id: 'first',
      follows: null,
      sentAt: '2026-12-13T17:59:00Z',
    };
    const stream = new Map([
      ['first', { message: older, at: 2 }],
      ['follow', { message: followUp, at: 3 }],
    ]);

    expect(withStream([], 1, stream).map((row) => row.id)).toEqual(['follow', 'first']);
  });

  it("stands in for the list's row when read after the list was", () => {
    const scheduled: GuestMessageRow = { ...first, id: 'follow', state: 'scheduled' };

    expect(withStream([scheduled, first], 1, heard(followUp, 2))).toEqual([
      expect.objectContaining({ id: 'follow', state: 'countdown' }),
      first,
    ]);
  });

  it("leaves the list's own row when the list was read after the message", () => {
    const listed: GuestMessageRow = { ...first, id: 'follow', follows: 'first', state: 'sent' };

    expect(withStream([listed, first], 3, heard(followUp, 2))).toEqual([listed, first]);
  });

  it('is the list as it is with nothing read beside it', () => {
    expect(withStream([first], 1, new Map())).toEqual([first]);
  });
});
