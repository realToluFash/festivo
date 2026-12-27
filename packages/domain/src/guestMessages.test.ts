import { describe, expect, it } from 'vitest';

import type { NotSentReason } from '@soirely/api-client';

import {
  type GuestMessageState,
  bounceKey,
  clearRestoredFollowUp,
  closedOf,
  conversationsOf,
  creditsUseKey,
  dayLineWords,
  followUpBusy,
  formatReceiptMoment,
  invitationGuest,
  listSection,
  messageDayAt,
  notSentKey,
  opensDay,
  overLimits,
  receiptRowOf,
  rowWhen,
  sendWithoutOf,
  shortTitle,
  smsDestinationLine,
  smsFailed,
  smsFailureKey,
  smsFailureLine,
  untoldKeys,
  whatsAppFailed,
} from './guestMessages.ts';

describe('smsDestinationLine', () => {
  it.each([
    ['en-GB', 'United States'],
    ['es-ES', 'Estados Unidos'],
    ['fr-FR', 'États-Unis'],
    ['pt-PT', 'Estados Unidos'],
  ])('uses the standalone country label in %s and preserves the provider code', (locale, name) => {
    expect(smsDestinationLine('US', '21408', locale)).toEqual({
      key: 'smsCountryUnavailableCode',
      country: name,
      code: '21408',
    });
  });
});

describe('clearRestoredFollowUp', () => {
  const refusal = { body: 'Use the west gate.', words: 'Nobody left.', readAfter: 2 };
  const refused = new Map([
    ['first', refusal],
    ['other', refusal],
  ]);

  it('keeps the refusal on reads started before it and on a fresh zero count', () => {
    expect(clearRestoredFollowUp(refused, { id: 'first', followUpRecipients: 1 }, 2)).toBe(refused);
    expect(clearRestoredFollowUp(refused, { id: 'first', followUpRecipients: 0 }, 3)).toBe(refused);
  });

  it('clears only the restored conversation when a fresh read has recipients', () => {
    expect(clearRestoredFollowUp(refused, { id: 'first', followUpRecipients: 1 }, 3)).toEqual(
      new Map([['other', refusal]]),
    );
  });
});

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
    expect(notSentKey('no_country_price')).toBe('smsNoCountryPrice');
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

  it('reads a text with no price for its country as failed, in words that need no code', () => {
    expect(smsFailed({ channel: 'sms', state: 'not_sent', reason: 'no_country_price' })).toBe(true);
    expect(smsFailureLine('no_country_price', null)).toEqual({
      key: 'smsNoCountryPrice',
      code: null,
    });
    expect(smsFailureLine('no_reason_given', null)).toEqual({
      key: 'smsNoReasonGiven',
      code: null,
    });
  });

  it('reads a text Soirely chose not to send as not sent, and any other unsent or bounced text as failed', () => {
    const text = (state: 'not_sent' | 'bounced', reason: NotSentReason | null) => ({
      channel: 'sms' as const,
      state,
      reason,
    });

    expect(smsFailed(text('not_sent', 'opted_out'))).toBe(false);
    expect(smsFailed(text('not_sent', 'sms_destination_unavailable'))).toBe(false);
    expect(smsFailed(text('bounced', 'sms_destination_unavailable'))).toBe(true);
    expect(smsFailed(text('not_sent', 'no_address'))).toBe(false);
    expect(smsFailed(text('not_sent', 'too_late'))).toBe(false);
    expect(smsFailed(text('not_sent', 'failed'))).toBe(true);
    expect(smsFailed(text('not_sent', 'provider_blocked'))).toBe(true);
    expect(smsFailed(text('bounced', null))).toBe(true);
    expect(smsFailed({ channel: 'whatsapp', state: 'bounced', reason: null })).toBe(false);
  });

  it('names the credits line by what the send holds: texts, WhatsApp messages or both (sc-45251)', () => {
    const holds = (
      toldByTexts: number,
      toldByWhatsApp: number,
      textsHeld = 0,
      whatsAppHeld = 0,
    ) => ({ toldByTexts, toldByWhatsApp, textsHeld, whatsAppHeld });
    const all = ['email', 'sms', 'whatsapp'] as const;

    expect(creditsUseKey(holds(3, 0), all)).toBe('textsUse');
    expect(creditsUseKey(holds(3, 2), all)).toBe('textsAndWhatsAppUse');
    expect(creditsUseKey(holds(0, 2), all)).toBe('whatsAppUse');
    expect(creditsUseKey(holds(3, 0, 0, 1), all)).toBe('textsAndWhatsAppUse');
    expect(creditsUseKey(holds(3, 2), ['email', 'sms'])).toBe('textsUse');
    expect(creditsUseKey(holds(3, 2), ['whatsapp'])).toBe('whatsAppUse');
  });

  it('says Has a US number for a WhatsApp line left out at marketing (sc-45251)', () => {
    expect(notSentKey('us_number')).toBe('hasUsNumber');
  });

  it('reads a WhatsApp message Soirely chose not to send as not sent, and any other unsent or bounced one as failed (sc-132216)', () => {
    const whatsApp = (state: 'not_sent' | 'bounced', reason: NotSentReason | null) => ({
      channel: 'whatsapp' as const,
      state,
      reason,
    });

    expect(whatsAppFailed(whatsApp('not_sent', 'no_whatsapp_consent'))).toBe(false);
    expect(whatsAppFailed(whatsApp('not_sent', 'us_number'))).toBe(false);
    expect(whatsAppFailed(whatsApp('not_sent', 'opted_out'))).toBe(false);
    expect(whatsAppFailed(whatsApp('not_sent', 'no_address'))).toBe(false);
    expect(whatsAppFailed(whatsApp('not_sent', 'too_late'))).toBe(false);
    expect(whatsAppFailed(whatsApp('not_sent', 'failed'))).toBe(true);
    expect(whatsAppFailed(whatsApp('not_sent', 'no_reason_given'))).toBe(true);
    expect(whatsAppFailed(whatsApp('not_sent', null))).toBe(true);
    expect(whatsAppFailed(whatsApp('not_sent', 'bouncing'))).toBe(true);
    expect(whatsAppFailed(whatsApp('not_sent', 'provider_blocked'))).toBe(true);
    expect(whatsAppFailed(whatsApp('bounced', null))).toBe(true);
    expect(whatsAppFailed({ channel: 'email', state: 'not_sent', reason: 'failed' })).toBe(false);
    expect(whatsAppFailed({ channel: 'sms', state: 'not_sent', reason: 'failed' })).toBe(false);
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

describe('the day line (sc-124596)', () => {
  const now = new Date('2026-11-06T10:00:00Z');
  const sent = (wentAt: string) =>
    ({ state: 'sent', goesAt: null, wentAt, sentAt: wentAt }) as const;

  it('reads null for today, and CLDR’s short day in the screen’s language otherwise', () => {
    expect(dayLineWords('2026-11-06T08:00:00Z', now, 'en', 'Europe/Lisbon')).toBeNull();
    expect(dayLineWords('2026-11-05T12:00:00Z', now, 'en', 'Europe/Lisbon')).toBe('Thu, Nov 5');
    expect(dayLineWords('2026-11-05T12:00:00Z', now, 'fr', 'Europe/Lisbon')).toBe(
      new Intl.DateTimeFormat('fr', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        timeZone: 'Europe/Lisbon',
      }).format(new Date('2026-11-05T12:00:00Z')),
    );
  });

  it('adds the year to a day in another year', () => {
    expect(dayLineWords('2025-11-06T12:00:00Z', now, 'en', 'Europe/Lisbon')).toBe(
      'Thu, Nov 6, 2025',
    );
  });

  it('counts the day in the event’s zone, whatever the reader’s clock', () => {
    expect(dayLineWords('2026-11-05T23:30:00Z', now, 'en', 'Europe/Lisbon')).toBe('Thu, Nov 5');
    expect(dayLineWords('2026-11-05T23:30:00Z', now, 'en', 'Europe/Berlin')).toBeNull();
  });

  it('files a scheduled message under the day it goes, and a sent one under the day it went', () => {
    expect(
      messageDayAt({
        state: 'scheduled',
        goesAt: '2026-11-09T18:00:00Z',
        wentAt: null,
        sentAt: '2026-11-01T09:00:00Z',
      }),
    ).toBe('2026-11-09T18:00:00Z');
    expect(
      messageDayAt({
        state: 'sent',
        goesAt: '2026-11-09T18:00:00Z',
        wentAt: '2026-11-06T09:00:00Z',
        sentAt: '2026-11-01T09:00:00Z',
      }),
    ).toBe('2026-11-06T09:00:00Z');
  });

  it('opens one line a day across a conversation', () => {
    expect(
      opensDay(
        [
          sent('2026-11-03T09:00:00Z'),
          sent('2026-11-03T20:00:00Z'),
          sent('2026-11-04T09:00:00Z'),
          sent('2026-11-05T23:30:00Z'),
        ],
        'Europe/Lisbon',
      ),
    ).toEqual([true, false, true, true]);
  });
});

describe('conversationsOf', () => {
  const row = (id: string, follows: string | null = null) => ({ id, follows });

  it('puts each follow-up under its first message in the order written, the latest conversation first', () => {
    const newestFirst = [row('d', 'a'), row('c'), row('b', 'a'), row('a')];
    const conversations = conversationsOf(newestFirst);

    expect(conversations.map(({ id, messages }) => [id, messages.map((one) => one.id)])).toEqual([
      ['a', ['a', 'b', 'd']],
      ['c', ['c']],
    ]);
    expect(conversations[0]?.first.id).toBe('a');
    expect(conversations[0]?.newest.id).toBe('d');
    expect(conversations[1]?.newest.id).toBe('c');
  });
});

describe('followUpBusy', () => {
  const sent = { state: 'sent' as const, sending: false };
  const busy = (newest: { state: GuestMessageState; sending: boolean }, count = 2) =>
    followUpBusy({ messages: Array.from({ length: count }), newest });

  it('is true only while a follow-up is in its ten seconds or sending', () => {
    expect(busy({ state: 'countdown', sending: false })).toBe(true);
    expect(busy({ state: 'sent', sending: true })).toBe(true);
    expect(busy(sent)).toBe(false);
    expect(busy({ state: 'countdown', sending: false }, 1)).toBe(false);
    expect(busy({ state: 'sent', sending: true }, 1)).toBe(false);
  });
});

describe('listSection', () => {
  it('puts a conversation under Scheduled, Sending or Done by its newest message', () => {
    expect(listSection({ state: 'scheduled', sending: false })).toBe('scheduled');
    expect(listSection({ state: 'countdown', sending: false })).toBe('sending');
    expect(listSection({ state: 'sent', sending: true })).toBe('sending');
    expect(listSection({ state: 'sent', sending: false })).toBe('done');
    expect(listSection({ state: 'cancelled', sending: false })).toBe('done');
    expect(listSection(undefined)).toBe('done');
  });
});

describe('receiptRowOf (sc-4328)', () => {
  const row = (
    state: Parameters<typeof receiptRowOf>[0]['state'],
    reason: NotSentReason | null = null,
    code: string | null = null,
  ) => receiptRowOf({ state, reason, code });

  it('words each state as Who it reached does, with its shape', () => {
    expect(row('queued')).toEqual({ mark: 'sending', stateKey: 'stateQueued', why: null });
    expect(row('delivered')).toEqual({ mark: 'delivered', stateKey: 'stateDelivered', why: null });
    expect(row('sent')).toEqual({ mark: 'sent', stateKey: 'stateSent', why: null });
  });

  it('gives a bounce the provider’s reason and code', () => {
    expect(row('bounced', null, '5.1.1')).toEqual({
      mark: 'bounced',
      stateKey: 'stateBounced',
      why: { key: 'doesntExist', code: '5.1.1' },
    });
    expect(row('bounced').why).toBeNull();
  });

  it('reads Failed in Bounced’s shape with no line, and Not sent with the reason', () => {
    expect(row('not_sent', 'failed')).toEqual({
      mark: 'bounced',
      stateKey: 'receipt.failed',
      why: null,
    });
    expect(row('not_sent', 'unsubscribed')).toEqual({
      mark: 'notsent',
      stateKey: 'stateNotSent',
      why: { key: 'unsubscribed', code: null },
    });
    expect(row('not_sent', 'no_address').why?.key).toBe('noEmail');
    expect(row('not_sent', 'bouncing').why?.key).toBe('addressBouncing');
    expect(row('not_sent', 'complained').why?.key).toBe('complained');
    expect(row('not_sent', 'provider_blocked').why?.key).toBe('cannotEmailAddress');
  });
});

describe('formatReceiptMoment (sc-4328)', () => {
  it('is the day and the 24-hour time in the event’s zone', () => {
    expect(formatReceiptMoment('2026-11-03T08:36:00Z', 'Europe/Paris', 'en-US')).toBe(
      'Nov 3, 09:36',
    );
  });

  it('joins the day and the time with a comma in every region, as the demo does', () => {
    expect(formatReceiptMoment('2026-12-13T22:16:00Z', 'UTC', 'en-NG')).toBe('13 Dec, 22:16');
    expect(formatReceiptMoment('2026-11-03T08:39:00Z', 'UTC', 'fr-FR')).toBe('3 nov., 08:39');
  });

  it('keeps the comma where an engine joins the day and time its own way (sv stands in)', () => {
    expect(formatReceiptMoment('2026-12-13T22:16:00Z', 'UTC', 'sv')).toBe('13 dec., 22:16');
  });
});

describe('invitationGuest (sc-152467)', () => {
  const sent = (guestId: string, state: 'sent' | 'not_sent') => ({ guestId, state });

  it('is the first guest it was sent to', () => {
    expect(
      invitationGuest({
        guestIds: ['g-0'],
        deliveries: [sent('g-1', 'not_sent'), sent('g-2', 'sent'), sent('g-3', 'sent')],
      }),
    ).toBe('g-2');
  });

  it('is the first in its audience when it was sent to nobody', () => {
    expect(invitationGuest({ guestIds: ['g-0'], deliveries: [sent('g-1', 'not_sent')] })).toBe(
      'g-0',
    );
    expect(invitationGuest({ guestIds: [], deliveries: [sent('g-1', 'not_sent')] }, 'g-9')).toBe(
      'g-9',
    );
    expect(invitationGuest({ guestIds: [], deliveries: [sent('g-1', 'not_sent')] })).toBe('g-1');
  });

  it('is nobody when it has no guest at all', () => {
    expect(invitationGuest({ guestIds: [], deliveries: [] })).toBeNull();
  });
});

describe('when a row went, short as the demo has it, so Not reached keeps its line (sc-32077, on qa3’s #112452)', () => {
  const now = new Date(Date.UTC(2026, 10, 30, 15, 0));
  const at = (day: number, hour: number) =>
    new Date(Date.UTC(2026, 10, day, hour, 4)).toISOString();

  it('is the time today', () => {
    expect(rowWhen(at(30, 9), now, 'en-US', 'UTC')).toBe('09:04');
  });

  it('is the weekday within a week', () => {
    expect(rowWhen(at(29, 22), now, 'en-US', 'UTC')).toBe('Sun');
    expect(rowWhen(at(24, 8), now, 'en-US', 'UTC')).toBe('Tue');
  });

  it('is the day and month after that', () => {
    expect(rowWhen(at(23, 8), now, 'en-US', 'UTC')).toBe('Nov 23');
  });

  it('names no year, also for a message from an earlier year (sc-144359)', () => {
    expect(rowWhen('2025-10-12T08:00:00Z', now, 'en-US', 'UTC')).toBe('Oct 12');
  });

  it('is the time for a moment later today than the clock, as a draft row’s can be', () => {
    expect(rowWhen(at(30, 15), now, 'en-US', 'UTC')).toBe('15:04');
  });

  it('writes each shape as CLDR does in Spanish, French and Portuguese', () => {
    for (const locale of ['es', 'fr', 'pt']) {
      expect(rowWhen(at(29, 22), now, locale, 'UTC')).toBe(
        new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
          new Date(at(29, 22)),
        ),
      );
      expect(rowWhen(at(23, 8), now, locale, 'UTC')).toBe(
        new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
          new Date(at(23, 8)),
        ),
      );
    }
  });

  it('counts its day and time in the event’s zone, whatever the device’s (sc-125897)', () => {
    const lateInLisbon = '2026-11-05T23:30:00Z';

    expect(rowWhen(lateInLisbon, new Date('2026-11-05T23:45:00Z'), 'en-US', 'Europe/Lisbon')).toBe(
      '23:30',
    );
    expect(rowWhen(lateInLisbon, new Date('2026-11-06T10:00:00Z'), 'en-US', 'Europe/Lisbon')).toBe(
      'Thu',
    );
    expect(rowWhen(lateInLisbon, new Date('2026-11-05T23:45:00Z'), 'en-US', 'Asia/Tokyo')).toBe(
      '08:30',
    );
  });
});
