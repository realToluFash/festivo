import { describe, expect, it } from 'vitest';

import {
  ARRIVED_BEFORE,
  HELD,
  HELD_STATES,
  type HeldState,
  HW,
  heldAfterSendOf,
  heldAskOf,
  heldCounts,
  heldOf,
  heldOpens,
  heldSentLines,
  tryHeld,
} from './Held.ts';
import { MESSAGES_STATES, startOf } from './MessagesModel.ts';

describe('Waiting for credits in the app (sc-3932)', () => {
  it('is a state of Messages, each one', () => {
    for (const state of HELD_STATES) {
      expect(MESSAGES_STATES).toContain(state);
      expect(startOf(state, false).held).toBe(state);
    }
  });

  it('lists the held messages in the order held, by name, channel and message', () => {
    expect(heldOf('heldList').map((one) => one.name)).toEqual([
      'Chidi Okeke',
      'Ana Pereira',
      'Lucía Ortega',
      'Hana Sato',
      'Kwame Mensah',
      'Valentina Restrepo',
    ]);
    expect(heldCounts(HELD)).toBe('SMS · 2, WhatsApp · 4');
    expect(heldOf('heldNone')).toEqual([]);
    expect(heldOpens('heldNone')).toBe(false);
    expect(heldOpens('heldSent')).toBe(false);
    expect(heldOpens('heldAsk')).toBe(true);
  });

  it('sends the 18 at 50 credits and keeps the 124 first, the price never jumping the queue', () => {
    const costs: Record<string, number> = { chidi: 124, lucia: 18, amaka: 62 };
    const after = tryHeld(ARRIVED_BEFORE, 50, (one) => costs[one.key] ?? 0);

    expect(after.went.map((one) => one.name)).toEqual(['Lucía Ortega']);
    expect(after.left).toBe(32);
    expect(heldOf('heldArrived').map((one) => one.name)).toEqual(['Chidi Okeke', 'Amaka Eze']);
  });

  it('gives billing.manage the app’s line and everyone else Ask an owner in its four states', () => {
    expect(heldAskOf('heldList')).toEqual({ canBill: true, ask: 'ready', owners: 2 });
    expect(heldAskOf('heldAsk').ask).toBe('ready');
    expect(heldAskOf('heldAskSending').ask).toBe('asking');
    expect(heldAskOf('heldAskSent')).toEqual({ canBill: false, ask: 'sent', owners: 2 });
    expect(heldAskOf('heldAskSentOne').owners).toBe(1);
    expect(heldAskOf('heldAskFailed').ask).toBe('failed');
  });

  it('tells the sender what waits after a send, in both forms', () => {
    expect(startOf('heldSent', false).heldAfterSend).toEqual({ sms: 0, whatsApp: 3, guests: 3 });
    expect(startOf('heldSentOne', false).heldAfterSend?.whatsApp).toBe(1);
    expect(HW.waTextsHeld(3)).toBe(
      '3 WhatsApp messages are waiting for credits. The emails were sent.',
    );
    expect(HW.waTextsHeld(1)).toBe(
      '1 WhatsApp message is waiting for credits. The email was sent.',
    );
  });

  it('says held texts in the SMS family', () => {
    const lines = (state: HeldState) => heldSentLines(heldAfterSendOf(state) ?? NONE);

    expect(lines('heldSentSms')).toEqual([
      '2 SMS messages are waiting for credits. The emails were sent.',
    ]);
    expect(lines('heldSentSmsOne')).toEqual([
      '1 SMS message is waiting for credits. The email was sent.',
    ]);
    expect(heldOpens('heldSentSms')).toBe(false);
  });

  it('shows both channels as two lines, SMS first, the email sentence once, by guests', () => {
    const lines = (state: HeldState) => heldSentLines(heldAfterSendOf(state) ?? NONE);

    expect(lines('heldSentBoth')).toEqual([
      '2 SMS messages are waiting for credits.',
      '3 WhatsApp messages are waiting for credits. The emails were sent.',
    ]);
    expect(lines('heldSentBothOne')).toEqual([
      '1 SMS message is waiting for credits.',
      '1 WhatsApp message is waiting for credits. The emails were sent.',
    ]);
    expect(lines('heldSentBothSame')).toEqual([
      '1 SMS message is waiting for credits.',
      '1 WhatsApp message is waiting for credits. The email was sent.',
    ]);
  });
});

const NONE = { sms: 0, whatsApp: 0, guests: 0 };
