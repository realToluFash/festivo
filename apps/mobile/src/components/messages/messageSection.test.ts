import type { GuestMessageRow } from '@soirely/api-client';
import { conversationsOf, followUpBusy } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { messageSection } from './messageSection.ts';

const ORIGINAL = 'm_original';
const FOLLOW = 'm_follow';

function row(over: Partial<GuestMessageRow>): GuestMessageRow {
  return {
    id: ORIGINAL,
    subject: 'Hello',
    firstLine: 'First words.',
    audience: 'all',
    conditions: null,
    channels: ['email'],
    sentBy: 'Ada',
    sentAt: '2026-12-16T11:39:19+00:00',
    reached: 3,
    sending: false,
    follows: null,
    state: 'sent',
    goes: 'now',
    goesAt: null,
    sendsAt: null,
    countdownShownAt: null,
    wentAt: '2026-12-16T11:39:19+00:00',
    people: null,
    paused: false,
    tooLateAfterHours: 24,
    cancelledBy: null,
    reason: null,
    endedAt: null,
    version: 1,
    kind: 'message',
    deliveries: 3,
    ...over,
  };
}

const original = row({});
const counting = row({
  id: FOLLOW,
  follows: ORIGINAL,
  state: 'countdown',
  goes: 'countdown',
  sentAt: '2026-12-16T11:39:29+00:00',
  sendsAt: '2026-12-16T11:39:40+00:00',
  countdownShownAt: '2026-12-16T11:39:29+00:00',
  wentAt: null,
  reached: 0,
  deliveries: 0,
});

/** The list's conversations as the API lists them, newest written first, with each row's section. */
function listed(rows: GuestMessageRow[]) {
  return conversationsOf(rows).map((one) => ({
    id: one.id,
    newest: one.newest.id,
    busy: followUpBusy(one),
    section: messageSection(one.newest, undefined),
  }));
}

describe('a follow-up another session started, as the app lists it (sc-182578)', () => {
  it('shows its conversation once, under Sending, as a counting follow-up', () => {
    expect(listed([counting, original])).toEqual([
      { id: ORIGINAL, newest: FOLLOW, busy: true, section: 'sending' },
    ]);
  });

  it('keeps it under Sending while it goes, then settles it once under Done', () => {
    const going = { ...counting, state: 'sent' as const, sending: true, sendsAt: null };
    const gone = { ...going, sending: false, reached: 3, deliveries: 3 };

    expect(listed([going, original])).toEqual([
      { id: ORIGINAL, newest: FOLLOW, busy: true, section: 'sending' },
    ]);
    expect(listed([gone, original])).toEqual([
      { id: ORIGINAL, newest: FOLLOW, busy: false, section: 'done' },
    ]);
  });

  it('gives the original its row back once a Cancel deletes the follow-up from the list', () => {
    expect(listed([counting, original])).toEqual([
      { id: ORIGINAL, newest: FOLLOW, busy: true, section: 'sending' },
    ]);
    expect(listed([original])).toEqual([
      { id: ORIGINAL, newest: ORIGINAL, busy: false, section: 'done' },
    ]);
  });

  it('keeps a conversation marked as needing the host there once nothing is on its way', () => {
    expect(messageSection(original, 'needsYou')).toBe('needsYou');
    expect(messageSection(counting, 'needsYou')).toBe('sending');
  });
});
