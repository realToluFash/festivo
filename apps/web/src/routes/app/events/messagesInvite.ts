import {
  type AlreadyInvited,
  ApiError,
  type GuestMessageChannel,
  type GuestMessageCheck,
  type NotSentReason,
} from '@soirely/api-client';
import type { InvitationRefusedGuest } from '@soirely/domain';

/** What an invitation is ticked to go by on open: WhatsApp is offered unticked (sc-45251). */
export const INVITE_CHANNELS: readonly GuestMessageChannel[] = ['email', 'sms'];

/** The refusal when no ticked channel reaches anybody the invitation would go to: from the check, or from Send. */
export interface Unreachable {
  count: number;
  guests: InvitationRefusedGuest[];
}

/** Who an invitation is for whichever channels it goes by: `people` leaves out those already invited unless it goes to them again, and is null until a check answers for them. */
export interface Included {
  people: number | null;
  already: readonly AlreadyInvited[];
  choice: boolean;
}

export const UNCOUNTED: Included = { people: null, already: [], choice: false };

export type InviteStep =
  | { kind: 'checking' }
  /** An open check asked again (sc-204340): it says nothing of the channels until it answers. */
  | {
      kind: 'recheck';
      at: 'checking' | 'failed';
      id: number;
      included: Included;
      seeAll: boolean;
    }
  | { kind: 'check'; check: GuestMessageCheck; seeAll: 'already' | 'cant' | null }
  | { kind: 'sending'; check: GuestMessageCheck }
  | {
      kind: 'refused';
      refusal: Unreachable;
      seeAll: boolean;
      included: Included;
      /** Announced where it stands, the focus being on the channel just changed. */
      said: boolean;
    };

export function includedOf(step: InviteStep | null): Included {
  if (step?.kind === 'recheck' || step?.kind === 'refused') return step.included;
  if (step?.kind === 'check' || step?.kind === 'sending')
    return {
      people: step.check.people,
      already: step.check.alreadyInvited ?? [],
      choice: step.check.alreadyInvitedChoice === true,
    };

  return UNCOUNTED;
}

/** SMS's reach line for a refusal, which reaches nobody. */
export function refusedReach({
  count,
  guests,
}: Unreachable): Pick<
  GuestMessageCheck,
  'people' | 'toldByTexts' | 'insteadOfTexts' | 'cantBeTold' | 'cantBeToldByTexts'
> {
  return {
    people: count,
    toldByTexts: 0,
    insteadOfTexts: 0,
    cantBeTold: [],
    cantBeToldByTexts: guests.flatMap(({ guestId, name, reasons }) =>
      reasons.flatMap(({ channel, reason, country }) =>
        channel === 'sms' && reason != null
          ? [{ guestId, name, reason: reason as NotSentReason, country: country ?? null }]
          : [],
      ),
    ),
  };
}

export function unreachableOf(error: unknown): Unreachable | null {
  if (!(error instanceof ApiError) || !error.violated('invitation_unreachable')) return null;

  return { count: error.problem.count ?? 0, guests: error.problem.guests ?? [] };
}

/** How many To reaches by an invitation's check, whose `people` are only those it would go to: guests already invited are left out unless Send again. */
export function audienceCountOf(check: GuestMessageCheck, again: boolean): number {
  const leftOut = check.alreadyInvitedChoice === true && !again;

  return check.people + (leftOut ? (check.alreadyInvited?.length ?? 0) : 0);
}
