import { describe, expect, it } from 'vitest';

import { EVENT_STATES, EVENTS_PAGES, sampleEvent } from './events.ts';
import {
  type MakeLiveState,
  type Offer,
  ASK,
  MAKE_LIVE_STATES,
  costOf,
  hostTyped,
  isMakeLive,
  lw,
  maySend,
  offerOf,
  phaseOf,
  seededEvent,
  smsAboutOf,
} from './makeLive.ts';
import { WEDDING, sampleGuests } from './guests.ts';
import { inviteSmsOf, oneGuestOf } from './inviteSms.ts';

const OWN: Partial<Record<MakeLiveState, string>> = {
  makeLiveEndPassed: 'evt-shower-2',
  makeLiveNoOffer: 'evt-cena-4',
  madeLive: 'evt-cena-4',
};

function seeded(state: MakeLiveState) {
  const event = sampleEvent(EVENT_STATES[state] ?? '');

  if (event == null) throw new Error(`no event for ${state}`);

  return seededEvent(event, state);
}

function offered(state: MakeLiveState): Offer {
  const offer = offerOf(seeded(state), state);

  if (offer == null) throw new Error(`no offer in ${state}`);

  return offer;
}

describe('Make live and the offer to send invitations (sc-3971)', () => {
  it('links every state once, each on the event the brief names', () => {
    const links = EVENTS_PAGES.flatMap((page) => page.states.map((one) => one.to));

    expect(MAKE_LIVE_STATES.map((one) => one.key)).toEqual([
      'makeLive',
      'makeLiveMaking',
      'makeLiveNotMade',
      'makeLiveHost',
      'makeLiveHostBlank',
      'makeLiveChanged',
      'makeLiveCannotSend',
      'makeLiveOffer',
      'makeLiveOfferEmail',
      'makeLiveOfferOne',
      'makeLiveOfferNoEmail',
      'makeLiveOfferWaits',
      'makeLiveOfferPart',
      'makeLiveOfferWhatsApp',
      'makeLiveOfferWhatsAppOnly',
      'makeLiveOfferWhatsAppNoEmail',
      'makeLiveOfferWhatsAppWaits',
      'makeLiveOfferSending',
      'makeLiveOfferSent',
      'makeLiveOfferNotYet',
      'makeLiveOfferNotSent',
      'makeLiveOfferStopped',
      'makeLiveOfferNobody',
      'makeLiveOfferRefused',
      'makeLiveOfferForbidden',
      'makeLiveOfferNotAvailable',
      'makeLiveCannotText',
      'makeLiveCannotTextOne',
      'makeLiveCannotTextNobody',
      'makeLiveCannotTextMixed',
      'makeLiveCannotTextCloses',
      'makeLiveEndPassed',
      'makeLiveNoOffer',
      'madeLive',
    ]);
    for (const { key } of MAKE_LIVE_STATES) {
      const id = OWN[key] ?? 'evt-draft-4';

      expect(EVENT_STATES[key], key).toBe(id);
      expect(
        links.filter((one) => one === `/demo/events/${id}?state=${key}`),
        key,
      ).toHaveLength(1);
    }
    expect(MAKE_LIVE_STATES).toHaveLength(34);
    expect(isMakeLive('makeLiveOfferRefused')).toBe(true);
    expect(isMakeLive('draft')).toBe(false);
  });

  it('names the host unless the state asks for one, and is Live from the offer on', () => {
    expect(seeded('makeLive')).toMatchObject({ hosts: ['Bisi Akindele'], status: 'draft' });
    expect(seeded('makeLiveHost').hosts).toEqual([]);
    expect(seeded('makeLiveHostBlank').hosts).toEqual([]);
    expect(seeded('makeLiveChanged').status).toBe('live');
    expect(seeded('makeLiveOffer').status).toBe('live');
    expect(seeded('makeLiveOfferNotYet').status).toBe('live');
    expect(seeded('makeLiveOfferEmail').status).toBe('live');
    expect(seeded('makeLiveOfferRefused').status).toBe('live');
    expect(seeded('makeLiveOfferNotAvailable').status).toBe('live');
    expect(seeded('madeLive')).toMatchObject({ hosts: ['Fundación Lucía'], status: 'live' });
    expect(seeded('makeLiveNoOffer')).toMatchObject({
      hosts: ['Fundación Lucía'],
      status: 'draft',
    });
    expect(seeded('makeLiveEndPassed').status).toBe('draft');
    expect(maySend('makeLiveCannotSend')).toBe(false);
    expect(maySend('makeLive')).toBe(true);
    expect(maySend(null)).toBe(true);
  });

  it('takes Host 1 as typed, a line break as a space, and nothing as empty', () => {
    expect(hostTyped('  Bisi\nAkindele ')).toBe('Bisi Akindele');
    expect(hostTyped('Bisi\r\n\r\nAkindele')).toBe('Bisi Akindele');
    expect(hostTyped(' \n ')).toBeNull();
  });

  it('offers to the 11 Not yet invited, the one nobody reaches among them, toasts the 10 reached, and prices the three texts by their numbers: 2 × (62 + 9 + 2)', () => {
    const offer = offered('makeLiveOffer');

    expect(offer).toEqual({
      count: 11,
      reached: 10,
      texts: [124, 18, 4],
      emails: 10,
      balance: 250,
      whatsApp: 0,
      whatsAppCredits: 0,
      reminders: 292,
      missed: 0,
      remindersWhatsApp: 0,
      missedWhatsApp: 0,
    });
    expect(lw.many('offerTitle', offer.count)).toBe('Send invitations to 11 guests now?');
    expect(lw.many('queued', offer.reached)).toBe('Invitations queued. Sending to 10 guests now.');
    expect(costOf(offer)).toEqual({
      credits: 'Texts use 146 credits. Credits after sending: 104.',
      either: null,
      waits: null,
      reminders: null,
      tick: tickOf(292),
      whatsAppReminders: null,
      whatsAppTick: null,
    });
  });

  it('dates the offer’s texts in the event’s zone with no weekday, and the reply-by as a date, not as ISO', () => {
    const draft = seeded('makeLiveOffer');
    const wedding = sampleEvent(WEDDING);

    if (wedding == null) throw new Error('no wedding');

    expect(smsAboutOf(draft)).toMatchObject({
      date: 'January 9, 2027',
      replyBy: 'December 18, 2026',
    });
    expect(smsAboutOf(wedding)).toMatchObject({
      date: 'November 5, 2026',
      replyBy: 'November 4, 2026',
    });

    const [guest] = sampleGuests(WEDDING);

    if (guest == null) throw new Error('no wedding guest');

    const { text } = inviteSmsOf(oneGuestOf(guest), smsAboutOf(wedding));

    expect(text).toContain('on November 5, 2026. Please reply by November 4, 2026 at');
    expect(text).not.toMatch(/day|2026-11-04/);
  });

  it('sends only the texts whose whole cost is covered, and says what waits in sc-3963’s lines', () => {
    expect(offered('makeLiveOfferPart').balance).toBe(100);
    expect(costOf(offered('makeLiveOfferPart'))).toEqual({
      credits: 'Texts use 22 credits.',
      either: 'Email goes either way.',
      waits: ['1 SMS message will wait for credits.'],
      reminders: null,
      tick: tickOf(292),
      whatsAppReminders: null,
      whatsAppTick: null,
    });
    expect(costOf(offered('makeLiveOfferWaits'))).toEqual({
      credits: null,
      either: 'Email goes either way.',
      waits: ['3 SMS messages will wait for credits.'],
      reminders: null,
      tick: tickOf(292),
      whatsAppReminders: null,
      whatsAppTick: null,
    });
    expect(
      costOf({
        count: 1,
        reached: 1,
        texts: [],
        emails: 1,
        balance: 0,
        whatsApp: 0,
        whatsAppCredits: 0,
        reminders: 12,
        missed: 0,
        remindersWhatsApp: 6,
        missedWhatsApp: 0,
      }),
    ).toEqual({
      credits: null,
      either: null,
      waits: null,
      reminders: null,
      tick: null,
      whatsAppReminders: null,
      whatsAppTick: null,
    });
  });

  it('offers the whole list by email with no cost line when nobody is texted', () => {
    const email = offered('makeLiveOfferEmail');

    expect(email).toEqual({
      count: 11,
      reached: 10,
      texts: [],
      emails: 10,
      balance: 250,
      whatsApp: 0,
      whatsAppCredits: 0,
      reminders: 0,
      missed: 0,
      remindersWhatsApp: 0,
      missedWhatsApp: 0,
    });
    expect(costOf(email)).toEqual({
      credits: null,
      either: null,
      waits: null,
      reminders: null,
      tick: null,
      whatsAppReminders: null,
      whatsAppTick: null,
    });
    expect(phaseOf('makeLiveOfferEmail')).toEqual({ at: 'offer', failed: false });
  });

  it('puts the refusal after Send them in the offer’s place, as nobody reachable does', () => {
    expect(offered('makeLiveOfferRefused')).toMatchObject({ count: 11, reached: 0, texts: [] });
    expect(phaseOf('makeLiveOfferRefused')).toEqual(phaseOf('makeLiveOfferNobody'));
  });

  it('offers one guest in the singular, nobody reachable as the refusal, and nothing on a list with nobody Not yet invited', () => {
    const one = offered('makeLiveOfferOne');
    const nobody = offered('makeLiveOfferNobody');

    expect(one).toMatchObject({ count: 1, reached: 1, texts: [] });
    expect(lw.many('offerTitle', 1)).toBe('Send the invitation to 1 guest now?');
    expect(lw.many('sendThem', 1)).toBe('Send it');
    expect(nobody).toMatchObject({ count: 11, reached: 0 });
    expect(lw.many('cannotTitle', 11)).toBe('The invitations cannot be sent yet.');
    expect(lw.many('nobody', 11)).toBe(
      'None of the 11 guests can be reached. Add an email address or a mobile number for them in Guests.',
    );
    expect(offerOf(seeded('makeLiveNoOffer'), 'makeLiveNoOffer')).toBeNull();
  });

  it('opens the alert where each state draws it', () => {
    expect(phaseOf('makeLive')).toEqual(ASK);
    expect(phaseOf('makeLiveHost')).toEqual(ASK);
    expect(phaseOf('makeLiveHostBlank')).toEqual({ ...ASK, blank: true });
    expect(phaseOf('makeLiveNotMade')).toEqual({ ...ASK, failed: true });
    expect(phaseOf('makeLiveCannotSend')).toEqual(ASK);
    expect(phaseOf('makeLiveEndPassed')).toEqual({ at: 'told', why: 'endPassed' });
    expect(phaseOf('makeLiveChanged')).toEqual({ at: 'told', why: 'changed' });
    expect(phaseOf('makeLiveOfferPart')).toEqual({ at: 'offer', failed: false });
    expect(phaseOf('makeLiveOfferNotSent')).toEqual({ at: 'offer', failed: true });
    expect(phaseOf('makeLiveOfferNobody')).toEqual({ at: 'cannot', why: 'nobody' });
    expect(phaseOf('makeLiveOfferForbidden')).toEqual({ at: 'cannot', why: 'forbidden' });
    expect(phaseOf('makeLiveOfferNotAvailable')).toEqual({ at: 'cannot', why: 'notAvailable' });
    expect(phaseOf('makeLiveOfferSent')).toBeNull();
    expect(phaseOf('makeLiveOfferNotYet')).toBeNull();
    expect(phaseOf('madeLive')).toBeNull();
  });
});

describe('Make live sends WhatsApp in place of the text (sc-45251)', () => {
  it('counts texts and WhatsApp messages together at marketing, each at its own country’s rate', () => {
    const offer = offered('makeLiveOfferWhatsApp');

    expect(offer).toMatchObject({ texts: [4], whatsApp: 2, whatsAppCredits: 22 });
    expect(costOf(offer).credits).toBe(
      'Texts and WhatsApp messages use 26 credits. Credits after sending: 224.',
    );
  });

  it('says WhatsApp messages alone when nobody is texted, at utility', () => {
    const offer = offered('makeLiveOfferWhatsAppOnly');

    expect(offer).toMatchObject({ texts: [], whatsApp: 3, whatsAppCredits: 8 });
    expect(costOf(offer).credits).toBe(
      'WhatsApp messages use 8 credits. Credits after sending: 242.',
    );
    expect(phaseOf('makeLiveOfferWhatsAppOnly')).toEqual({ at: 'offer', failed: false });
  });

  it('holds the WhatsApp invitations in sc-3963’s lines when credits are short, email going either way', () => {
    expect(costOf(offered('makeLiveOfferWhatsAppWaits'))).toEqual({
      credits: null,
      either: 'Email goes either way.',
      waits: ['2 WhatsApp messages will wait for credits.', '1 SMS message will wait for credits.'],
      reminders: null,
      tick: tickOf(8),
      whatsAppReminders: null,
      whatsAppTick: {
        label: 'Also send Reminders to answer by WhatsApp',
        cost: 'Up to about 14 credits for WhatsApp reminders.',
        missed: null,
      },
    });
  });
});

describe('The offer says what Reminders to answer will then take (sc-5937)', () => {
  it('counts both reminders before the reply-by for each texted guest, by text at its parts: 2 × (124 + 18 + 4)', () => {
    expect(offered('makeLiveOffer').reminders).toBe(292);
  });

  it('counts the US guest’s texts alone, as guests invited by WhatsApp are reminded by email: 2 × 4', () => {
    expect(offered('makeLiveOfferWhatsApp').reminders).toBe(8);
    expect(offered('makeLiveOfferWhatsAppOnly').reminders).toBe(0);
  });

  it('shows the line with the credit lines only once the reminders’ SMS is on, whether they price the send or say what waits', () => {
    for (const state of [
      'makeLiveOffer',
      'makeLiveOfferWaits',
      'makeLiveOfferPart',
      'makeLiveOfferWhatsApp',
    ] as const) {
      expect(costOf(offered(state), true, true).reminders, state).not.toBeNull();
      expect(costOf(offered(state), true, true).tick, state).toBeNull();
      expect(costOf(offered(state)).reminders, state).toBeNull();
    }
  });

  it('leaves it out with Reminders to answer off, at 0, and when nobody is texted', () => {
    expect(costOf(offered('makeLiveOffer'), false, true).reminders).toBeNull();
    expect(costOf({ ...offered('makeLiveOffer'), reminders: 0 }, true, true).reminders).toBeNull();
    expect(costOf(offered('makeLiveOfferEmail'), true, true).reminders).toBeNull();
    expect(costOf(offered('makeLiveOfferWhatsAppOnly'), true, true).reminders).toBeNull();
  });

  it('says 1 credit in the singular', () => {
    expect(costOf({ ...offered('makeLiveOffer'), reminders: 1 }, true, true).reminders).toBe(
      'Reminders to answer then go out too. Their texts use up to about 1 credit if nobody answers.',
    );
  });
});

describe('The offer’s checkbox for Reminders to answer by SMS (sc-163997)', () => {
  it('shows it unticked in the line’s place while the setting is off, as a draft’s always is', () => {
    for (const state of [
      'makeLiveOffer',
      'makeLiveOfferWaits',
      'makeLiveOfferPart',
      'makeLiveOfferWhatsApp',
    ] as const)
      expect(costOf(offered(state)).tick, state).toEqual(tickOf(offered(state).reminders));
  });

  it('shows none when nobody is invited by SMS, with Reminders to answer off, or at 0', () => {
    expect(costOf(offered('makeLiveOfferEmail')).tick).toBeNull();
    expect(costOf(offered('makeLiveOfferWhatsAppOnly')).tick).toBeNull();
    expect(costOf(offered('makeLiveOffer'), false).tick).toBeNull();
    expect(costOf({ ...offered('makeLiveOffer'), reminders: 0 }).tick).toBeNull();
  });

  it('counts the guests by SMS with no email address who would miss the reminders', () => {
    const offer = offered('makeLiveOfferNoEmail');

    expect(offer.missed).toBe(1);
    expect(costOf(offer).tick?.missed).toBe(
      'Without SMS, 1 guest with no email address will miss these reminders.',
    );
    expect(offered('makeLiveOffer').missed).toBe(0);
  });
});

function tickOf(count: number) {
  return {
    label: 'Also send Reminders to answer by SMS',
    cost: `Up to about ${count} credits if nobody answers.`,
    missed: null,
  };
}

describe('The offer’s own WhatsApp checkbox for Reminders to answer (sc-181859)', () => {
  const waTick = (count: number, missed: string | null = null) => ({
    label: 'Also send Reminders to answer by WhatsApp',
    cost: `Up to about ${count} credits for WhatsApp reminders.`,
    missed,
  });

  it('shows it beside SMS’s with a mixed send, each with its own figure', () => {
    const cost = costOf(offered('makeLiveOfferWhatsApp'));

    expect(cost.tick).toEqual(tickOf(8));
    expect(cost.whatsAppTick).toEqual(waTick(14));
  });

  it('shows it alone when every text goes by WhatsApp', () => {
    const cost = costOf(offered('makeLiveOfferWhatsAppOnly'));

    expect(cost.tick).toBeNull();
    expect(cost.whatsAppTick?.label).toBe('Also send Reminders to answer by WhatsApp');
  });

  it('names the guests by WhatsApp with no email address who would miss the reminders', () => {
    expect(offered('makeLiveOfferWhatsAppNoEmail').missedWhatsApp).toBe(1);
    expect(costOf(offered('makeLiveOfferWhatsAppNoEmail')).whatsAppTick?.missed).toBe(
      'Without WhatsApp, 1 guest with no usable email address will miss these reminders.',
    );
  });

  it('has none with nobody by WhatsApp, with Reminders to answer off, or while the credit lines are not shown', () => {
    expect(costOf(offered('makeLiveOffer')).whatsAppTick).toBeNull();
    expect(costOf(offered('makeLiveOfferWhatsApp'), false).whatsAppTick).toBeNull();
    expect(
      costOf({ ...offered('makeLiveOfferWhatsApp'), texts: [], whatsAppCredits: 0 }).whatsAppTick,
    ).toBeNull();
  });
});
