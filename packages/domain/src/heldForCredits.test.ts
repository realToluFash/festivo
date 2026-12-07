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
        { guestId: 'cleo', channel: 'sms', state: 'sent', held: 'credits' },
        { guestId: 'dan', channel: 'sms', state: 'queued', held: null },
        { guestId: 'eve', channel: 'email', state: 'queued', held: 'credits' },
      ]),
    ).toEqual({ sms: 1, whatsapp: 2, guests: 2 });
  });

  it('says one channel in its own sentence, and both on two lines with the email sentence once, by guests', () => {
    expect(heldSentLines({ sms: 0, whatsapp: 3, guests: 3 }, t)).toEqual([
      'eventMessages.held.whatsApp:{"count":3}',
    ]);
    expect(heldSentLines({ sms: 1, whatsapp: 0, guests: 1 }, t)).toEqual([
      'eventMessages.held.sms:{"count":1}',
    ]);
    expect(heldSentLines({ sms: 1, whatsapp: 1, guests: 2 }, t)).toEqual([
      'eventMessages.held.smsAlone:{"count":1}',
      'eventMessages.held.whatsAppAlone:{"count":1} eventMessages.held.emailsSent:{"count":2}',
    ]);
    expect(heldSentLines({ sms: 0, whatsapp: 0, guests: 0 }, t)).toEqual([]);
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
