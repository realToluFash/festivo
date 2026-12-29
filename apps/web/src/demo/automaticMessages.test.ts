import { describe, expect, it } from 'vitest';

import {
  AUTO_STATES,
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
  pressWhatsApp,
  publish,
  reminderSms,
  remindersCheck,
  remindersCredits,
  remindersLine,
  remindersTick,
  remindersWhatsAppCredits,
  rowOf,
  whatsAppCheck,
  seed,
  unavailable,
  waiting,
} from './automaticMessages.ts';
import { asSent, smsParts } from './inviteSms.ts';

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
    expect(rowOf(seed('oneOff'), 'reminders').paid).toBeNull();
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
      "Adaeze and Tobi: Adaeze and Tobi's wedding is on December 19, 2026, 16:00 at The Landmark. Your details and check-in code: https://soirely.com/g/k3Vq9TzX2mLp8RwY4nB7cA",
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

  it('counts a Try SMS instead text still waiting after its send, and cancels it on Turn off (sc-172092)', () => {
    const asked = press(seed('alreadyGoneRecovery'), 'before');
    expect(asked.confirm).toBe('before');
    expect(confirmWords(asked)?.body).toBe(AW.beforeBody_one);
    const off = confirmOff(asked);
    expect(off.on.before).toBe(false);
    expect(off.recovering).toBe(0);
    expect(press(off, 'before').on.before).toBe(true);
  });
});

describe('Reminders to answer’s own figure (sc-5937)', () => {
  it('counts every text still to go to everyone who owes one now: Kemi’s two 2-part texts to Nigeria and Ana’s two texts to the US, and nothing for Oliver and Femi, invited by WhatsApp and reminded by email', () => {
    const text = asSent(reminderSms(['reply'], 'Kemi', cardAbout(live.plan)));

    expect(text.text).toBe(
      "Adaeze and Tobi: Kemi, can you come to Adaeze and Tobi's wedding on December 19, 2026? Please reply by December 11, 2026 at [their own link]",
    );
    expect(text.parts).toBe(2);
    expect(remindersCredits(live.plan, cardAbout(live.plan))).toBe(2 * 124 + 2 * 4);
    expect(rowOf(live, 'reminders').paid?.credits).toBe('About 256 credits');
  });

  it('shows no figure switched off, with nothing paid to send, or while it cannot go', () => {
    expect(rowOf(seed('oneOff'), 'reminders').paid?.credits ?? null).toBeNull();
    expect(rowOf(seed('nextOne'), 'reminders').paid?.credits).toBeNull();
    expect(rowOf(seed('draft'), 'reminders').paid?.credits ?? null).toBeNull();
    expect(rowOf(seed('unavailable'), 'reminders').paid?.credits ?? null).toBeNull();
  });

  it('keeps Before you come’s figure beside its own switch', () => {
    expect(rowOf(live, 'before').paid?.credits).toBe('About 56 credits');
  });

  it('changes as a guest answers, and has no figure with no reply-by when only Femi, reminded by email, is left to ask', () => {
    const [kemi, ...rest] = live.plan.guests;
    if (kemi == null) throw new Error('no Kemi');
    const coming = withGuests(live.plan, [{ ...kemi, answer: 'coming' }, ...rest]);

    expect(remindersCredits(coming, cardAbout(coming))).toBe(256 - 2 * 124);
    expect(rowOf(seed('noReplyBy'), 'reminders').paid?.credits).toBeNull();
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
    const one = asSent(reminderSms(['names'], 'Kemi', cardAbout(plan))).parts * 2;

    expect(remindersCredits(plan, cardAbout(plan), false)).toBe(2 * one);
    expect(remindersCredits(plan, cardAbout(plan), true)).toBe(one);

    const paidOnly: AutoState = { ...live, plan, paid: true, remindersSms: true };
    expect(rowOf(paidOnly, 'reminders').paid?.credits).toBe(`About ${one} credits`);
    expect(
      rowOf({ ...paidOnly, on: { ...live.on, before: false } }, 'reminders').paid?.credits,
    ).toBe(`About ${2 * one} credits`);

    expect(rowOf({ ...paidOnly, paid: false }, 'before').paid?.credits).toBeNull();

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
    expect(rowOf({ ...paidOnly, plan: two, paid: false }, 'before').paid?.credits).toBe(
      creditsWords(onTotal - offTotal),
    );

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
  it('words the checkbox in its two plural families, leaving the second sentence out at 0', () => {
    expect(remindersTick(1, 1, true, false)).toEqual({
      label: 'Also send Reminders to answer by SMS',
      cost: 'Up to about 1 credit if nobody answers.',
      missed: 'Without SMS, 1 guest with no email address will miss these reminders.',
    });
    expect(remindersTick(292, 3, true, false)).toEqual({
      label: 'Also send Reminders to answer by SMS',
      cost: 'Up to about 292 credits if nobody answers.',
      missed: 'Without SMS, 3 guests with no email address will miss these reminders.',
    });
    expect(remindersTick(292, 0, true, false)?.missed).toBeNull();
  });

  it('shows no checkbox at 0, with Reminders to answer off, or while the setting is on', () => {
    expect(remindersTick(0, 2, true, false)).toBeNull();
    expect(remindersTick(292, 2, false, false)).toBeNull();
    expect(remindersTick(292, 2, true, true)).toBeNull();
  });

  it('shows sc-5937’s line only while the setting is on, and the checkbox only while it is off', () => {
    expect(remindersCheck(292, 0, true, false).line).toBeNull();
    expect(remindersCheck(292, 0, true, false).tick).not.toBeNull();
    expect(remindersCheck(292, 0, true, true)).toEqual({ line: remindersLine(292), tick: null });
  });

  it('gives Reminders to answer a second switch, Also by SMS, off by default, with the figure beside it', () => {
    const off = rowOf(seed('live'), 'reminders').paid;
    const on = rowOf(seed('remindersSmsOn'), 'reminders').paid;

    expect(off).toEqual({
      name: 'Also by SMS',
      on: false,
      live: true,
      credits: 'About 256 credits',
    });
    expect(on).toEqual({ name: 'Also by SMS', on: true, live: true, credits: 'About 256 credits' });
    expect(rowOf(seed('remindersSmsNone'), 'reminders').paid).toEqual({
      name: 'Also by SMS',
      on: true,
      live: true,
      credits: null,
    });
    expect(rowOf(seed('draft'), 'reminders').paid).toBeNull();
  });

  it('turns Also by SMS on and off with no confirm, saying only which', () => {
    const on = pressPaid(seed('live'), 'reminders');

    expect(on.remindersSms).toBe(true);
    expect(on.paid).toBe(false);
    expect(on.said).toBe('Also by SMS is on.');
    expect(pressPaid(on, 'reminders').said).toBe('Also by SMS is off.');
  });
});

describe('Reminders to answer by WhatsApp (sc-181859)', () => {
  it('adds a third switch, Also by WhatsApp, off by default, its figure one Utility message a guest a day', () => {
    expect(rowOf(seed('live'), 'reminders').whatsApp).toEqual({
      name: 'Also by WhatsApp',
      on: false,
      live: true,
      credits: 'About 12 credits',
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

  it('shows the switch with no figure at a calculated 0', () => {
    expect(rowOf(seed('remindersWhatsAppNone'), 'reminders').whatsApp).toEqual({
      name: 'Also by WhatsApp',
      on: false,
      live: true,
      credits: null,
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
    expect(on.remindersSms).toBe(false);
    expect(on.paid).toBe(false);
    expect(on.said).toBe('Also by WhatsApp is on.');
    expect(pressWhatsApp(on).said).toBe('Also by WhatsApp is off.');
  });

  it('shows the Spanish estimate states and dated notice on their own boards, read-only too', () => {
    expect(rowOf(seed('remindersWhatsAppLoadingEs'), 'reminders').whatsApp).toEqual({
      name: 'También por WhatsApp',
      on: false,
      live: false,
      credits: null,
      words: { on: 'Activado', off: 'Desactivado' },
      note: 'Calculando el coste…',
    });
    expect(rowOf(seed('remindersWhatsAppUnavailableEs'), 'reminders').whatsApp?.note).toBe(
      'Estimación de créditos no disponible.',
    );
    for (const name of ['remindersFollowUpEs', 'remindersFollowUpViewOnlyEs'] as const) {
      expect(rowOf(seed(name), 'reminders').savedAsk).toBe(
        'El recordatorio que pidió 1 invitado sigue previsto para el sábado, 5 de diciembre.',
      );
      expect(rowOf(seed(name), 'reminders').whatsApp?.credits).toBe('Aproximadamente 2 créditos');
    }
    expect(pressWhatsApp(seed('remindersFollowUpEs')).said).toBe('También por WhatsApp is off.');
    expect(AUTO_VIEW_ONLY).toContain('remindersFollowUpViewOnlyEs');
    expect(AUTO_VIEW_ONLY).not.toContain('remindersFollowUpEs');
  });

  it('stays with Reminders to answer off while a saved ask is due, counting that ask alone', () => {
    const row = rowOf(seed('remindersFollowUp'), 'reminders');

    expect(row.shownOn).toBe(false);
    expect(row.paid).toBeNull();
    expect(row.whatsApp).toEqual({
      name: 'Also by WhatsApp',
      on: true,
      live: true,
      credits: 'About 2 credits',
    });
    expect(row.savedAsk).toBe(
      'The reminder requested by 1 guest is still scheduled for Saturday 5 Dec.',
    );
    expect(rowOf(seed('oneOff'), 'reminders').whatsApp).toBeNull();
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
