import type { Guest } from './guests.ts';
import type { LeftOut } from './guestsRemind.ts';
import { MESSAGES_AT, changed, draftOf, freshId, keepInbox, keptInbox } from './messages.ts';
import { type Pickable, adopt, choseAudience, idOf } from './messagesChoose.ts';

export function pickableOf(guest: Guest): Pickable {
  return {
    id: `list-${guest.id}`,
    name: guest.name,
    email: guest.email,
    mobile: guest.phone != null,
    flag: guest.email == null ? 'noAddress' : null,
  };
}

/** Send reminder opens New message as any message opens (sc-3942): Choose guests holding the chosen, Subject and Message blank, the usual channels; the left-out line rides on the draft. Returns where to go. */
export function openReminder(
  chosen: readonly Guest[],
  others: readonly Guest[] = [],
  left: LeftOut = { replied: 0, notInvited: 0 },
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

  return MESSAGES_AT;
}

const CARRIED = ['assistant', 'locale'] as const;

/** New message opened from Guests keeps the page's `?assistant=` and `?locale=`, so its To row is the one Messages shows (sc-162660) and the reminder footer stays in that language (sc-159620). */
export function carriedTo(at: string, from: URLSearchParams): string {
  const kept = new URLSearchParams();

  for (const key of CARRIED) {
    const value = from.get(key);

    if (value != null) kept.set(key, value);
  }

  const query = kept.toString();

  return query === '' ? at : `${at}?${query}`;
}
