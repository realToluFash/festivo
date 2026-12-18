import { ApiError, type GuestMessageCheck, type GuestMessageSent } from '@soirely/api-client';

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
  | { kind: 'nobody'; count: number }
  | { kind: 'none' };

function unreachable(error: unknown): number | null {
  return error instanceof ApiError && error.violated('invitation_unreachable')
    ? (error.problem.count ?? 0)
    : null;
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
    const count = unreachable(error);

    return count == null ? { kind: 'none' } : { kind: 'nobody', count };
  }
}

/** Send them's answer: a 403 means the member's messages.manage went while the offer was open, a 404 that they lost the event (sc-125680); anything that did not reach the server, or a server error, leaves the offer open to try again. */
export type InvitationSend =
  | { kind: 'sent'; id: string }
  | { kind: 'nobody'; count: number }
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
    const count = unreachable(error);

    if (count != null) return { kind: 'nobody', count };
    if (error instanceof ApiError && error.status === 403) return { kind: 'forbidden' };
    if (error instanceof ApiError && error.status === 404) return { kind: 'notAvailable' };

    return { kind: 'failed' };
  }
}
