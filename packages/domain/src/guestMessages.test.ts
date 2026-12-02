import { describe, expect, it } from 'vitest';

import type { NotSentReason } from '@soirely/api-client';

import {
  bounceKey,
  closedOf,
  notSentKey,
  overLimits,
  sendWithoutOf,
  shortTitle,
  smsFailed,
  smsFailureKey,
  smsFailureLine,
  untoldKeys,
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

  it('reads a text Soirely chose not to send as not sent, and any other unsent or bounced text as failed', () => {
    const text = (state: 'not_sent' | 'bounced', reason: NotSentReason | null) => ({
      channel: 'sms' as const,
      state,
      reason,
    });

    expect(smsFailed(text('not_sent', 'opted_out'))).toBe(false);
    expect(smsFailed(text('not_sent', 'no_address'))).toBe(false);
    expect(smsFailed(text('not_sent', 'too_late'))).toBe(false);
    expect(smsFailed(text('not_sent', 'failed'))).toBe(true);
    expect(smsFailed(text('not_sent', 'provider_blocked'))).toBe(true);
    expect(smsFailed(text('bounced', null))).toBe(true);
    expect(smsFailed({ channel: 'whatsapp', state: 'bounced', reason: null })).toBe(false);
  });

  it('gives a failed text No reason given without a code, and its own words or No reason given with one', () => {
    expect(smsFailureLine('phone_off', null)).toEqual({ key: 'smsNoReasonGiven', code: null });
    expect(smsFailureLine('phone_off', '30003')).toEqual({ key: 'smsPhoneOff', code: '30003' });
    expect(smsFailureLine('failed', '30008')).toEqual({
      key: 'smsNoReasonGivenCode',
      code: '30008',
    });
  });
});

describe('sendWithoutOf, past too few credits (sc-114844)', () => {
  const held = (whatsAppHeld: number, textsHeld: number) => ({ whatsAppHeld, textsHeld });

  it('leaves out the one paid channel that waits', () => {
    expect(sendWithoutOf(held(3, 0), ['email', 'sms', 'whatsapp'])).toEqual({
      key: 'sendWithoutWhatsApp',
      without: ['whatsapp'],
    });
    expect(sendWithoutOf(held(0, 2), ['email', 'sms', 'whatsapp'])).toEqual({
      key: 'sendWithoutSms',
      without: ['sms'],
    });
    expect(sendWithoutOf(held(3, 0), ['sms', 'whatsapp'])?.key).toBe('sendWithoutWhatsApp');
  });

  it('sends by email only when both wait and email is ticked, and offers nothing without email', () => {
    expect(sendWithoutOf(held(3, 2), ['email', 'sms', 'whatsapp'])).toEqual({
      key: 'sendByEmailOnly',
      without: ['sms', 'whatsapp'],
    });
    expect(sendWithoutOf(held(3, 2), ['sms', 'whatsapp'])).toBeNull();
  });

  it('offers nothing that would leave nothing to send, or when nothing waits', () => {
    expect(sendWithoutOf(held(3, 0), ['whatsapp'])).toBeNull();
    expect(sendWithoutOf(held(0, 2), ['sms'])).toBeNull();
    expect(sendWithoutOf(held(0, 0), ['email', 'sms', 'whatsapp'])).toBeNull();
    expect(sendWithoutOf(held(3, 0), ['email', 'sms'])).toBeNull();
  });
});

describe('untoldKeys (sc-114844, on qa4’s #118739)', () => {
  it('reads a WhatsApp-only guest by WhatsApp’s reasons, never an email’s', () => {
    expect(
      untoldKeys({
        reasons: [{ channel: 'whatsapp', reason: 'no_whatsapp_consent' }],
        smsOff: false,
      }),
    ).toEqual(['hasNotAgreedWhatsApp']);
    expect(
      untoldKeys({ reasons: [{ channel: 'whatsapp', reason: 'no_address' }], smsOff: false }),
    ).toEqual(['noPhone']);
  });

  it('names each reason once, then SMS is off', () => {
    expect(
      untoldKeys({
        reasons: [
          { channel: 'email', reason: 'no_address' },
          { channel: 'whatsapp', reason: 'no_address' },
          { channel: 'sms', reason: 'no_address' },
        ],
        smsOff: true,
      }),
    ).toEqual(['noEmail', 'noPhone', 'smsIsOff']);
  });
});
