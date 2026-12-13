import { hostsLine } from '@soirely/domain';

import {
  type Country,
  type Guest as Reminded,
  WHATSAPP_CREDITS,
  remindersCredits,
  remindersLine,
} from './automaticMessages.ts';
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
  'makeLiveOfferWaits',
  'makeLiveOfferPart',
  'makeLiveOfferWhatsApp',
  'makeLiveOfferWhatsAppOnly',
  'makeLiveOfferSending',
  'makeLiveOfferSent',
  'makeLiveOfferNotYet',
  'makeLiveOfferNotSent',
  'makeLiveOfferStopped',
  'makeLiveOfferNobody',
  'makeLiveOfferRefused',
  'makeLiveOfferForbidden',
  'makeLiveOfferNotAvailable',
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
    case 'makeLiveOfferOne':
    case 'makeLiveOfferWaits':
    case 'makeLiveOfferPart':
    case 'makeLiveOfferWhatsApp':
    case 'makeLiveOfferWhatsAppOnly':
      return { at: 'offer', failed: false };
    case 'makeLiveOfferNotSent':
      return { at: 'offer', failed: true };
    case 'makeLiveOfferStopped':
      return { at: 'offer', failed: false };
    case 'makeLiveOfferSending':
      return { at: 'sending' };
    case 'makeLiveOfferNobody':
    case 'makeLiveOfferRefused':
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
  /** What Reminders to answer's sends still to go would then take for these guests, by the channel the invitation reaches each by, if nobody answers (sc-5937). */
  reminders: number;
}

/** Who has agreed to WhatsApp in the states that send it, and the category Meta approved the template in. */
const WHATSAPP: Partial<Record<MakeLiveState, { category: Category; agreed: readonly string[] }>> =
  {
    makeLiveOfferWhatsApp: { category: 'marketing', agreed: ['tola', 'grace'] },
    makeLiveOfferWhatsAppOnly: { category: 'utility', agreed: ['tola', 'grace', 'ryan'] },
  };

function waitingOn(id: string, state: MakeLiveState | null): Guest[] {
  const waiting = notYetInvited(sampleGuests(id));

  switch (state) {
    case 'makeLiveOfferEmail':
      return waiting.map((one) => ({ ...one, phone: null }));
    case 'makeLiveOfferOne':
      return waiting.filter((one) => one.email != null && one.phone == null).slice(0, 1);
    case 'makeLiveOfferNobody':
    case 'makeLiveOfferRefused':
      return waiting.map((one) => ({ ...one, email: null, phone: null }));
    default:
      return waiting;
  }
}

const BALANCES: Partial<Record<MakeLiveState, number>> = {
  makeLiveOfferWaits: 0,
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
export function offerOf(event: SampleEvent, state: MakeLiveState | null): Offer | null {
  const guests = waitingOn(event.id, state);

  if (guests.length === 0) return null;

  const about = smsAboutOf(event);

  const wa = state == null ? undefined : WHATSAPP[state];
  const byWhatsApp = (one: Guest) =>
    wa != null &&
    one.phone != null &&
    wa.agreed.includes(one.id) &&
    !(wa.category === 'marketing' && one.phone.country === 'US');
  const sentWhatsApp = guests.filter(byWhatsApp);
  const reminded = guests.flatMap((one, at): Reminded[] =>
    one.phone == null || !(one.phone.country in WHATSAPP_CREDITS)
      ? []
      : [
          {
            id: at + 1,
            answer: 'none',
            namesOwed: false,
            mealsOwed: false,
            greeting: greetingOf(oneGuestOf(one)),
            phone: {
              country: one.phone.country as Country,
              by: byWhatsApp(one) ? 'whatsApp' : 'sms',
            },
          },
        ],
  );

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
    reminders: remindersCredits(
      {
        today: CLOCKS.rest.toISOString().slice(0, 10),
        pastTen: CLOCKS.rest.getUTCHours() >= 10,
        eventDay: event.startsAt.slice(0, 10),
        replyBy: replyByIn(event),
        picksClose: null,
        published: true,
        guests: reminded,
      },
      about,
    ),
  };
}

export interface Cost {
  credits: string | null;
  either: string | null;
  waits: string | null;
  /** Under the credit lines, and only with them: never while they load or cannot be worked out. */
  reminders: string | null;
}

/** Messaging B's credits line when the balance covers every text; sc-3963's wait lines in Credits after sending's place when it does not, a text going only when its whole cost is covered. */
export function costOf(offer: Offer, remindersOn = true): Cost {
  const cost = linesOf(offer);
  const shown = cost.credits != null || cost.waits != null;

  return { ...cost, reminders: shown ? remindersLine(offer.reminders, remindersOn) : null };
}

function linesOf(offer: Offer): Omit<Cost, 'reminders'> {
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
      ].join(' '),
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
    waits: mw.many('smsWaits', texts.length - covered.length),
  };
}
