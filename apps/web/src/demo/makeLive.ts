import { hostsLine } from '@soirely/domain';

import {
  type RemindersTick,
  invitedGuest,
  invitedPlan,
  remindersCheck,
  remindersCredits,
  remindersWhatsAppCredits,
  whatsAppCheck,
} from './automaticMessages.ts';
import {
  type Closed,
  type Routes,
  ALL_CLOSED,
  TWO_CLOSED,
  routesOfMobiles,
  smsWhyOf,
  smsWhyWords,
} from './cannotText.ts';
import { demoWords } from './demoWords.ts';
import { CLOCKS, type SampleEvent } from './events.ts';
import { DRAFT, type Guest, notYetInvited, replyByOf, sampleGuests } from './guests.ts';
import { LW } from './makeLiveWords.ts';
import { type Category, creditsLine, whatsAppCreditsIn } from './messages.ts';
import { MW } from './messagesWords.ts';
import { type SmsAbout, greetingOf, inviteSmsOf, oneGuestOf, smsDateOf } from './inviteSms.ts';
import { WW } from './messagesWaitsWords.ts';
import { textCredits } from './smsCredits.ts';
import { type MakeLiveState, MAKE_LIVE_EVENTS, MAKE_LIVE_STATES } from './makeLiveStates.ts';

export { LW, MAKE_LIVE_EVENTS, MAKE_LIVE_STATES, type MakeLiveState };

export const lw = demoWords(LW);
const mw = demoWords(MW);

const NAMED: Readonly<Record<string, string>> = {
  'evt-draft-4': 'Bisi Akindele',
  'evt-cena-4': 'Fundación Lucía',
};
const AS_IT_IS: readonly MakeLiveState[] = [
  'makeLiveHost',
  'makeLiveHostBlank',
  'makeLiveEndPassed',
];
const LIVE_BEHIND: readonly MakeLiveState[] = [
  'makeLiveChanged',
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
  'madeLive',
];

export const INVITED_AT = '/demo/events/evt-wed-4/messages?state=invited';

export function isMakeLive(state: string | null): state is MakeLiveState {
  return MAKE_LIVE_STATES.some((one) => one.key === state);
}

/** The event as the state opens it: its host named unless the state asks for one, and Live from the offer on. */
export function seededEvent(event: SampleEvent, state: MakeLiveState): SampleEvent {
  const named = NAMED[event.id];

  return {
    ...event,
    hosts: AS_IT_IS.includes(state) || named == null ? event.hosts : [named],
    status: LIVE_BEHIND.includes(state) ? 'live' : event.status,
  };
}

/** The reader may make the offer: makeLiveCannotSend's member holds events.manage and not messages.manage. */
export function maySend(state: MakeLiveState | null): boolean {
  return state !== 'makeLiveCannotSend';
}

export type Phase =
  | { at: 'ask'; failed: boolean; blank: boolean }
  | { at: 'making' }
  | { at: 'offer'; failed: boolean }
  | { at: 'sending' }
  | { at: 'cannot'; why: 'nobody' | 'forbidden' | 'notAvailable' }
  | { at: 'told'; why: 'endPassed' | 'changed' };

export const ASK = { at: 'ask', failed: false, blank: false } as const satisfies Phase;

export function phaseOf(state: MakeLiveState | null): Phase | null {
  switch (state) {
    case 'makeLive':
    case 'makeLiveHost':
    case 'makeLiveCannotSend':
    case 'makeLiveNoOffer':
      return ASK;
    case 'makeLiveHostBlank':
      return { ...ASK, blank: true };
    case 'makeLiveNotMade':
      return { ...ASK, failed: true };
    case 'makeLiveMaking':
      return { at: 'making' };
    case 'makeLiveOffer':
    case 'makeLiveOfferEmail':
    case 'makeLiveOfferNoEmail':
    case 'makeLiveOfferOne':
    case 'makeLiveOfferWaits':
    case 'makeLiveOfferPart':
    case 'makeLiveOfferWhatsApp':
    case 'makeLiveOfferWhatsAppOnly':
    case 'makeLiveOfferWhatsAppNoEmail':
    case 'makeLiveOfferWhatsAppWaits':
    case 'makeLiveCannotText':
    case 'makeLiveCannotTextOne':
    case 'makeLiveCannotTextCloses':
      return { at: 'offer', failed: false };
    case 'makeLiveOfferNotSent':
      return { at: 'offer', failed: true };
    case 'makeLiveOfferStopped':
      return { at: 'offer', failed: false };
    case 'makeLiveOfferSending':
      return { at: 'sending' };
    case 'makeLiveOfferNobody':
    case 'makeLiveOfferRefused':
    case 'makeLiveCannotTextNobody':
    case 'makeLiveCannotTextMixed':
      return { at: 'cannot', why: 'nobody' };
    case 'makeLiveOfferForbidden':
      return { at: 'cannot', why: 'forbidden' };
    case 'makeLiveOfferNotAvailable':
      return { at: 'cannot', why: 'notAvailable' };
    case 'makeLiveEndPassed':
      return { at: 'told', why: 'endPassed' };
    case 'makeLiveChanged':
      return { at: 'told', why: 'changed' };
    default:
      return null;
  }
}

/** Host 1 as typed: a line break typed or pasted becomes a space; null when nothing is left. */
export function hostTyped(typed: string): string | null {
  const host = typed.replaceAll(/[\r\n]+/gu, ' ').trim();

  return host === '' ? null : host;
}

export interface Offer {
  /** Every guest Not yet invited, reachable or not; never a companion. */
  count: number;
  /** The guests a channel reaches: the toast's count. */
  reached: number;
  /** What each text costs: its parts × the credits a part for its number's country, in the list's order. */
  texts: readonly number[];
  emails: number;
  balance: number;
  /** WhatsApp invitations in place of texts (sc-45251), and their credits at each guest's own country's rate. */
  whatsApp: number;
  whatsAppCredits: number;
  /** What Reminders to answer's sends still to go would then take for these guests invited by SMS, if nobody answers: one invited by WhatsApp is reminded by email (sc-5937). */
  reminders: number;
  /** Of those, the guests with no email address, who get no reminder without SMS (sc-163997). */
  missed: number;
  /** sc-181859's own figure and missed count, for the guests this send reaches by WhatsApp. */
  remindersWhatsApp: number;
  missedWhatsApp: number;
  /** Who a text reaches and who it can't, while a guest's country is closed (sc-201616). */
  routes?: Routes;
}

/** Who has agreed to WhatsApp in the states that send it, and the category Meta approved the template in. */
const WHATSAPP: Partial<Record<MakeLiveState, { category: Category; agreed: readonly string[] }>> =
  {
    makeLiveOfferWhatsApp: { category: 'marketing', agreed: ['tola', 'grace'] },
    makeLiveOfferWhatsAppOnly: { category: 'utility', agreed: ['tola', 'grace', 'ryan'] },
    makeLiveOfferWhatsAppNoEmail: { category: 'utility', agreed: ['tola', 'grace', 'ryan'] },
    makeLiveOfferWhatsAppWaits: { category: 'marketing', agreed: ['tola', 'grace'] },
  };

const CLOSED_IN: Partial<Record<MakeLiveState, Closed>> = {
  makeLiveCannotText: TWO_CLOSED,
  makeLiveCannotTextOne: TWO_CLOSED,
  makeLiveCannotTextNobody: ALL_CLOSED,
  makeLiveCannotTextMixed: ALL_CLOSED,
  makeLiveCannotTextCloses: TWO_CLOSED,
};

function abroad(waiting: readonly Guest[], ids: readonly string[], email = true): Guest[] {
  return ids.flatMap((id) =>
    waiting.filter((one) => one.id === id).map((one) => (email ? one : { ...one, email: null })),
  );
}

function waitingOn(id: string, state: MakeLiveState | null): Guest[] {
  const waiting = notYetInvited(sampleGuests(id));

  switch (state) {
    case 'makeLiveOfferEmail':
      return waiting.map((one) => ({ ...one, phone: null }));
    case 'makeLiveOfferNoEmail':
    case 'makeLiveOfferWhatsAppNoEmail':
      return waiting.map((one) => (one.id === 'ryan' ? { ...one, email: null } : one));
    case 'makeLiveOfferOne':
      return waiting.filter((one) => one.email != null && one.phone == null).slice(0, 1);
    case 'makeLiveOfferNobody':
    case 'makeLiveOfferRefused':
      return waiting.map((one) => ({ ...one, email: null, phone: null }));
    case 'makeLiveCannotText':
      return abroad(waiting, ['ryan', 'tola', 'grace']);
    case 'makeLiveCannotTextOne':
      return abroad(waiting, ['tola']);
    case 'makeLiveCannotTextNobody':
    case 'makeLiveCannotTextCloses':
      return abroad(waiting, ['ryan', 'tola', 'grace'], false);
    case 'makeLiveCannotTextMixed':
      return [
        ...abroad(waiting, ['tomas-os'], false).map((one) => ({
          ...one,
          id: 'joaquin',
          name: 'Joaquín Ruiz',
        })),
        ...abroad(waiting, ['ryan', 'tola'], false),
      ];
    default:
      return waiting;
  }
}

const BALANCES: Partial<Record<MakeLiveState, number>> = {
  makeLiveOfferWaits: 0,
  makeLiveOfferWhatsAppWaits: 0,
  makeLiveOfferPart: 100,
};
const BALANCE = 250;

/** The engagement's replies close on 18 Dec once it is live: with no reply-by, Reminders to answer has nothing to ask a guest who has not answered, and the offer would have no reminders line to show (sc-5937). */
const OFFER_REPLY_BY: Readonly<Record<string, string>> = { [DRAFT]: '2026-12-18' };

function replyByIn(event: SampleEvent): string | null {
  return replyByOf(event.id) ?? OFFER_REPLY_BY[event.id] ?? null;
}

/** The event as its invitation's text names it: the day in the event's own zone, and the reply-by, both without a weekday. */
export function smsAboutOf(event: SampleEvent): SmsAbout {
  const replyBy = replyByIn(event);

  return {
    hosts: hostsLine(event.hosts, 'en-US'),
    event: event.name,
    date: smsDateOf(new Date(event.startsAt), event.timeZone),
    replyBy: replyBy == null ? null : smsDateOf(new Date(`${replyBy}T12:00:00Z`)),
  };
}

/** What the offer counts on the event's list as the state seeds it; null when nobody is Not yet invited, so no offer is made. */
export function offerOf(
  event: SampleEvent,
  state: MakeLiveState | null,
  closed: Closed | undefined = state == null ? undefined : CLOSED_IN[state],
): Offer | null {
  const listed = waitingOn(event.id, state);
  const routes = closed == null ? null : routesIn(listed, closed);
  const guests =
    closed == null
      ? listed
      : listed.map((one) =>
          smsWhyOf(numberOf(one), closed) == null ? one : { ...one, phone: null },
        );

  if (guests.length === 0) return null;

  const about = smsAboutOf(event);

  const wa = state == null ? undefined : WHATSAPP[state];
  const byWhatsApp = (one: Guest) =>
    wa != null &&
    one.phone != null &&
    wa.agreed.includes(one.id) &&
    !(wa.category === 'marketing' && one.phone.country === 'US');
  const sentWhatsApp = guests.filter(byWhatsApp);
  const remindedOf = (one: Guest, at: number) =>
    invitedGuest(
      at,
      greetingOf(oneGuestOf(one)),
      one.phone?.country,
      byWhatsApp(one) ? 'whatsApp' : 'sms',
    );
  const reminded = guests.flatMap(remindedOf);
  const missed = guests.filter(
    (one, at) => one.email == null && !byWhatsApp(one) && remindedOf(one, at).length > 0,
  ).length;
  const missedWhatsApp = guests.filter(
    (one, at) => one.email == null && byWhatsApp(one) && remindedOf(one, at).length > 0,
  ).length;
  const plan = invitedPlan(CLOCKS.rest, event.startsAt.slice(0, 10), replyByIn(event), reminded);

  return {
    count: guests.length,
    reached: guests.filter((one) => one.email != null || one.phone != null).length,
    texts: guests.flatMap((one) =>
      one.phone == null || byWhatsApp(one)
        ? []
        : [
            textCredits({
              parts: inviteSmsOf(oneGuestOf(one), about).parts,
              country: one.phone.country,
            }),
          ],
    ),
    emails: guests.filter((one) => one.email != null).length,
    balance: (state == null ? undefined : BALANCES[state]) ?? BALANCE,
    whatsApp: sentWhatsApp.length,
    whatsAppCredits:
      wa == null
        ? 0
        : sentWhatsApp.reduce(
            (sum, one) => sum + whatsAppCreditsIn(one.phone?.country ?? '', wa.category),
            0,
          ),
    reminders: remindersCredits(plan, about),
    missed,
    remindersWhatsApp: remindersWhatsAppCredits(plan),
    missedWhatsApp,
    ...(routes == null ? {} : { routes }),
  };
}

/** What Send them answers with when the last country closes while the offer is open; null when nothing closes. */
export function closedOfferOf(event: SampleEvent, state: MakeLiveState | null): Offer | null {
  return state === 'makeLiveCannotTextCloses' ? offerOf(event, state, ALL_CLOSED) : null;
}

const numberOf = (one: Guest) => ({ mobile: one.phone != null, country: one.phone?.country });

function routesIn(guests: readonly Guest[], closed: Closed): Routes {
  const routes = routesOfMobiles(
    guests.map((one) => ({ ...numberOf(one), name: one.name })),
    closed,
  );
  const nobody = guests.every(
    (one) => one.email == null && smsWhyOf(numberOf(one), closed) != null,
  );

  if (routes.line == null || !nobody || routes.onlyEmailHelps) return routes;

  return {
    ...routes,
    line: {
      ...routes.line,
      names: guests.map((one) => ({
        name: one.name,
        why: [MW.noEmail, smsWhyWords(numberOf(one), closed) ?? ''],
      })),
    },
  };
}

export interface Cost {
  credits: string | null;
  either: string | null;
  waits: readonly string[] | null;
  /** Under the credit lines, and only with them: never while they load or cannot be worked out. sc-5937's line while the reminders' SMS is on, sc-163997's checkbox while it is off. */
  reminders: string | null;
  tick: RemindersTick | null;
  /** sc-181859's, by their own conditions beside SMS's. */
  whatsAppReminders: string | null;
  whatsAppTick: RemindersTick | null;
}

/** Messaging B's credits line when the balance covers every text; sc-3963's wait lines in Credits after sending's place when it does not, a text going only when its whole cost is covered. */
export function costOf(
  offer: Offer,
  remindersOn = true,
  smsOn = false,
  whatsAppOn = false,
  manage = true,
): Cost {
  const cost = linesOf(offer);
  const shown = cost.credits != null || cost.waits != null;
  const check = remindersCheck(offer.reminders, offer.missed, remindersOn, smsOn);
  const wa = whatsAppCheck(
    offer.remindersWhatsApp,
    offer.missedWhatsApp,
    remindersOn,
    whatsAppOn,
    manage,
  );

  return {
    ...cost,
    reminders: shown ? check.line : null,
    tick: shown ? check.tick : null,
    whatsAppReminders: shown ? wa.line : null,
    whatsAppTick: shown ? wa.tick : null,
  };
}

function linesOf(
  offer: Offer,
): Omit<Cost, 'reminders' | 'tick' | 'whatsAppReminders' | 'whatsAppTick'> {
  const { texts, balance, whatsAppCredits } = offer;
  const textCost = texts.reduce((sum, credits) => sum + credits, 0);
  const needs = textCost + whatsAppCredits;

  if (needs === 0) return { credits: null, either: null, waits: null };
  if (balance >= needs)
    return {
      credits: creditsLine(textCost, whatsAppCredits, balance),
      either: null,
      waits: null,
    };
  if (whatsAppCredits > 0)
    return {
      credits: null,
      either: offer.emails > 0 ? WW.eitherWay : null,
      waits: [
        mw.many('whatsAppWaits', offer.whatsApp),
        ...(texts.length > 0 ? [mw.many('smsWaits', texts.length)] : []),
      ],
    };

  let left = balance;
  const covered = texts.filter((credits) => {
    if (credits > left) return false;
    left -= credits;
    return true;
  });
  const spent = covered.reduce((sum, credits) => sum + credits, 0);

  return {
    credits: spent > 0 ? mw.many('textsUse', spent) : null,
    either: offer.emails > 0 ? WW.eitherWay : null,
    waits: [mw.many('smsWaits', texts.length - covered.length)],
  };
}
