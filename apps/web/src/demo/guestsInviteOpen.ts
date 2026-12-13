import type { Guest } from './guests.ts';
import { pickableOf } from './guestsRemindOpen.ts';
import { oneGuestOf } from './inviteSms.ts';
import { MESSAGES_AT, changed, freshId, inviteDraftOf, keepInbox, keptInbox } from './messages.ts';
import { adopt, choseAudience, idOf } from './messagesChoose.ts';
import { adoptInvitees } from './messagesInvite.ts';

/** sc-166734: the bar's Send invitations opens New message with the invitation, Who gets it on Choose guests holding exactly the chosen; `check` opens it at the invitation's check, as Send would. Returns where to go. */
export function openInvitation(
  chosen: readonly Guest[],
  step: 'write' | 'check' = 'write',
): string {
  adopt(chosen.map(pickableOf));
  adoptInvitees(chosen.map(oneGuestOf));
  const to = choseAudience(chosen.map((guest) => idOf(guest.name)));
  const inbox = keptInbox();
  const draft = inviteDraftOf(to, freshId(inbox));

  keepInbox(changed(inbox, { kind: 'compose', draft: { ...draft, step } }));

  return MESSAGES_AT;
}
