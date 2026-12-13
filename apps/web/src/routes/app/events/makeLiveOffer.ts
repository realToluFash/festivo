import type { GuestMessageCheck } from '@soirely/api-client';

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

/** The offer's cost, as Messaging B's check says it: what the texts use and the credits after, or sc-3963's wait lines in Credits after sending's place; nothing when every guest is sent it by email. */
export type OfferCost =
  | { kind: 'none' }
  | { kind: 'covered'; used: number; after: number }
  | { kind: 'waits'; used: number; either: boolean; held: number };

export function offerCostOf(
  check: Pick<GuestMessageCheck, 'credits' | 'textsHeld' | 'toldByEmail'>,
): OfferCost {
  const used = check.credits?.used ?? 0;

  if (check.textsHeld > 0)
    return { kind: 'waits', used, either: check.toldByEmail > 0, held: check.textsHeld };
  if (used === 0 || check.credits == null) return { kind: 'none' };

  return { kind: 'covered', used, after: check.credits.after };
}

/** What Reminders to answer would then take for the guests a send texts, if nobody answers (sc-5937): shown only under the check's own credit lines, and never at 0. */
export function remindersFigure(
  check: Pick<GuestMessageCheck, 'reminders'>,
  creditsShown: boolean,
): number | null {
  const reminders = check.reminders ?? 0;

  return creditsShown && reminders > 0 ? reminders : null;
}
