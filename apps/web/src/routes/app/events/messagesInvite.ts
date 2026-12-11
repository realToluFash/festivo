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

/** The invitation's email for one guest, read from its plain-text part: the letter's lines up to the three answers, the answers' labels, and the lines after them. */
export function invitationWords(text: string): {
  lines: string[];
  answers: string[];
  after: string[];
  stop: string | null;
} {
  const paragraphs = text.split('\n\n');
  const isAnswer = (one: string) => one.split('\n')[1]?.includes('?answer=') === true;
  const firstAnswer = paragraphs.findIndex(isAnswer);
  const answers = paragraphs.filter(isAnswer).map((one) => one.split('\n')[0] ?? '');
  const lastAnswer = firstAnswer + answers.length;
  const rest = firstAnswer < 0 ? [] : paragraphs.slice(lastAnswer);
  const stop = rest.at(-1)?.split('\n')[0] ?? null;

  return {
    // The event's name and date head the plain-text part; the composer's subject already says them.
    lines: firstAnswer < 0 ? paragraphs.slice(2) : paragraphs.slice(2, firstAnswer),
    answers,
    after: rest.slice(0, -1),
    stop,
  };
}
