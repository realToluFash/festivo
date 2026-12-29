import type { Guest } from './guests.ts';

/** sc-166734: the bar's Send invitations holds every selected guest but a walk-in. Companions are never selected, so never here: their invitation is their guest's (sc-3971). */
export function inviteesOf(list: readonly Guest[], selected: ReadonlySet<string>): Guest[] {
  return list.filter((one) => selected.has(one.id) && one.reply !== 'walkIn');
}

export interface BarInvites {
  /** guests.manage and messages.manage on the event. */
  messages: boolean;
  /** The event's phase allows `invite` in /event-states.json: Live and Happening now. */
  invites: boolean;
}

/** sc-166734: the bar shows Send invitations with both permissions, while the event can invite, and once a guest who is not a walk-in is ticked. */
export function barInvites(
  can: BarInvites,
  list: readonly Guest[],
  selected: ReadonlySet<string>,
): boolean {
  return can.messages && can.invites && inviteesOf(list, selected).length > 0;
}
