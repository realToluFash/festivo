import { type Guest, type OrganisationEvent } from '@soirely/api-client';
import { closedOf, roleHolds, shownReply } from '@soirely/domain';

/** Whose details offer Send reminder (sc-155983): those Hasn't replied matches, to a member with messages.manage, while the event can send. */
export function remindOffered(
  guest: Guest,
  event: Pick<OrganisationEvent, 'permissions' | 'phase' | 'concludedAt' | 'endsAt'>,
  now: Date,
): boolean {
  return (
    roleHolds(event, 'messages.manage') &&
    closedOf(event, now) == null &&
    shownReply(guest) === 'noReply'
  );
}

/** The reminder Messages was opened with: still being written, or the message it was sent or scheduled as. */
export type Reminder = { at: 'draft' } | { at: 'message'; id: string } | null;

/** A new message went or was scheduled: the reminder, while it was the one being written. */
export function reminderWent(was: Reminder, id: string): Reminder {
  return was?.at === 'draft' ? { at: 'message', id } : was;
}

/** Cancel put a message back in the box, over whatever was being written there. */
export function reminderCancelled(was: Reminder, id: string): Reminder {
  if (was?.at === 'message') return was.id === id ? { at: 'draft' } : was;

  return null;
}

/** Whether Back returns to the guest's details: only from the reminder itself, not from another message opened since. */
export function leavesToGuest(
  reminder: Reminder,
  open: { kind: string } | null,
  openId: string | null,
): boolean {
  if (reminder == null || open == null) return false;
  if (reminder.at === 'draft') return open.kind === 'new';

  return open.kind === 'message' && openId === reminder.id;
}

/** The guest a reminder was opened from, whom Guests opens on again until the host closes them or opens another; `since` the bell's look the list was counted from, if any. */
export interface RemindedFrom {
  guestId: string;
  since: string | undefined;
}

export function stillFrom(was: RemindedFrom | null, open: string | null): RemindedFrom | null {
  return was != null && was.guestId === open ? was : null;
}

/** The guest Guests opens on again, unless the bell has since opened it on a different look at who changed. */
export function returnsTo(
  from: RemindedFrom | null,
  since: string | undefined,
): string | undefined {
  if (from == null) return undefined;

  return since != null && since !== from.since ? undefined : from.guestId;
}
