import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  AUTO_STATES,
  footerOf,
  AUTO_VIEW_ONLY,
  AW,
  type AutoState,
  type Guest,
  type Plan,
  beforeSms,
  cardAbout,
  creditsWords,
  confirmOff,
  confirmWords,
  draftLine,
  entryLine,
  invitedGuest,
  invitedPlan,
  keepOn,
  nextLine,
  paidCredits,
  planned,
  press,
  pressPaid,
  pressRemindersSms,
  pressWhatsApp,
  savedAskWords,
  waEstimateWords,
  waFigureWords,
  waMissedWords,
  remindersTick,
  publish,
  reminderParts,
  reminderSms,
  remindersCredits,
  remindersLine,
  remindersWhatsAppCredits,
  rowOf,
  seed,
  unavailable,
  waiting,
  whatsAppCheck,
} from './AutomaticModel.ts';
import { smsParts } from '../events/MakeLive.ts';

const live = seed('live');

const withGuests = (plan: Plan, guests: Plan['guests']): Plan => ({ ...plan, guests });

describe('Automatic messages (sc-3974)', () => {
  it('names the answer Not sure yet, as the product and the guest page do, never Maybe', () => {
    const words = Object.values(AW).join(' ');
    expect(words).toContain('Guests who answered Not sure yet');
    expect(words).not.toMatch(/\bMaybe\b/u);
  });

  it('plans the reply reminders 7 and 1 days before replies close, and the Not sure yet ask 3 days before', () => {
    expect(planned(live.plan).map((p) => `${p.key}:${p.due}:${p.day}`)).toEqual([
      'reminders:reply:2026-12-04',
      'reminders:names:2026-12-04',
      'reminders:notSure:2026-12-08',
      'reminders:reply:2026-12-10',
      'reminders:names:2026-12-10',
      'before:reply:2026-12-18',
    ]);
  });

  it('shows the next date with who it would reach as things stand', () => {
    expect(rowOf(live, 'reminders').next).toBe(
      'Next on Friday 4 Dec, to 63 guests as things stand.',
    );
    expect(rowOf(live, 'before').next).toBe('Next on Friday 18 Dec, to 9 guests as things stand.');
    expect(rowOf(seed('nextOne'), 'reminders').next).toBe(
      'Next on Friday 4 Dec, to 1 guest as things stand.',
    );
    expect(rowOf(seed('nextNone'), 'reminders').next).toBe(
      'Next on Friday 4 Dec, to nobody as things stand.',
    );
  });

  it('skips a date already passed when the event is published, and keeps the next one ahead', () => {
    const late = publish(seed('publishLate'));
    expect(planned(late.plan).some((p) => p.day === '2026-12-04')).toBe(false);
    expect(rowOf(late, 'reminders').next).toBe(
      'Next on Tuesday 8 Dec, to 3 guests as things stand.',
    );
  });

  it('skips today once 10:00 has passed there', () => {
    const plan: Plan = { ...live.plan, today: '2026-12-04', pastTen: true };
    expect(planned(plan)[0]?.day).toBe('2026-12-08');
    expect(planned({ ...plan, pastTen: false })[0]?.day).toBe('2026-12-04');
  });

  it('sends a guest due two things on one day one message, reply first', () => {
    const plan = withGuests(live.plan, [
      { id: 1, answer: 'coming', namesOwed: true, mealsOwed: true },
    ]);
    const meals: Plan = { ...plan, picksClose: '2026-12-11' };
    const sends = waiting(meals, 'reminders');
    expect(sends.map((s) => `${s.day}:${s.owed.join('+')}`)).toEqual([
      '2026-12-04:names+meals',
      '2026-12-10:names+meals',
    ]);
  });

  it('sends a guest at most four per event', () => {
    const plan: Plan = {
      ...withGuests(live.plan, [{ id: 1, answer: 'coming', namesOwed: true, mealsOwed: true }]),
      picksClose: '2026-12-15',
    };
    expect(planned(plan).filter((p) => p.key === 'reminders')).toHaveLength(7);
    expect(waiting(plan, 'reminders')).toHaveLength(4);
  });

  it('asks Not sure yet guests 14 days before the event without a reply-by date, picks close or not', () => {
    for (const picksClose of [null, '2026-12-15']) {
      const plan: Plan = { ...live.plan, replyBy: null, picksClose };
      expect(planned(plan).find((p) => p.due === 'notSure')?.day).toBe('2026-12-05');
      expect(rowOf({ ...live, plan }, 'reminders').unavailable).toBeNull();
    }
    expect(rowOf(seed('noReplyBy'), 'reminders').next).toBe(
      'Next on Saturday 5 Dec, to 3 guests as things stand.',
    );
  });

  it('stays available from the dates alone, with nobody Not sure yet', () => {
    const plan = withGuests({ ...live.plan, replyBy: null }, [
      { id: 1, answer: 'coming', namesOwed: false, mealsOwed: false },
    ]);
    const row = rowOf({ ...live, plan }, 'reminders');
    expect(row.unavailable).toBeNull();
    expect(row.next).toBe('Next on Saturday 5 Dec, to nobody as things stand.');
  });

  it('is unavailable only once the 14-days date has passed with neither date set', () => {
    const row = rowOf(seed('unavailable'), 'reminders');
    expect(row.unavailable).toBe('Set a reply-by date to use this.');
    expect(row.live).toBe(false);
    expect(row.next).toBeNull();
    expect(row.when).toContain('14 days before the event.');
    const onTheDay: Plan = { ...seed('unavailable').plan, today: '2026-12-05', pastTen: false };
    expect(unavailable(onTheDay, 'reminders')).toBe(false);
    expect(unavailable({ ...onTheDay, pastTen: true }, 'reminders')).toBe(true);
    expect(unavailable({ ...onTheDay, pastTen: true, picksClose: '2026-12-15' }, 'reminders')).toBe(
      false,
    );
  });

  it('keeps both off while a draft, with one line for both, and switches both on at publish', () => {
    const draft = seed('draft');
    expect(draftLine(draft)).toBe(
      'These are off while the event is a draft, and turn on when you publish it.',
    );
    expect(press(draft, 'reminders')).toBe(draft);
    const made = publish(draft);
    expect(draftLine(made)).toBeNull();
    expect(rowOf(made, 'reminders').shownOn && rowOf(made, 'before').shownOn).toBe(true);
  });

  it('asks before cancelling waiting sends, and counts every one of them', () => {
    const asked = press(live, 'reminders');
    expect(asked.confirm).toBe('reminders');
    expect(confirmWords(asked)).toEqual({
      title: 'Turn off reminders to answer?',
      body: 'The 129 messages waiting to go are cancelled.',
    });
    expect(confirmWords(seed('confirmRemindersOne'))?.body).toBe(
      'The message waiting to go is cancelled.',
    );
    expect(confirmWords(seed('confirmBefore'))?.body).toBe(
      '9 guests who are coming will not get it.',
    );
    expect(confirmWords(seed('confirmBeforeOne'))?.body).toBe(
      '1 guest who is coming will not get it.',
    );
  });

  it('turns off on Turn off, stays on on Keep it on, and hides the next line while off', () => {
    const asked = press(live, 'reminders');
    expect(keepOn(asked).on.reminders).toBe(true);
    const off = confirmOff(asked);
    expect(off.on.reminders).toBe(false);
    expect(off.said).toBe('Reminders to answer is off.');
    expect(rowOf(off, 'reminders').next).toBeNull();
    const back = press(off, 'reminders');
    expect(back.confirm).toBeNull();
    expect(rowOf(back, 'reminders').next).toBe(
      'Next on Friday 4 Dec, to 63 guests as things stand.',
    );
  });

  it('turns off at once with nothing waiting', () => {
    const none = seed('nextNone');
    expect(waiting(none.plan, 'reminders')).toHaveLength(0);
    const off: AutoState = press(none, 'reminders');
    expect(off.confirm).toBeNull();
    expect(off.on.reminders).toBe(false);
  });

  it('closes with one footer on how each guest is reached, as the web does (sc-112821)', () => {
    expect(AW.footer).toBe(
      'Automatic messages follow how each guest was invited. SMS and WhatsApp are used only when enabled for that message. Email can be used as a fallback. See who each message reached in All messages.',
    );
  });

  it('seeds every state', () => {
    for (const name of AUTO_STATES) expect(seed(name).plan.guests.length).toBeGreaterThan(0);
    expect(nextLine(seed('live').plan, 'before')).not.toBeNull();
  });
});

describe('The Automatic messages row in Messages (sc-3974, #107681)', () => {
  it('reads the two switches in the card’s own words', () => {
    expect(entryLine(seed('live'))).toBe('Reminders to answer · On · Before you come · On');
    expect(entryLine(seed('oneOff'))).toBe('Reminders to answer · Off · Before you come · On');
  });

  it('reads the card’s draft line while the event is a draft', () => {
    expect(entryLine(seed('draft'))).toBe(
      'These are off while the event is a draft, and turn on when you publish it.',
    );
  });

  it('reads Off for a message that cannot go yet', () => {
    expect(entryLine(seed('unavailable'))).toBe('Reminders to answer · Off · Before you come · On');
  });

  it('follows a switch as it is pressed', () => {
    const off = confirmOff(press(seed('live'), 'before'));
    expect(entryLine(off)).toBe('Reminders to answer · On · Before you come · Off');
  });
});

describe('Before you come (sc-4329)', () => {
  it('counts only the Coming guests it can reach: by email while its SMS and WhatsApp are off', () => {
    expect(rowOf(seed('bycEmailOnly'), 'before').next).toBe(
      'Next on Friday 18 Dec, to 9 guests as things stand.',
    );
    expect(rowOf(seed('bycPaidOn'), 'before').next).toBe(
      'Next on Friday 18 Dec, to 12 guests as things stand.',
    );
    expect(confirmWords(press(seed('bycPaidOn'), 'before'))?.body).toBe(
      '12 guests who are coming will not get it.',
    );
  });

  it('shows the second switch only while Before you come is on, off by default', () => {
    expect(rowOf(seed('live'), 'before').paid?.on).toBe(false);
    expect(rowOf(seed('draft'), 'before').paid).toBeNull();
    expect(rowOf(confirmOff(press(seed('live'), 'before')), 'before').paid).toBeNull();
    expect(rowOf(seed('live'), 'reminders').paid?.name).toBe('Also by SMS');
  });

  it('shows the figure whether the switch is on or off: off, what turning it on would add', () => {
    expect(rowOf(seed('bycEmailOnly'), 'before').paid?.credits).toBe('About 56 credits');
    expect(rowOf(seed('bycPaidOn'), 'before').paid?.credits).toBe('About 56 credits');
    expect(rowOf(seed('beforeNobody'), 'before').paid?.credits).toBe('About 12 credits');
    expect(rowOf(seed('alreadyGone'), 'before').paid?.credits).toBe('About 34 credits');
    expect(rowOf(seed('alreadyGonePaid'), 'before').paid?.credits).toBeNull();
    expect(rowOf(seed('alreadyGonePaid'), 'before').gone).toBe(
      'Sent on Friday 18 Dec, to 13 guests.',
    );
    const started = seed('alreadyGone');
    expect(
      rowOf({ ...started, plan: { ...started.plan, today: '2026-12-20' } }, 'before').paid?.credits,
    ).toBeNull();
  });

  it('counts each SMS’s own parts at its country’s rate, and each WhatsApp message at its country’s', () => {
    const plan = seed('live').plan;
    expect(beforeSms(plan)).toBe(
      "Adaeze and Tobi: Adaeze and Tobi's wedding is on December 19, 2026, 16:00 at The Ashcombe Rooms. Your details and check-in code: https://soirely.com/g/k3Vq9TzX2mLp8RwY4nB7cA",
    );
    expect(smsParts(beforeSms(plan))).toBe(2);
    expect(smsParts(beforeSms(plan).replace("'", '’'))).toBe(3);
    expect(paidCredits(plan)).toBe(2 * 9 + 4 + 2 * 14 + 2 + 2 * 2);
  });

  it('never says tomorrow, and states the date', () => {
    expect(beforeSms(seed('live').plan)).not.toMatch(/tomorrow/iu);
  });

  it('asks nothing either way, and says only that it is on or off', () => {
    const on = pressPaid(seed('live'));
    expect(on.paid).toBe(true);
    expect(on.confirm).toBeNull();
    expect(on.said).toBe('Also by SMS and WhatsApp is on.');
    expect(pressPaid(on).said).toBe('Also by SMS and WhatsApp is off.');
    const draft = seed('draft');
    expect(pressPaid(draft)).toBe(draft);
  });

  it('reads Sent on once the day’s send has gone, late Coming counted, and keeps the switch on', () => {
    const gone = rowOf(seed('alreadyGone'), 'before');
    expect(gone.shownOn).toBe(true);
    expect(gone.next).toBeNull();
    expect(gone.gone).toBe('Sent on Friday 18 Dec, to 10 guests.');
  });

  it('turns off at once when nobody it can reach is waiting', () => {
    const nobody = seed('beforeNobody');
    expect(rowOf(nobody, 'before').next).toBe('Next on Friday 18 Dec, to nobody as things stand.');
    const off = press(nobody, 'before');
    expect(off.confirm).toBeNull();
    expect(off.on.before).toBe(false);
    expect(press(seed('alreadyGone'), 'before').confirm).toBeNull();
  });
});

describe('Turn off counts Before you come’s recovery still waiting (sc-172092)', () => {
  it('asks, counting a Try SMS instead text waiting for quiet hours, and cancels it', () => {
    const asked = press(seed('alreadyGoneRecovery'), 'before');

    expect(asked.confirm).toBe('before');
    expect(confirmWords(asked)?.body).toBe(AW.beforeBody_one);
    const off = confirmOff(asked);
    expect(off.on.before).toBe(false);
    expect(off.recovering).toBe(0);
  });
});

describe('Reminders to answer’s own figure (sc-5937), as the web’s', () => {
  it('counts every text still to go to everyone who owes one now: Kemi’s two 2-part texts to Nigeria and Ana’s two texts to the US, and nothing for Oliver and Femi, invited by WhatsApp and reminded by email', () => {
    const words = reminderSms(['reply'], 'Kemi', cardAbout(live.plan));

    expect(words).toBe(
      'Adaeze and Tobi: Kemi, can you come to Adaeze and Tobi’s wedding on December 19, 2026? Please reply by December 11, 2026 at [their own link]'.replace(
        '’',
        "'",
      ),
    );
    expect(reminderParts(words)).toBe(2);
    expect(remindersCredits(live.plan, cardAbout(live.plan))).toBe(2 * 124 + 2 * 4);
    expect(rowOf(live, 'reminders').paid?.credits).toBe('About 256 credits');
  });

  it('shows no figure switched off, with nothing paid to send, or while it cannot go', () => {
    expect(rowOf(seed('oneOff'), 'reminders').paid?.credits ?? null).toBeNull();
    expect(rowOf(seed('nextOne'), 'reminders').paid?.credits ?? null).toBeNull();
    expect(rowOf(seed('draft'), 'reminders').paid?.credits ?? null).toBeNull();
    expect(rowOf(seed('unavailable'), 'reminders').paid?.credits ?? null).toBeNull();
  });

  it('keeps Before you come’s figure beside its own switch, never on its row', () => {
    expect(rowOf(live, 'before').paid?.credits).toBe('About 56 credits');
    expect(rowOf(seed('bycPaidOn'), 'reminders').paid?.credits).toBe('About 256 credits');
  });

  it('changes as a guest answers, and has no figure with no reply-by when only Femi, reminded by email, is left to ask', () => {
    const [kemi, ...rest] = live.plan.guests;
    if (kemi == null) throw new Error('no Kemi');
    const coming = withGuests(live.plan, [{ ...kemi, answer: 'coming' }, ...rest]);

    expect(remindersCredits(coming, cardAbout(coming))).toBe(256 - 2 * 124);
    expect(rowOf(seed('noReplyBy'), 'reminders').paid?.credits ?? null).toBeNull();
  });

  it('counts an invitee texted in a country with no WhatsApp rate, at its SMS rate', () => {
    const clock = new Date(`${live.plan.today}T09:00:00Z`);
    const one = (country: string, by: 'sms' | 'whatsApp') => {
      const plan = invitedPlan(
        clock,
        live.plan.eventDay,
        live.plan.replyBy,
        invitedGuest(0, 'Lupe', country, by),
      );

      return remindersCredits(plan, cardAbout(plan));
    };

    expect(one('US', 'sms')).toBeGreaterThan(0);
    expect(one('MX', 'sms')).toBe((one('US', 'sms') / 2) * 29);
    expect(invitedGuest(0, 'Lupe', 'MX', 'whatsApp')).toEqual([]);
  });

  it('counts a text sent once once: under Before you come while it and its texts are on, under Reminders to answer otherwise', () => {
    const plan: Plan = {
      ...live.plan,
      replyBy: live.plan.eventDay,
      guests: [
        {
          id: 1,
          answer: 'coming',
          namesOwed: true,
          mealsOwed: false,
          greeting: 'Kemi',
          phone: { country: 'US', by: 'sms' },
        },
      ],
    };
    const one = reminderParts(reminderSms(['names'], 'Kemi', cardAbout(plan))) * 2;

    expect(remindersCredits(plan, cardAbout(plan), false)).toBe(2 * one);
    expect(remindersCredits(plan, cardAbout(plan), true)).toBe(one);

    const paidOnly: AutoState = { ...live, plan, paid: true };
    expect(rowOf(paidOnly, 'reminders').paid?.credits).toBe(`About ${one} credits`);
    expect(
      rowOf({ ...paidOnly, on: { ...live.on, before: false } }, 'reminders').paid?.credits,
    ).toBe(`About ${2 * one} credits`);
    expect(
      rowOf({ ...paidOnly, paid: false, remindersSms: true }, 'before').paid?.credits,
    ).toBeNull();
    expect(rowOf({ ...paidOnly, paid: false }, 'before').paid?.credits).toBe(
      creditsWords(paidCredits(plan)),
    );

    const tayo: Guest = {
      id: 2,
      answer: 'coming',
      namesOwed: false,
      mealsOwed: false,
      greeting: 'Tayo',
      phone: { country: 'GB', by: 'whatsApp' },
    };
    const two: Plan = { ...plan, guests: [...plan.guests, tayo] };
    const offTotal = remindersCredits(two, cardAbout(two), false);
    const onTotal = remindersCredits(two, cardAbout(two), true) + paidCredits(two, true);
    expect(onTotal - offTotal).toBeGreaterThan(0);
    expect(onTotal - offTotal).toBeLessThan(paidCredits(two, true));
    expect(
      rowOf({ ...paidOnly, plan: two, paid: false, remindersSms: true }, 'before').paid?.credits,
    ).toBe(creditsWords(onTotal - offTotal));

    const remindersOff: AutoState = {
      ...paidOnly,
      paid: false,
      on: { reminders: false, before: true },
    };
    expect(rowOf(remindersOff, 'before').paid?.credits).toBe(creditsWords(paidCredits(plan, true)));
  });

  it('words the invitation’s line in the plural family, and leaves it out at 0 or with the message off', () => {
    expect(remindersLine(1)).toBe(
      'Reminders to answer then go out too. Their texts use up to about 1 credit if nobody answers.',
    );
    expect(remindersLine(292)).toBe(
      'Reminders to answer then go out too. Their texts use up to about 292 credits if nobody answers.',
    );
    expect(remindersLine(0)).toBeNull();
    expect(remindersLine(292, false)).toBeNull();
  });
});

describe('Reminders to answer by SMS only when the host ticks it (sc-163997)', () => {
  it('starts off, with what switching it on would add beside its own switch', () => {
    const live = seed('live');
    const sms = rowOf(live, 'reminders').paid;
    expect(live.remindersSms).toBe(false);
    expect(sms?.on).toBe(false);
    expect(sms?.credits).toBe('About 256 credits');
    expect(rowOf(seed('remindersSmsOn'), 'reminders').paid?.credits).toBe('About 256 credits');
  });

  it('shows the switch with no figure at 0, and no switch while the main one is off', () => {
    const none = rowOf(seed('remindersSmsNone'), 'reminders').paid;
    expect(none?.on).toBe(true);
    expect(none?.credits).toBeNull();
    expect(rowOf(seed('oneOff'), 'reminders').paid).toBeNull();
  });

  it('turns on and off with no confirm, saying only which, and not on a draft', () => {
    const on = pressRemindersSms(seed('live'));
    expect(on.remindersSms).toBe(true);
    expect(on.confirm).toBeNull();
    expect(on.said).toBe('Also by SMS is on.');
    expect(pressRemindersSms(on).said).toBe('Also by SMS is off.');
    expect(pressRemindersSms(seed('draft')).remindersSms).toBe(false);
  });

  it('words the checkbox in its two plural families, the second left out at 0', () => {
    expect(remindersTick(1, 0, true, false)).toEqual({
      label: 'Also send Reminders to answer by SMS',
      cost: 'Up to about 1 credit if nobody answers.',
      missed: null,
    });
    expect(remindersTick(292, 1, true, false)?.missed).toBe(
      'Without SMS, 1 guest with no email address will miss these reminders.',
    );
    expect(remindersTick(292, 3, true, false)).toEqual({
      label: 'Also send Reminders to answer by SMS',
      cost: 'Up to about 292 credits if nobody answers.',
      missed: 'Without SMS, 3 guests with no email address will miss these reminders.',
    });
  });

  it('shows no checkbox while the setting is on, with Reminders to answer off, or at 0, and sc-5937’s line only while it is on', () => {
    expect(remindersTick(292, 1, true, true)).toBeNull();
    expect(remindersTick(292, 1, false, false)).toBeNull();
    expect(remindersTick(0, 1, true, false)).toBeNull();
    expect(remindersLine(292, true, false)).toBeNull();
    expect(remindersLine(292, true, true)).not.toBeNull();
  });
});

describe('Reminders to answer by WhatsApp (sc-181859)', () => {
  const words = { on: 'On', off: 'Off' };

  it('adds a third switch, Also by WhatsApp, off by default, its figure one Utility message a guest a day', () => {
    expect(rowOf(seed('live'), 'reminders').whatsApp).toEqual({
      name: 'Also by WhatsApp',
      on: false,
      live: true,
      credits: 'About 12 credits',
      words,
    });
    expect(rowOf(seed('remindersWhatsAppOn'), 'reminders').whatsApp?.on).toBe(true);
    expect(rowOf(seed('remindersWhatsAppOn'), 'reminders').whatsApp?.credits).toBe(
      'About 12 credits',
    );
  });

  it('keeps each channel’s figure to its own guests: SMS’s 256 is unchanged by WhatsApp', () => {
    const both = rowOf(seed('remindersPaidBoth'), 'reminders');

    expect(both.paid?.credits).toBe('About 256 credits');
    expect(both.whatsApp?.credits).toBe('About 12 credits');
    expect(remindersWhatsAppCredits(seed('live').plan)).toBe(12);
  });

  it('reads both paid rows and the footer in Spanish, French and Portuguese, for the phone fit check', () => {
    for (const [name, sms, whatsApp, on, smsCredits, whatsAppCredits, footer] of [
      [
        'remindersPaidBothEs',
        'También por SMS',
        'También por WhatsApp',
        'Activado',
        'Aproximadamente 256 créditos',
        'Aproximadamente 12 créditos',
        'El envío automático',
      ],
      [
        'remindersPaidBothFr',
        'Aussi par SMS',
        'Aussi par WhatsApp',
        'Activé',
        'Environ 256 crédits',
        'Environ 12 crédits',
        'L’envoi automatique',
      ],
      [
        'remindersPaidBothPt',
        'Também por SMS',
        'Também por WhatsApp',
        'Ativado',
        'Cerca de 256 créditos',
        'Cerca de 12 créditos',
        'O envio automático',
      ],
    ] as const) {
      const state = seed(name);
      const row = rowOf(state, 'reminders');

      expect(row.paid).toMatchObject({ name: sms, on: true, credits: smsCredits });
      expect(row.whatsApp).toMatchObject({ name: whatsApp, on: true, credits: whatsAppCredits });
      expect(row.whatsApp?.words.on).toBe(on);
      expect(footerOf(state).startsWith(footer)).toBe(true);
    }
    expect(footerOf(seed('remindersPaidBoth'))).toBe(AW.footer);
  });

  it('shows the switch with no figure at a calculated 0', () => {
    expect(rowOf(seed('remindersWhatsAppNone'), 'reminders').whatsApp).toEqual({
      name: 'Also by WhatsApp',
      on: false,
      live: true,
      credits: null,
      words,
    });
  });

  it('cannot be turned on while its figure loads or cannot be worked out, and can always be turned off', () => {
    const loading = seed('remindersWhatsAppLoading');
    const off = seed('remindersWhatsAppUnavailable');
    const on = seed('remindersWhatsAppUnavailableOn');

    expect(rowOf(loading, 'reminders').whatsApp).toMatchObject({
      live: false,
      credits: null,
      note: 'Working out the cost…',
    });
    expect(rowOf(off, 'reminders').whatsApp).toMatchObject({
      live: false,
      credits: null,
      note: 'Credit estimate unavailable.',
    });
    expect(pressWhatsApp(loading)).toBe(loading);
    expect(pressWhatsApp(off)).toBe(off);
    expect(rowOf(on, 'reminders').whatsApp).toMatchObject({
      live: true,
      note: 'Credit estimate unavailable.',
    });
    expect(pressWhatsApp(on).remindersWhatsApp).toBe(false);
  });

  it('turns on and off with no confirm, leaving SMS and Before you come as they were', () => {
    const on = pressWhatsApp(seed('live'));

    expect(on.remindersWhatsApp).toBe(true);
    expect(on.confirm).toBeNull();
    expect(on.remindersSms).toBe(false);
    expect(on.paid).toBe(false);
    expect(on.said).toBe('Also by WhatsApp is on.');
    expect(pressWhatsApp(on).said).toBe('Also by WhatsApp is off.');
  });

  it('stays with Reminders to answer off while a saved ask is due, counting that ask alone', () => {
    const row = rowOf(seed('remindersFollowUp'), 'reminders');

    expect(row.shownOn).toBe(false);
    expect(row.next).toBeNull();
    expect(row.paid).toBeNull();
    expect(row.whatsApp).toEqual({
      name: 'Also by WhatsApp',
      on: true,
      live: true,
      credits: 'About 2 credits',
      words,
    });
    expect(row.savedAsk).toBe(
      'The reminder requested by 1 guest is still scheduled for Saturday 5 Dec.',
    );
    expect(pressWhatsApp(seed('remindersFollowUp')).remindersWhatsApp).toBe(false);
    expect(rowOf(seed('oneOff'), 'reminders').whatsApp).toBeNull();
    expect(rowOf(seed('oneOff'), 'reminders').savedAsk).toBeNull();
  });

  it('words the saved ask in l10n’s plural family, the count in the locale and the date with its weekday (#188609)', () => {
    expect(savedAskWords(0, '2026-12-05')).toBeNull();
    expect(savedAskWords(2, '2026-12-05')).toBe(
      'The reminder requested by 2 guests is still scheduled for Saturday 5 Dec.',
    );
    expect(savedAskWords(1_000_000, '2026-12-05')).toBe(
      'The reminder requested by 1,000,000 guests is still scheduled for Saturday 5 Dec.',
    );
    expect(savedAskWords(1, '2026-12-05', 'es')).toBe(
      'El recordatorio que pidió 1 invitado sigue previsto para el sábado, 5 de diciembre.',
    );
    expect(savedAskWords(2, '2026-12-05', 'es')).toBe(
      'El recordatorio que pidieron 2 invitados sigue previsto para el sábado, 5 de diciembre.',
    );
    expect(savedAskWords(1_000_000, '2026-12-05', 'es')).toMatch(
      /^El recordatorio que pidieron 1.000.000 de invitados sigue previsto para el sábado/u,
    );
    expect(savedAskWords(1, '2026-12-05', 'fr')).toBe(
      'Le rappel demandé par 1 invité reste prévu le samedi 5 décembre.',
    );
    expect(savedAskWords(1_000_000, '2026-12-05', 'fr')).toMatch(
      / d’invités reste prévu le samedi/u,
    );
    expect(savedAskWords(1, '2026-12-05', 'pt')).toBe(
      'O lembrete pedido por 1 convidado continua marcado para sábado, 5 de dezembro.',
    );
    expect(savedAskWords(1_000_000, '2026-12-05', 'pt')).toMatch(
      / de convidados continua marcado/u,
    );
  });

  it('words the figure’s loading and unavailable lines and the checkbox in each locale (#188510, #188609)', () => {
    expect([waFigureWords('loading'), waFigureWords('unavailable')]).toEqual([
      'Working out the cost…',
      'Credit estimate unavailable.',
    ]);
    expect([waFigureWords('loading', 'es'), waFigureWords('unavailable', 'es')]).toEqual([
      'Calculando el coste…',
      'Estimación de créditos no disponible.',
    ]);
    expect(waFigureWords('loading', 'fr')).toBe('Calcul du coût…');
    expect(waFigureWords('unavailable', 'pt')).toBe('Estimativa de créditos indisponível.');
    expect(waEstimateWords(1_000_000)).toBe(
      'Up to about 1,000,000 credits for WhatsApp reminders.',
    );
    expect(waEstimateWords(14, 'es')).toBe(
      'Hasta aproximadamente 14 créditos para los recordatorios por WhatsApp.',
    );
    expect(waMissedWords(1, 'es')).toBe(
      'Sin WhatsApp, 1 invitado sin una dirección de correo válida para el envío se quedará sin estos recordatorios.',
    );
  });

  it('shows the Spanish estimate states and dated notice on their own boards', () => {
    expect(rowOf(seed('remindersWhatsAppLoadingEs'), 'reminders').whatsApp?.note).toBe(
      'Calculando el coste…',
    );
    expect(rowOf(seed('remindersWhatsAppUnavailableEs'), 'reminders').whatsApp?.note).toBe(
      'Estimación de créditos no disponible.',
    );
    expect(rowOf(seed('remindersFollowUpEs'), 'reminders').savedAsk).toBe(
      'El recordatorio que pidió 1 invitado sigue previsto para el sábado, 5 de diciembre.',
    );
    expect(rowOf(seed('remindersFollowUpEs'), 'reminders').whatsApp?.name).toBe(
      'También por WhatsApp',
    );
    expect(pressWhatsApp(seed('remindersFollowUpEs')).said).toBe('También por WhatsApp is off.');
    expect(rowOf(seed('remindersFollowUpViewOnlyEs'), 'reminders').savedAsk).toBe(
      'El recordatorio que pidió 1 invitado sigue previsto para el sábado, 5 de diciembre.',
    );
  });

  it('reads the same without messages.manage, whose screen shows it read-only', () => {
    const screen = readFileSync(join(import.meta.dirname, 'AutomaticScreen.tsx'), 'utf8');

    expect(AUTO_VIEW_ONLY).toEqual([
      'viewOnly',
      'remindersFollowUpViewOnly',
      'remindersFollowUpViewOnlyEs',
    ]);
    expect(screen).toContain("AUTO_VIEW_ONLY.map((state) => [state, 'noManage'])");
    expect(screen).toContain('disabled={!paid.live || !manage}');
    expect(screen).toContain('onPress={(id) => apply(pressWhatsApp(s), id)}');
    expect(rowOf(seed('remindersFollowUpViewOnly'), 'reminders')).toEqual(
      rowOf(seed('remindersFollowUp'), 'reminders'),
    );
  });

  it('shows the checkbox while off, the line while on, and neither at 0, with reminders off or without messages.manage', () => {
    expect(whatsAppCheck(12, 1, true, false).tick).toEqual({
      label: 'Also send Reminders to answer by WhatsApp',
      cost: 'Up to about 12 credits for WhatsApp reminders.',
      missed: 'Without WhatsApp, 1 guest with no usable email address will miss these reminders.',
    });
    expect(whatsAppCheck(12, 0, true, false).tick?.missed).toBeNull();
    expect(whatsAppCheck(12, 0, true, true)).toEqual({
      line: 'Up to about 12 credits for WhatsApp reminders.',
      tick: null,
    });
    const none = { line: null, tick: null };
    expect(whatsAppCheck(0, 1, true, false)).toEqual(none);
    expect(whatsAppCheck(12, 1, false, false)).toEqual(none);
    expect(whatsAppCheck(12, 1, true, false, false)).toEqual(none);
  });
});
