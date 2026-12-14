import { ApiError, type GuestMessageChannel, type GuestMessageCheck } from '@soirely/api-client';

/** What an invitation goes by until sc-45251 words it for WhatsApp. */
export const INVITE_CHANNELS: readonly GuestMessageChannel[] = ['email', 'sms'];

/** The refusal when no ticked channel reaches anybody the invitation would go to: from the check, or from Send. */
export interface Unreachable {
  count: number;
  guests: {
    guestId: string;
    name: string;
    reasons: { channel: string; reason: string | null }[];
  }[];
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
