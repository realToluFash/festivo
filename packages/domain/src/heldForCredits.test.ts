import { describe, expect, it } from 'vitest';

import { heldCountsOf, heldListLine, heldSentLines } from './heldForCredits.ts';

const t = (key: string, options: Record<string, number>) => `${key}:${JSON.stringify(options)}`;
const held = (guestId: string, channel: string) => ({
  guestId,
  channel,
  state: 'queued',
  held: 'credits',
});

describe('held for credits', () => {
  it('counts each guest once, and only what still waits for credits', () => {
    expect(
      heldCountsOf([
        held('ana', 'sms'),
        held('ana', 'whatsapp'),
        held('ben', 'whatsapp'),
        { guestId: 'ana', channel: 'email', state: 'delivered', held: null },
        { guestId: 'cleo', channel: 'sms', state: 'sent', held: 'credits' },
        { guestId: 'cleo', channel: 'email', state: 'sent', held: null },
        { guestId: 'dan', channel: 'sms', state: 'queued', held: null },
        { guestId: 'eve', channel: 'email', state: 'queued', held: 'credits' },
      ]),
    ).toEqual({ sms: 1, whatsapp: 2, emailed: 1 });
  });

  it('counts no held guest as emailed when their email did not go, or they had none', () => {
    expect(
      heldCountsOf([
        held('ana', 'sms'),
        held('ben', 'sms'),
        { guestId: 'ben', channel: 'email', state: 'not_sent', held: null },
      ]),
    ).toEqual({ sms: 2, whatsapp: 0, emailed: 0 });
  });

  it('counts a held guest as emailed while their email is still queued', () => {
    expect(
      heldCountsOf([
        held('ana', 'sms'),
        { guestId: 'ana', channel: 'email', state: 'queued', held: null },
      ]),
    ).toEqual({ sms: 1, whatsapp: 0, emailed: 1 });
  });

  it('says a line a channel, with the email sentence once at the end, by the held guests it emailed', () => {
    expect(heldSentLines({ sms: 0, whatsapp: 3, emailed: 3 }, t)).toEqual([
      'eventMessages.held.whatsAppAlone:{"count":3} eventMessages.held.emailsSent:{"count":3}',
    ]);
    expect(heldSentLines({ sms: 2, whatsapp: 0, emailed: 1 }, t)).toEqual([
      'eventMessages.held.smsAlone:{"count":2} eventMessages.held.emailsSent:{"count":1}',
    ]);
    expect(heldSentLines({ sms: 1, whatsapp: 1, emailed: 2 }, t)).toEqual([
      'eventMessages.held.smsAlone:{"count":1}',
      'eventMessages.held.whatsAppAlone:{"count":1} eventMessages.held.emailsSent:{"count":2}',
    ]);
    expect(heldSentLines({ sms: 0, whatsapp: 0, emailed: 0 }, t)).toEqual([]);
  });

  it('ends at the channel sentence when the send emailed none of the held guests', () => {
    expect(heldSentLines({ sms: 1, whatsapp: 0, emailed: 0 }, t)).toEqual([
      'eventMessages.held.smsAlone:{"count":1}',
    ]);
    expect(heldSentLines({ sms: 1, whatsapp: 2, emailed: 0 }, t)).toEqual([
      'eventMessages.held.smsAlone:{"count":1}',
      'eventMessages.held.whatsAppAlone:{"count":2}',
    ]);
  });

  describe('after a top-up, by what still waits (Decided, 8 Dec)', () => {
    const emailed = (guestId: string) => ({
      guestId,
      channel: 'email',
      state: 'delivered',
      held: null,
    });
    const released = (guestId: string, state: string) => ({
      guestId,
      channel: 'sms',
      state,
      held: 'credits',
    });
    const en = (key: string, { count }: { count: number }) =>
      ({
        'eventMessages.held.smsAlone':
          count === 1
            ? '1 SMS message is waiting for credits.'
            : `${count} SMS messages are waiting for credits.`,
        'eventMessages.held.emailsSent':
          count === 1 ? 'The email was sent.' : 'The emails were sent.',
      })[key] ?? key;

    it('reads the 2 SMS line before any credits arrive', () => {
      expect(
        heldSentLines(
          heldCountsOf([held('ana', 'sms'), held('ben', 'sms'), emailed('ana'), emailed('ben')]),
          en,
        ),
      ).toEqual(['2 SMS messages are waiting for credits. The emails were sent.']);
    });

    it('counts down to the 1 SMS line when a top-up covers one of two held texts', () => {
      expect(
        heldSentLines(
          heldCountsOf([
            held('ana', 'sms'),
            released('ben', 'sent'),
            emailed('ana'),
            emailed('ben'),
          ]),
          en,
        ),
      ).toEqual(['1 SMS message is waiting for credits. The email was sent.']);
    });

    it('counts a released text waiting for quiet hours as no longer waiting for credits', () => {
      expect(
        heldSentLines(
          heldCountsOf([
            held('ana', 'sms'),
            { guestId: 'ben', channel: 'sms', state: 'queued', held: null },
            emailed('ana'),
            emailed('ben'),
          ]),
          en,
        ),
      ).toEqual(['1 SMS message is waiting for credits. The email was sent.']);
    });

    it('leaves no line when a top-up covers both', () => {
      expect(
        heldSentLines(
          heldCountsOf([
            released('ana', 'delivered'),
            released('ben', 'sent'),
            emailed('ana'),
            emailed('ben'),
          ]),
          en,
        ),
      ).toEqual([]);
    });
  });

  it('gives the row each channel that waits, SMS first', () => {
    expect(heldListLine([{ channel: 'whatsapp' }, { channel: 'sms' }, { channel: 'sms' }], t)).toBe(
      'eventMessages.held.lineBoth:{"sms":2,"whatsapp":1}',
    );
    expect(heldListLine([{ channel: 'whatsapp' }], t)).toBe(
      'eventMessages.held.lineWhatsApp:{"count":1}',
    );
  });
});
