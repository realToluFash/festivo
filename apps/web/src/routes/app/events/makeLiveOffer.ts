import type { GuestMessageCheck } from '@soirely/api-client';
import { creditsUseKey } from '@soirely/domain';

/** Messages opened on one conversation: the Invitation conversation from the toast after Make live's Send them (sc-3971). */
export function messagesOpenOn(eventId: string, messageId: string) {
  return {
    to: `/app/events/${encodeURIComponent(eventId)}/messages`,
    state: { opensMessage: messageId },
  };
}

/** The conversation a way into Messages asked for, if any. */
export function opensMessage(state: unknown): string | null {
  return typeof state === 'object' &&
    state != null &&
    'opensMessage' in state &&
    typeof state.opensMessage === 'string'
    ? state.opensMessage
    : null;
}

/** The offer's cost, as Messaging B's check says it: what the texts and WhatsApp messages use and the credits after, or sc-3963's wait lines in Credits after sending's place; nothing when every guest is sent it by email. */
export type OfferCost =
  | { kind: 'none' }
  | { kind: 'covered'; uses: CreditsUse; used: number; after: number }
  | {
      kind: 'waits';
      uses: CreditsUse;
      used: number;
      either: boolean;
      held: number;
      whatsAppHeld: number;
    };

type CreditsUse = ReturnType<typeof creditsUseKey>;

export function offerCostOf(
  check: Pick<
    GuestMessageCheck,
    'credits' | 'textsHeld' | 'whatsAppHeld' | 'toldByEmail' | 'toldByTexts' | 'toldByWhatsApp'
  >,
): OfferCost {
  const used = check.credits?.used ?? 0;
  const uses = creditsUseKey(check, ['sms', 'whatsapp']);

  if (check.textsHeld + check.whatsAppHeld > 0)
    return {
      kind: 'waits',
      uses,
      used,
      either: check.toldByEmail > 0,
      held: check.textsHeld,
      whatsAppHeld: check.whatsAppHeld,
    };
  if (used === 0 || check.credits == null) return { kind: 'none' };

  return { kind: 'covered', uses, used, after: check.credits.after };
}

/** What Reminders to answer would then take for the guests a send texts, if nobody answers (sc-5937): shown only under the check's own credit lines, and never at 0. */
export function remindersFigure(
  check: Pick<GuestMessageCheck, 'reminders'>,
  creditsShown: boolean,
): number | null {
  const reminders = check.reminders ?? 0;

  return creditsShown && reminders > 0 ? reminders : null;
}

/** Also send Reminders to answer by SMS (sc-163997): with the credit lines, in sc-5937's line's place while Reminders to answer's SMS is off, and never at 0. */
export function remindersTextsOffer(
  check: Pick<GuestMessageCheck, 'remindersTexts'>,
  creditsShown: boolean,
): { credits: number; noEmail: number } | null {
  const offer = check.remindersTexts;

  return creditsShown && offer != null && offer.credits > 0 ? offer : null;
}

/** Also send Reminders to answer by WhatsApp (sc-181859): the checkbox while it is off, or its figure alone once on; with the credit lines, and never at 0. */
export function remindersWhatsAppOffer(
  check: Pick<GuestMessageCheck, 'remindersWhatsApp'>,
  creditsShown: boolean,
): { credits: number; noEmail: number; on: boolean } | null {
  const offer = check.remindersWhatsApp;

  return creditsShown && offer != null && offer.credits > 0 ? offer : null;
}
