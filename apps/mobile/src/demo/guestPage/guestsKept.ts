import type { GuestDetails } from '@soirely/api-client';
import { wallDay } from '@soirely/domain';

import type { Guest } from '../guestList/guestListRules.ts';
import { type Told, VIEWER } from '../overviewStages/overviewStagesSample.ts';
import {
  type Visit,
  firstOf,
  guestsIn,
  kept,
  relisted,
  seatsIn,
} from '../overviewStages/overviewStagesVisit.ts';
import { type Seat, type Stands, relinked, sinceStart } from './guestPageRules.ts';
import type { Found } from './guestPageStates.ts';
import { SEATS, detailsOf, listedAs } from './guestPageSample.ts';

/** What a guest's page says of them: as it was left, or as the event began. */
export function detailsIn(visit: Visit, id: string, guest: Guest): GuestDetails {
  const left = visit.pages[id]?.[guest.id];
  if (left != null) return left;
  const seen = visit.events[id];

  return detailsOf(guest, seen != null && firstOf(seen).guests.invited === 0);
}

/** A change made on a guest's page. The list takes it in the same step, and the event's counts are read off the list. */
export function changedIn(
  visit: Visit,
  id: string,
  guestId: string,
  to: (guest: GuestDetails) => GuestDetails,
): Visit {
  const guests = guestsIn(visit, id);
  const guest = guests?.find((one) => one.id === guestId);
  if (guests == null || guest == null) return visit;
  const before = detailsIn(visit, id, guest);
  const details = to(before);
  const next = relisted(
    visit,
    id,
    guests.map((one) => (one === guest ? listedAs(one, details, before) : one)),
  );

  return {
    ...next,
    pages: { ...next.pages, [id]: { ...next.pages[id], [guestId]: details } },
  };
}

/** An event read again after a guest’s link could not be replaced, with what had happened to either since. */
export function foundIn(visit: Visit, id: string, guestId: string, found: Found): Visit {
  const told = visit.events[id]?.told;
  if (told == null || found === 'sameLink') return visit;

  return found === 'newLink'
    ? changedIn(visit, id, guestId, (guest) => relinked(guest, told.now))
    : kept(visit, id, { told: { ...told, reader: VIEWER }, begunBy: told.reader });
}

/** The boards draw one guest of the long list with a seat; an event's own guests have as many as its Overview says. */
export function seatIn(visit: Visit, id: string, guest: Guest): Seat | null {
  if (visit.events[id]?.listOnly) return SEATS[guest.name] ?? null;

  return seatsIn(visit, id)?.get(guest.id) ?? null;
}

/** What the reader may do to an event's guests, and whether replies are still open. */
export function standsIn(
  { event, now, reader, replyBy, unseated }: Told,
  listOnly = false,
): Stands {
  const today = wallDay(now, event.timeZone);

  return {
    manages: reader.edits,
    messages: reader.messages,
    seats: reader.seating,
    phase: event.status === 'draft' ? 'draft' : 'live',
    replyBy,
    closedOn: replyBy != null && replyBy < today ? replyBy : null,
    ...sinceStart(event, now),
    ...(unseated == null && !listOnly ? { unplanned: true as const } : {}),
  };
}
