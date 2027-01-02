import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  ARRIVED_BEFORE,
  HELD,
  HELD_STATES,
  type HeldState,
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
    expect(heldAskOf('heldAskLimited')).toEqual({ canBill: false, ask: 'limited', owners: 2 });
  });

  it('tells the sender what waits after a send, in both forms', () => {
    expect(startOf('heldSent', false).heldAfterSend).toEqual({ sms: 0, whatsApp: 3, guests: 3 });
    expect(startOf('heldSentOne', false).heldAfterSend?.whatsApp).toBe(1);
    expect(heldSentLines({ sms: 0, whatsApp: 3, guests: 3 })).toEqual([
      '3 WhatsApp messages are waiting for credits. The emails were sent.',
    ]);
    expect(heldSentLines({ sms: 0, whatsApp: 1, guests: 1 })).toEqual([
      '1 WhatsApp message is waiting for credits. The email was sent.',
    ]);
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

  describe('as drawn on screen (no renderer here, so read from the source)', () => {
    const source = (name: string) => readFileSync(join('src', 'demo', 'messages', name), 'utf8');

    it('pins the row only when something waits, and opens the page as the pane or pushed', () => {
      const screen = source('MessagesScreen.tsx');

      expect(screen).toMatch(/held=\{\s*heldList\.length === 0\s*\? null/u);
      expect(source('MessagesList.tsx')).toMatch(
        /\{held != null && \(\s*<AutomaticRow entry=\{held\}[^>]*title=\{HW\.waitingForCredits\}/u,
      );
      expect(screen).toMatch(/heldOpen && landscape\)\s*pane = \(\s*<HeldPage\b/u);
      expect(screen).toMatch(/heldOpen && shell\.layout !== 'landscape' && <HeldPage\b/u);
    });

    it('asks an owner busy while sending, then says it was sent', () => {
      const page = source('HeldPage.tsx');

      expect(page).toContain("checking={ask === 'asking' ? W.sending : null}");
      expect(page).toMatch(/if \(ask === 'sent'\)[\s\S]*?testID="messages\.held\.askSent"/u);
    });

    it('marks each row and the sender’s line with the clock, as the web does', () => {
      const page = source('HeldPage.tsx');

      expect(page).not.toContain('DeliveryMark');
      expect(page.match(/<HeldMark side=/gu)).toHaveLength(2);
      expect(page).toContain('<MessageGlyph name="clock"');
    });
  });
});

const NONE = { sms: 0, whatsApp: 0, guests: 0 };
