import type { Guest } from './guests.ts';
import type { LeftOut } from './guestsRemind.ts';
import { MESSAGES_AT, changed, draftOf, freshId, keepInbox, keptInbox } from './messages.ts';
import { type Pickable, adopt, choseAudience, idOf } from './messagesChoose.ts';

function pickableOf(guest: Guest): Pickable {
  return {
    id: `list-${guest.id}`,
    name: guest.name,
    email: guest.email,
    mobile: guest.phone != null,
    flag: guest.email == null ? 'noAddress' : null,
  };
}

/** Send reminder opens New message as any message opens (sc-3942): Choose guests holding the chosen, Subject and Message blank, the usual channels; the left-out line rides on the draft. Returns where to go, keeping the page's `?locale=` so the footer stays in that language (sc-159620). */
export function openReminder(
  chosen: readonly Guest[],
  others: readonly Guest[] = [],
  left: LeftOut = { replied: 0, notInvited: 0 },
  locale: string | null = null,
): string {
  adopt([...chosen, ...others].map(pickableOf));
  const to = choseAudience(chosen.map((guest) => idOf(guest.name)));
  const inbox = keptInbox();

  keepInbox(
    changed(inbox, {
      kind: 'compose',
      draft: { ...draftOf(to, 'write', false, freshId(inbox)), leftOut: { ...left, to } },
    }),
  );

  return locale == null
    ? MESSAGES_AT
    : `${MESSAGES_AT}?${new URLSearchParams({ locale }).toString()}`;
}
