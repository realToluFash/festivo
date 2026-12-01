import { describe, expect, it } from 'vitest';

import { creditLines } from './checkCredits.ts';

const check = (used: number, after: number, textsHeld = 0, whatsAppHeld = 0) => ({
  credits: { used, after },
  textsHeld,
  whatsAppHeld,
});

describe("the check's credits (sc-3963)", () => {
  it('says email uses none when nothing paid is ticked', () => {
    expect(creditLines(check(0, 40), ['email'])).toEqual([{ kind: 'emailFree' }]);
  });

  it('says what the send uses and the balance after when the balance covers it', () => {
    expect(creditLines(check(31, 9), ['email', 'sms', 'whatsapp'])).toEqual([
      { kind: 'uses', key: 'textsAndWhatsAppUse', count: 31, after: 9 },
    ]);
  });

  it('with part covered, counts only what goes now, then the wait lines, WhatsApp first, and no balance after', () => {
    expect(creditLines(check(10, 0, 18, 3), ['email', 'sms', 'whatsapp'])).toEqual([
      { kind: 'uses', key: 'textsAndWhatsAppUse', count: 10, after: null },
      { kind: 'emailEitherWay' },
      { kind: 'waits', key: 'whatsAppHeld', count: 3 },
      { kind: 'waits', key: 'smsHeld', count: 18 },
    ]);
  });

  it('at 0 has no credits used line at all, never one reading 0', () => {
    expect(creditLines(check(0, 0, 28, 3), ['email', 'sms', 'whatsapp'])).toEqual([
      { kind: 'emailEitherWay' },
      { kind: 'waits', key: 'whatsAppHeld', count: 3 },
      { kind: 'waits', key: 'smsHeld', count: 28 },
    ]);
    expect(creditLines(check(0, 0, 28), ['email', 'sms'])).toEqual([
      { kind: 'emailEitherWay' },
      { kind: 'waits', key: 'smsHeld', count: 28 },
    ]);
  });

  it('says email goes either way only when email is ticked', () => {
    expect(creditLines(check(0, 0, 0, 3), ['whatsapp'])).toEqual([
      { kind: 'waits', key: 'whatsAppHeld', count: 3 },
    ]);
  });

  it('says nothing of credits to a reader the API gives none', () => {
    expect(creditLines({ credits: null, textsHeld: 4, whatsAppHeld: 0 }, ['email', 'sms'])).toEqual(
      [],
    );
  });
});
