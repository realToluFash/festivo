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

/** Who an invitation is for whichever channels it goes by: `people` leaves out those already invited unless it goes to them again. */
export interface Included {
  people: number;
  already: readonly AlreadyInvited[];
  choice: boolean;
}

export type InviteStep =
  /** `limited` once To changed under an open check: no answer in ten seconds then closes it, as a failure does. */
  | { kind: 'checking'; limited?: boolean }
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

  return { people: 0, already: [], choice: false };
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
