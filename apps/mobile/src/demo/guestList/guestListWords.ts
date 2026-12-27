import type { Choice, Companion, Counts, Guest, Standing, Totals } from './guestListRules.ts';
import { allergicCompanions, companionName, standingOf } from './guestListRules.ts';

const FIGURES = new Intl.NumberFormat('en');

export function figure(count: number): string {
  return FIGURES.format(count);
}

export const WORDS = {
  title: 'Guests',
  find: 'Find a guest',
  clearSearch: 'Clear search',
  add: 'Add guest',
  clear: 'Clear',
  show: 'Show',
  noMatch: 'No guests match',
  noMatchLine: 'Try a different name, or clear the filters.',
  heldLine: 'Comes only if their host accepts.',
  blocked: 'Guests can’t be invited until this event is live.',
  draftLine: 'Making this event live does not automatically send invitations.',
  makeLive: 'Make live',
  madeLive: '✓ Live',
  checkIn: 'Open check-in',
  tryAgain: 'Try again',
  loading: 'Loading…',
  refreshing: 'Refreshing…',
  loadFailed: 'We could not load the guests.',
  loadFailedLine: 'Check your connection and try again.',
  changedFailed: 'We could not load what changed.',
  emptyTitle: 'Who’s coming?',
  emptyLine: 'Add the people you’d love to see. Nobody is invited until you say so.',
  fromContacts: 'From contacts',
  paste: 'Paste',
  emptyNote: 'Soirely takes only their name, one number and one email.',
  emptyCaption: 'Your list will show replies as they come in.',
  close: 'Close',
  actions: 'Actions',
  needs: 'Needs',
  allergies: 'Allergies',
  companions: 'Companions',
  newMessage: 'New message',
  to: 'To',
  hasntReplied: 'Hasn’t replied',
  messageTitle: 'Title',
  message: 'Message',
} as const;

export const COLUMNS = {
  name: 'Name',
  status: 'Status',
  group: 'Group',
  needs: 'Needs',
  companions: 'Companions',
} as const;

export const STANDING: Record<Standing, string> = {
  coming: 'Coming',
  maybe: 'Not sure yet',
  noReply: 'No reply',
  notComing: 'Not coming',
  notYetInvited: 'Not yet invited',
  held: 'Held',
};

export const CHOICE: Record<Choice, string> = {
  changed: 'Changed since you looked',
  all: 'All',
  invited: 'Invited',
  coming: STANDING.coming,
  maybe: STANDING.maybe,
  noReply: STANDING.noReply,
  notComing: STANDING.notComing,
  notYetInvited: STANDING.notYetInvited,
  held: STANDING.held,
};

export function totalsWords(totals: Totals): string {
  return `${figure(totals.guests)} ${totals.guests === 1 ? 'guest' : 'guests'}, ${figure(totals.people)} ${totals.people === 1 ? 'person' : 'people'}`;
}

/** Null at zero: the figure is left out, not shown as 0. */
export function notYetWords(totals: Totals): string | null {
  return totals.notYetInvited === 0 ? null : `${figure(totals.notYetInvited)} not yet invited`;
}

export function totalsSaid(totals: Totals): string {
  const notYet =
    totals.notYetInvited === 0
      ? ''
      : ` ${figure(totals.notYetInvited)} ${totals.notYetInvited === 1 ? 'guest' : 'guests'} not yet invited.`;

  return `${totalsWords(totals)}.${notYet}`;
}

export function barSaid(counts: Counts): string {
  return `Replies: ${figure(counts.coming)} coming, ${figure(counts.maybe)} not sure yet, ${figure(counts.noReply)} no reply, ${figure(counts.notComing)} not coming, of ${figure(counts.invited)} invited. Opens the filter`;
}

export function pillWords(choice: Choice, counts: Counts): string {
  return `${CHOICE[choice]} · ${figure(counts[choice])}`;
}

export function shownWords(shown: number, guests: number): string {
  return `${figure(shown)} of ${figure(guests)} shown`;
}

export function reminderWords(count: number): string {
  return `Prepare reminder (${figure(count)})`;
}

export function reminderSaid(count: number): string {
  return `Prepare reminder for ${figure(count)} ${count === 1 ? 'guest' : 'guests'}`;
}

/** A companion with two allergies is one companion with an allergy. */
export function foldWords(guest: Guest, readsNeeds: boolean): string {
  const allergic = readsNeeds ? allergicCompanions(guest) : 0;
  const plus = `+${figure(guest.companions.length)}`;
  if (allergic === 0) return plus;

  return `${plus} · ${figure(allergic)} ${allergic === 1 ? 'with an allergy' : 'with allergies'}`;
}

/** The fold's name aloud; whether it is open is its state, said apart. */
export function foldSaid(guest: Guest, readsNeeds: boolean): string {
  const allergic = readsNeeds ? allergicCompanions(guest) : 0;
  const count = guest.companions.length;
  const companions = `${figure(count)} ${count === 1 ? 'companion' : 'companions'}`;
  if (allergic === 0) return companions;

  return `${companions}, ${figure(allergic)} ${allergic === 1 ? 'with an allergy' : 'with allergies'}`;
}

export function guestOf(host: string): string {
  return `Guest of ${host}`;
}

/** A companion found by their own name: their guest's row is not there to say the allergy. */
export function aloneSaid(guest: Guest, companion: Companion, readsNeeds: boolean): string {
  const standing = standingOf(guest, companion);
  const allergies =
    readsNeeds && companion.allergies.length > 0 ? ` ${companion.allergies.join(', ')}.` : '';
  const held = standing === 'held' ? ` ${WORDS.heldLine}` : '';

  return `${companionName(guest, companion)}. ${STANDING[standing]}.${allergies} ${guestOf(guest.name)}.${held} Opens ${guest.name}`;
}

export function offlineWords(asOf: string): string {
  return `Offline · as of ${asOf}`;
}

export function makeLiveTitle(event: string): string {
  return `Make ${event} live?`;
}

export const MAKE_LIVE_LINE =
  'Guests can be invited, and they can see it. It can’t go back to being a draft.';
export const NOT_YET = 'Not yet';
