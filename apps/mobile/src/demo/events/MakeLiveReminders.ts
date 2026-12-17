import {
  invitedGuest,
  invitedPlan,
  remindersCredits,
  type RemindersTick,
  remindersLine,
  remindersTick,
  smsDateOf,
} from '../messages/AutomaticModel.ts';
import { DRAFT_GUESTS } from '../guests/GuestsSample.ts';
import { CLOCKS, type SampleEvent } from './EventsSample.ts';
import {
  type Credits,
  MAKE_LIVE_EVENT,
  OFFER_MOBILES,
  countryOf,
  whatsAppAgreedOf,
  whatsAppCost,
} from './MakeLive.ts';

/** With no reply-by, Reminders to answer has nothing to ask a guest who has not answered, so the engagement's replies close on 18 Dec once it is live, as in the web's demo (#164132). */
export const OFFER_REPLY_BY = '2026-12-18';

/** What Reminders to answer's sends still to go would then take for the offer's guests invited by SMS, if nobody answers: one invited by WhatsApp is reminded by email (sc-5937). */
export function offerRemindersOf(state: string | null, event: SampleEvent): number {
  if (event.id !== MAKE_LIVE_EVENT) return 0;
  const wa = whatsAppAgreedOf(state);
  const reminded = OFFER_MOBILES.flatMap(({ name, phone }, at) => {
    const byWhatsApp =
      wa != null && wa.agreed.includes(name) && whatsAppCost(phone, wa.category) != null;

    return invitedGuest(at, name, countryOf(phone) ?? undefined, byWhatsApp ? 'whatsApp' : 'sms');
  });
  const about = {
    hosts: new Intl.ListFormat('en', { type: 'conjunction', style: 'long' }).format(event.hosts),
    event: event.name,
    date: smsDateOf(new Date(event.startsAt), event.timeZone),
    replyBy: smsDateOf(new Date(`${OFFER_REPLY_BY}T12:00:00Z`)),
  };

  return remindersCredits(
    invitedPlan(new Date(CLOCKS.reader), event.startsAt.slice(0, 10), OFFER_REPLY_BY, reminded),
    about,
  );
}

const creditLinesShow = (credits: Credits): boolean =>
  credits.line != null || credits.waiting + (credits.whatsAppWaiting ?? 0) > 0;

/** Under the credit lines, and only with them: never while they load or cannot be worked out. Only while Reminders to answer's SMS setting is on (sc-163997). */
export function offerRemindersLine(
  credits: Credits,
  reminders: number,
  on = true,
  sms = true,
): string | null {
  return creditLinesShow(credits) ? remindersLine(reminders, on, sms) : null;
}

/** In this state Ryan Cole has no email address, so the checkbox says who would miss the reminders. */
const NO_EMAIL: Partial<Record<string, readonly string[]>> = {
  makeLiveOfferNoEmail: ['Ryan Cole'],
};

/** The offer's guests invited by SMS with no email address it may use: a guest invited by WhatsApp is never counted (sc-163997). */
export function offerMissedOf(state: string | null, event: SampleEvent): number {
  if (event.id !== MAKE_LIVE_EVENT) return 0;
  const wa = whatsAppAgreedOf(state);
  const noEmail = NO_EMAIL[state ?? ''] ?? [];

  return DRAFT_GUESTS.filter(
    ({ name, phone, email }) =>
      phone != null &&
      countryOf(phone) != null &&
      !(wa != null && wa.agreed.includes(name) && whatsAppCost(phone, wa.category) != null) &&
      (email == null || noEmail.includes(name)),
  ).length;
}

/** sc-163997's checkbox in the line's place: a draft's setting is always off, as the API refuses changing it before the event is live. */
export function offerRemindersTick(
  credits: Credits,
  reminders: number,
  missed: number,
): RemindersTick | null {
  return creditLinesShow(credits) ? remindersTick(reminders, missed, true, false) : null;
}
