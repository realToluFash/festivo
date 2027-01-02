import {
  invitedGuest,
  invitedPlan,
  type Plan,
  type ReminderAbout,
  remindersCredits,
  type RemindersTick,
  remindersLine,
  remindersTick,
  remindersWhatsAppCredits,
  smsDateOf,
  type WaLang,
  whatsAppCheck,
} from '../messages/AutomaticModel.ts';
import { DRAFT_GUESTS } from '../guests/GuestsSample.ts';
import { CLOCKS, type SampleEvent } from './EventsSample.ts';
import {
  type Credits,
  MAKE_LIVE_EVENT,
  OFFER_MOBILES,
  cannotTextOfferOf,
  countryOf,
  textableIn,
  whatsAppAgreedOf,
  whatsAppCost,
} from './MakeLive.ts';

/** With no reply-by, Reminders to answer has nothing to ask a guest who has not answered, so the engagement's replies close on 18 Dec once it is live, as in the web's demo (#164132). */
export const OFFER_REPLY_BY = '2026-12-18';

const byWhatsAppIn = (state: string | null) => {
  const wa = whatsAppAgreedOf(state);

  return ({ name, phone }: { name: string; phone: string }): boolean =>
    wa != null && wa.agreed.includes(name) && whatsAppCost(phone, wa.category) != null;
};

function offerPlan(state: string | null, event: SampleEvent): Plan {
  const byWhatsApp = byWhatsAppIn(state);
  const cannotText = cannotTextOfferOf(state);
  const mobiles = cannotText == null ? OFFER_MOBILES : textableIn(cannotText);
  const reminded = mobiles.flatMap((one, at) =>
    invitedGuest(
      at,
      one.name,
      countryOf(one.phone) ?? undefined,
      byWhatsApp(one) ? 'whatsApp' : 'sms',
    ),
  );

  return invitedPlan(
    new Date(CLOCKS.reader),
    event.startsAt.slice(0, 10),
    OFFER_REPLY_BY,
    reminded,
  );
}

const offerAbout = (event: SampleEvent): ReminderAbout => ({
  hosts: new Intl.ListFormat('en', { type: 'conjunction', style: 'long' }).format(event.hosts),
  event: event.name,
  date: smsDateOf(new Date(event.startsAt), event.timeZone),
  replyBy: smsDateOf(new Date(`${OFFER_REPLY_BY}T12:00:00Z`)),
});

/** What Reminders to answer's sends still to go would then take for the offer's guests invited by SMS, if nobody answers: one invited by WhatsApp is reminded by email (sc-5937). */
export function offerRemindersOf(state: string | null, event: SampleEvent): number {
  if (event.id !== MAKE_LIVE_EVENT) return 0;

  return remindersCredits(offerPlan(state, event), offerAbout(event));
}

/** The same sends to the offer's guests invited by WhatsApp, one Utility message a guest a day (sc-181859). */
export function offerWhatsAppRemindersOf(state: string | null, event: SampleEvent): number {
  if (event.id !== MAKE_LIVE_EVENT) return 0;

  return remindersWhatsAppCredits(offerPlan(state, event));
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

/** In these states Ryan Cole, or Grace Mensah invited by WhatsApp, has no email address, so the checkbox says who would miss the reminders. */
const NO_EMAIL: Partial<Record<string, readonly string[]>> = {
  makeLiveOfferNoEmail: ['Ryan Cole'],
  makeLiveOfferWhatsAppNoEmail: ['Grace Mensah'],
  makeLiveOfferWhatsAppNoEmailEs: ['Grace Mensah'],
  makeLiveOfferWhatsAppNoEmailFr: ['Grace Mensah'],
  makeLiveOfferWhatsAppNoEmailPt: ['Grace Mensah'],
};

const withoutEmail = (state: string | null) => {
  const noEmail = NO_EMAIL[state ?? ''] ?? [];

  return ({ name, email }: { name: string; email: string | null }): boolean =>
    email == null || noEmail.includes(name);
};

/** The offer's guests invited by SMS with no email address it may use: a guest invited by WhatsApp is never counted (sc-163997). */
export function offerMissedOf(state: string | null, event: SampleEvent): number {
  if (event.id !== MAKE_LIVE_EVENT) return 0;
  const cannotText = cannotTextOfferOf(state);
  if (cannotText != null)
    return textableIn(cannotText).filter((guest) => guest.email == null).length;
  const byWhatsApp = byWhatsAppIn(state);
  const missing = withoutEmail(state);

  return DRAFT_GUESTS.filter(
    (guest) =>
      guest.phone != null &&
      countryOf(guest.phone) != null &&
      !byWhatsApp({ name: guest.name, phone: guest.phone }) &&
      missing(guest),
  ).length;
}

/** The offer's guests invited by WhatsApp with no email address it may use, who would miss the reminders without it (sc-181859). */
export function offerWhatsAppMissedOf(state: string | null, event: SampleEvent): number {
  if (event.id !== MAKE_LIVE_EVENT) return 0;
  const byWhatsApp = byWhatsAppIn(state);
  const missing = withoutEmail(state);

  return DRAFT_GUESTS.filter(
    (guest) =>
      guest.phone != null && byWhatsApp({ name: guest.name, phone: guest.phone }) && missing(guest),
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

/** sc-181859's own checkbox under SMS's, by its own conditions: a draft's WhatsApp setting is always off, so never its line. */
export function offerWhatsAppTick(
  credits: Credits,
  reminders: number,
  missed: number,
  lang?: WaLang,
): RemindersTick | null {
  return creditLinesShow(credits)
    ? whatsAppCheck(reminders, missed, true, false, true, lang).tick
    : null;
}

const OFFER_LANG: Partial<Record<string, WaLang>> = {
  makeLiveOfferWhatsAppNoEmailEs: 'es',
  makeLiveOfferWhatsAppNoEmailFr: 'fr',
  makeLiveOfferWhatsAppNoEmailPt: 'pt',
};

/** The checkbox in es, fr or pt for its fit at phone width (#188642): the rest of the alert stays English. */
export function offerLangOf(state: string | null): WaLang | undefined {
  return state == null ? undefined : OFFER_LANG[state];
}
