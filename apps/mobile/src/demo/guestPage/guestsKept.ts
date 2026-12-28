import type { GuestDetails } from '@soirely/api-client';
import { wallDay } from '@soirely/domain';

import type { Guest } from '../guestList/guestListRules.ts';
import { TOLD, type Told } from '../overviewStages/overviewStagesSample.ts';
import { type Visit, guestsIn, relisted, seatsIn } from '../overviewStages/overviewStagesVisit.ts';
import type { Seat, Stands } from './guestPageRules.ts';
import { SEATS, detailsOf, listedAs } from './guestPageSample.ts';

/** What a guest's page says of them: as it was left, or as the event began. */
export function detailsIn(visit: Visit, id: string, guest: Guest): GuestDetails {
  const left = visit.pages[id]?.[guest.id];
  if (left != null) return left;
  const seen = visit.events[id];

  return detailsOf(guest, seen != null && TOLD[seen.state].guests.invited === 0);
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
  const details = to(detailsIn(visit, id, guest));
  const next = relisted(
    visit,
    id,
    guests.map((one) => (one === guest ? listedAs(one, details) : one)),
  );

  return {
    ...next,
    pages: { ...next.pages, [id]: { ...next.pages[id], [guestId]: details } },
  };
}

/** The boards draw one guest of the long list with a seat; an event's own guests have as many as its Overview says. */
export function seatIn(visit: Visit, id: string, guest: Guest): Seat | null {
  if (visit.events[id]?.listOnly) return SEATS[guest.name] ?? null;
  const seat = seatsIn(visit, id)?.get(guest.id);

  return seat == null ? null : { ...seat, section: null };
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
    ...(unseated == null && !listOnly ? { unplanned: true as const } : {}),
  };
}
