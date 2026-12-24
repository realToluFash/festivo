import { ApiError, type GuestMessageChannel, type GuestMessageCheck } from '@soirely/api-client';
import type { InvitationRefusedGuest } from '@soirely/domain';

/** What an invitation is ticked to go by on open: WhatsApp is offered unticked (sc-45251). */
export const INVITE_CHANNELS: readonly GuestMessageChannel[] = ['email', 'sms'];

/** The refusal when no ticked channel reaches anybody the invitation would go to: from the check, or from Send. */
export interface Unreachable {
  count: number;
  guests: InvitationRefusedGuest[];
}

export type InviteStep =
  | { kind: 'checking' }
  | { kind: 'check'; check: GuestMessageCheck; seeAll: 'already' | 'cant' | null }
  | { kind: 'sending'; check: GuestMessageCheck }
  | { kind: 'refused'; refusal: Unreachable; seeAll: boolean };

export function unreachableOf(error: unknown): Unreachable | null {
  if (!(error instanceof ApiError) || !error.violated('invitation_unreachable')) return null;

  return { count: error.problem.count ?? 0, guests: error.problem.guests ?? [] };
}

/** How many To reaches by an invitation's check, whose `people` are only those it would go to: guests already invited are left out unless Send again. */
export function audienceCountOf(check: GuestMessageCheck, again: boolean): number {
  const leftOut = check.alreadyInvitedChoice === true && !again;

  return check.people + (leftOut ? (check.alreadyInvited?.length ?? 0) : 0);
}
