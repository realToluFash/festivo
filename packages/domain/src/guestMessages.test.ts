import { describe, expect, it } from 'vitest';

import {
  bounceKey,
  closedOf,
  notSentKey,
  overLimits,
  shortTitle,
  smsFailureKey,
} from './guestMessages.ts';

describe('closedOf', () => {
  const now = new Date('2026-11-25T12:00:00Z');
  const event = { concludedAt: null, endsAt: '2026-10-20T22:00:00Z' };

  it('closes a Draft and an event finished more than 30 days ago, never a paused one', () => {
    expect(closedOf({ ...event, phase: 'draft' }, now)).toBe('closedDraft');
    expect(closedOf({ ...event, phase: 'paused' }, now)).toBeNull();
    expect(closedOf({ ...event, phase: 'finished' }, now)).toBe('closedEnded');
    expect(
      closedOf(
        { phase: 'finished', concludedAt: '2026-10-27T12:00:01Z', endsAt: event.endsAt },
        now,
      ),
    ).toBeNull();
  });
});

describe('overLimits', () => {
  it('holds 150 and 10,000 in code points, the ends trimmed, so an emoji is one', () => {
    expect(overLimits(` ${'s'.repeat(150)} `, 'm'.repeat(10_000))).toEqual({});
    expect(overLimits('s'.repeat(151), 'm'.repeat(10_001))).toEqual({
      subject: 'subjectTooLong',
      message: 'messageTooLong',
    });
    expect(overLimits('👍'.repeat(150), 'Hi')).toEqual({});
  });
});

describe('shortTitle', () => {
  it('shortens a first line at a word', () => {
    expect(shortTitle('Dinner starts at seven')).toBe('Dinner starts at seven');
    expect(shortTitle('Parking is behind the hall, by the side gate on Adeola Street')).toBe(
      'Parking is behind the hall, by the side…',
    );
  });
});

describe('a delivery’s words', () => {
  it('reads a bounce by its code, and no other state’s', () => {
    expect(bounceKey('bounced', '5.1.1')).toBe('doesntExist');
    expect(bounceKey('bounced', '4.2.2')).toBe('inboxFull');
    expect(bounceKey('bounced', '5.7.1')).toBe('refusedIt');
    expect(bounceKey('reported_as_spam', '5.1.1')).toBeNull();
  });

  it('reads a reason it has no words for as could not send', () => {
    expect(notSentKey('provider_blocked')).toBe('cannotEmailAddress');
    expect(notSentKey('too_late')).toBe('notSentTooLate');
    expect(notSentKey('failed')).toBe('couldNotSendEmail');
    expect(notSentKey(null)).toBe('couldNotSendEmail');
  });

  it('reads a text’s reason in sc-3946’s words, and none for one it has no words for', () => {
    expect(smsFailureKey('number_not_in_use')).toBe('smsNumberNotInUse');
    expect(smsFailureKey('number_cannot_receive_texts')).toBe('smsNumberCannotReceiveTexts');
    expect(smsFailureKey('phone_off')).toBe('smsPhoneOff');
    expect(smsFailureKey('blocked_by_network')).toBe('smsBlockedByNetwork');
    expect(smsFailureKey('failed')).toBeNull();
    expect(smsFailureKey('provider_blocked')).toBeNull();
    expect(smsFailureKey(null)).toBeNull();
  });
});
