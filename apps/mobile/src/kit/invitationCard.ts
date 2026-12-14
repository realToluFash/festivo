import type { GuestMessageDetails, GuestMessagePreview } from '@soirely/api-client';
import { invitationWords } from '@soirely/domain';

/** What the card shows: its words while they load, Soirely's email for one guest in their language, or Invitation alone when there is nobody to fill it in for or the words could not be fetched. */
export type InvitationWords =
  | { kind: 'loading' }
  | { kind: 'plain' }
  | { kind: 'filled'; language: string; title: string; lines: string[] };

/** The card's title and lines from one guest's preview: the email's subject, its letter's lines, then its three answers on one line, as the web's card. */
export function invitationCardOf(preview: GuestMessagePreview): InvitationWords {
  const email = preview.notices.find((one) => one.channel === 'email');

  if (email == null) return { kind: 'plain' };

  const { lines, answers } = invitationWords(email.text);

  return {
    kind: 'filled',
    language: preview.guest.language,
    title: email.subject,
    lines: [...lines, answers.join(' · ')].filter((line) => line !== ''),
  };
}

/** What the conversation draws around the card: Make live's line, the hosts' note as their own bubble, and the now Invited line from the first guest it reaches. */
export function invitationAround(
  message: Pick<GuestMessageDetails, 'goes' | 'message' | 'state' | 'reached'>,
): { live: boolean; note: string | null; nowInvited: boolean } {
  const note = message.message.trim();

  return {
    live: message.goes === 'now',
    note: note === '' ? null : message.message,
    nowInvited: message.state !== 'countdown' && message.reached > 0,
  };
}
