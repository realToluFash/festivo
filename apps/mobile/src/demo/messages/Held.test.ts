import { describe, expect, it } from 'vitest';

import {
  ARRIVED_BEFORE,
  HELD,
  HELD_STATES,
  HW,
  heldAskOf,
  heldCounts,
  heldOf,
  heldOpens,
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
    expect(startOf('heldSent', false).heldWhatsApp).toBe(3);
    expect(startOf('heldSentOne', false).heldWhatsApp).toBe(1);
    expect(HW.waTextsHeld(3)).toBe(
      '3 WhatsApp messages are waiting for credits. The emails were sent.',
    );
    expect(HW.waTextsHeld(1)).toBe(
      '1 WhatsApp message is waiting for credits. The email was sent.',
    );
  });
});
