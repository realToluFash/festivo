import {
  ApiError,
  type GuestMessageCheck,
  type GuestMessageSent,
  type Problem,
} from '@soirely/api-client';
import { type Translate } from './eventWords.ts';
import { untoldLines } from './guestMessages.ts';

export interface InvitationOfferCalls {
  invitationOfferCheck(eventId: string): Promise<GuestMessageCheck>;
  sendInvitationOffer(
    eventId: string,
    key: string,
    rates?: string | null,
    remindersBySms?: boolean,
    remindersByWhatsApp?: boolean,
  ): Promise<GuestMessageSent>;
}

/** What Make live asks once the event is live (sc-3971): `count` is every guest Not yet invited, reachable or not, companions out; `reached` those a channel reaches, the toast's count. */
export type InvitationOffer =
  | { kind: 'offer'; check: GuestMessageCheck; count: number; reached: number }
  | ({ kind: 'nobody' } & InvitationRefusal)
  | { kind: 'none' };

export type InvitationRefusedGuest = NonNullable<Problem['guests']>[number];

interface InvitationRefusal {
  count: number;
  guests?: InvitationRefusedGuest[];
}

function closedDestination(guest: InvitationRefusedGuest) {
  return guest.reasons.some((why) => why.reason === 'sms_destination_unavailable');
}

export function onlyEmailHelps(guests: readonly InvitationRefusedGuest[]): boolean {
  return guests.length > 0 && guests.every(closedDestination);
}

export function invitationRefusalNames(
  guests: readonly InvitationRefusedGuest[],
  t: Translate,
  locale: string,
) {
  if (!guests.some(closedDestination)) return [];
  const emailOnly = onlyEmailHelps(guests);

  return guests.slice(0, 2).map((guest) => {
    const reasons = emailOnly
      ? guest.reasons.filter((why) => why.reason === 'sms_destination_unavailable')
      : guest.reasons;
    const lines = untoldLines({ reasons, smsOff: false }, locale);

    return [
      guest.name,
      ...lines.map((line) =>
        line.country == null
          ? t(`eventMessages.${line.key}`)
          : t(`eventMessages.${line.key}`, { country: line.country }),
      ),
    ].join(' · ');
  });
}

function unreachable(error: unknown): InvitationRefusal | null {
  if (!(error instanceof ApiError) || !error.violated('invitation_unreachable')) return null;
  const { count = 0, guests } = error.problem;

  return { count, ...(guests != null && guests.some(closedDestination) ? { guests } : {}) };
}

/** No offer when nobody is Not yet invited, or when the figures cannot be read: the event is Live and the guests can be sent their invitations from Guests. */
export async function invitationOfferOf(
  calls: InvitationOfferCalls,
  eventId: string,
): Promise<InvitationOffer> {
  try {
    const check = await calls.invitationOfferCheck(eventId);

    if (!(check.people > 0)) return { kind: 'none' };

    return {
      kind: 'offer',
      check,
      count: check.people,
      reached: check.people - check.cantBeTold.length,
    };
  } catch (error) {
    const refusal = unreachable(error);

    return refusal == null ? { kind: 'none' } : { kind: 'nobody', ...refusal };
  }
}

/** Send them's answer: a 403 means the member's messages.manage went while the offer was open, a 404 that they lost the event (sc-125680); anything that did not reach the server, or a server error, leaves the offer open to try again. */
export type InvitationSend =
  | { kind: 'sent'; id: string }
  | ({ kind: 'nobody' } & InvitationRefusal)
  | { kind: 'forbidden' }
  | { kind: 'notAvailable' }
  | { kind: 'failed' };

export async function sendInvitationOffer(
  calls: InvitationOfferCalls,
  eventId: string,
  key: string,
  rates: string | null = null,
  remindersBySms = false,
  remindersByWhatsApp = false,
): Promise<InvitationSend> {
  try {
    const sent = await calls.sendInvitationOffer(
      eventId,
      key,
      rates,
      remindersBySms,
      remindersByWhatsApp,
    );

    return { kind: 'sent', id: sent.id };
  } catch (error) {
    const refusal = unreachable(error);

    if (refusal != null) return { kind: 'nobody', ...refusal };
    if (error instanceof ApiError && error.status === 403) return { kind: 'forbidden' };
    if (error instanceof ApiError && error.status === 404) return { kind: 'notAvailable' };

    return { kind: 'failed' };
  }
}
