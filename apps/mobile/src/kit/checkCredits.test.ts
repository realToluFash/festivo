import { describe, expect, it } from 'vitest';

import {
  creditLines,
  remindersFigure,
  remindersTextsOffer,
  remindersWhatsAppOffer,
  tellCreditLines,
} from './checkCredits.ts';

const check = (used: number, after: number, textsHeld = 0, whatsAppHeld = 0) => ({
  credits: { used, after },
  textsHeld,
  whatsAppHeld,
  toldByTexts: 1,
  toldByWhatsApp: 1,
});

describe("the check's credits (sc-3963)", () => {
  it.each([
    [{ toldByTexts: 4, toldByWhatsApp: 0 }, 'textsUse'],
    [{ toldByTexts: 4, toldByWhatsApp: 2 }, 'textsAndWhatsAppUse'],
    [{ toldByTexts: 0, toldByWhatsApp: 2 }, 'whatsAppUse'],
  ])(
    'names what the send holds, with all three ticked as Make live sends: %o (sc-45251)',
    (told, key) => {
      expect(creditLines({ ...check(6, 94), ...told }, ['email', 'sms', 'whatsapp'])[0]).toEqual({
        kind: 'uses',
        key,
        count: 6,
        after: 94,
      });
    },
  );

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
    expect(creditLines({ ...check(0, 0, 4), credits: null }, ['email', 'sms'])).toEqual([]);
  });
});

describe('what Reminders to answer would then take (sc-5937)', () => {
  it('is shown with the credit lines, and never at none', () => {
    const uses = creditLines(check(31, 9), ['email', 'sms']);
    expect(remindersFigure({ reminders: 12 }, uses)).toBe(12);
    expect(remindersFigure({ reminders: 0 }, uses)).toBeNull();
    expect(remindersFigure({}, uses)).toBeNull();
  });

  it('is left out with no credit lines, as when every guest is sent it by email', () => {
    expect(remindersFigure({ reminders: 12 }, [])).toBeNull();
    expect(remindersFigure({ reminders: 12 }, [{ kind: 'emailFree' }])).toBeNull();
    expect(
      remindersFigure({ reminders: 12 }, creditLines(check(0, 40), ['email', 'sms'])),
    ).toBeNull();
  });
});

describe('Also send Reminders to answer by SMS (sc-163997)', () => {
  const uses = creditLines(check(6, 94), ['email', 'sms']);

  it('is offered with the credit lines, while the check gives a figure above none', () => {
    expect(remindersTextsOffer({ remindersTexts: { credits: 12, noEmail: 3 } }, uses)).toEqual({
      credits: 12,
      noEmail: 3,
    });
    expect(remindersTextsOffer({ remindersTexts: { credits: 0, noEmail: 3 } }, uses)).toBeNull();
    expect(remindersTextsOffer({ remindersTexts: null }, uses)).toBeNull();
    expect(remindersTextsOffer({}, uses)).toBeNull();
  });

  it('is left out with no credit lines', () => {
    expect(remindersTextsOffer({ remindersTexts: { credits: 12, noEmail: 0 } }, [])).toBeNull();
  });
});

describe('Tell guests credits', () => {
  it.each([
    {
      channels: ['email', 'sms', 'whatsapp'],
      texts: 12,
      email: 4,
      key: 'bothHeld',
      use: 'textsAndWhatsAppUse',
    },
    {
      channels: ['sms', 'whatsapp'],
      texts: 12,
      email: 0,
      key: 'bothHeldNoEmail',
      use: 'textsAndWhatsAppUse',
    },
    {
      channels: ['email', 'whatsapp'],
      texts: 0,
      email: 4,
      key: 'whatsAppHeld',
      use: 'whatsAppUse',
    },
    { channels: ['whatsapp'], texts: 0, email: 0, key: 'whatsAppHeldNoEmail', use: 'whatsAppUse' },
  ] as const)('shows one hold line for $channels', ({ channels, texts, email, key, use }) => {
    expect(
      tellCreditLines(
        {
          ...check(10, 0, texts, 2),
          toldByTexts: texts,
          toldByEmail: email,
        },
        channels,
      ),
    ).toEqual([
      { kind: 'uses', key: use, count: 10, after: null },
      { kind: 'tellWaits', key, count: texts + 2 },
    ]);
  });

  it.each([
    { channels: ['email', 'sms'], email: 1, held: 2, key: 'textsHeld' },
    { channels: ['sms'], email: 0, held: 1, key: 'textsHeldNoEmail' },
  ] as const)('shows one SMS hold line for $channels', ({ channels, email, held, key }) => {
    expect(
      tellCreditLines(
        {
          ...check(0, 0, held),
          toldByWhatsApp: 0,
          toldByEmail: email,
        },
        channels,
      ),
    ).toEqual([{ kind: 'tellWaits', key, count: held }]);
  });

  it('shows the remaining balance and no wait line when nothing is held', () => {
    expect(
      tellCreditLines(
        {
          ...check(10, 7),
          toldByTexts: 0,
          toldByEmail: 0,
        },
        ['whatsapp'],
      ),
    ).toEqual([{ kind: 'uses', key: 'whatsAppUse', count: 10, after: 7 }]);
  });
});

describe('Also send Reminders to answer by WhatsApp (sc-181859)', () => {
  const uses = creditLines(check(4, 96), ['email', 'whatsapp']);

  it('offers its checkbox, or its figure once on, with the credit lines and above 0', () => {
    const offer = { credits: 20, noEmail: 1, on: false };
    expect(remindersWhatsAppOffer({ remindersWhatsApp: offer }, uses)).toEqual(offer);
    expect(remindersWhatsAppOffer({ remindersWhatsApp: { ...offer, on: true } }, uses)?.on).toBe(
      true,
    );
    expect(
      remindersWhatsAppOffer({ remindersWhatsApp: { ...offer, credits: 0 } }, uses),
    ).toBeNull();
    expect(remindersWhatsAppOffer({}, uses)).toBeNull();
    expect(remindersWhatsAppOffer({ remindersWhatsApp: offer }, [])).toBeNull();
  });
});
