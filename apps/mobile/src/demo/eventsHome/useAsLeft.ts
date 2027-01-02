import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';

import { NEW_ID } from '../newEvent/newEventSample.ts';
import { type Told, owedOf } from '../overviewStages/overviewStagesSample.ts';
import {
  type FromList,
  type Seen,
  type Visit,
  joined,
  keepVisit,
  onVisit,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import { type ListEvent, VIOLET, dueOn } from './eventsHomeSample.ts';

/** The list Events opens on, where an event made from a link of its own is still to be found. */
const FIRST = 'upcomingTab';

const madeNow = (): Seen | undefined => visitNow().events[NEW_ID];

/** What the list says of an event, as the event's own pages have it now. */
function bookingOf({ event }: Told, was: Pick<ListEvent, 'venue' | 'city'>) {
  const { id, name, type, hosts, startsAt, endsAt, status, concludedAt, timeZone } = event;
  const venue = event.venue?.name ?? null;

  return {
    ...{ id, name, type, hosts, startsAt, endsAt, status, concludedAt, zone: timeZone, venue },
    city: venue === was.venue ? was.city : null,
  };
}

function peopleOf({ guests: counts }: Told) {
  const { guests, companions } = owedOf(counts);

  return { invited: counts.invited, coming: counts.coming, waiting: guests + companions };
}

function rowOf({ told }: Seen): ListEvent {
  return {
    ...bookingOf(told, { venue: null, city: null }),
    colours: VIOLET,
    people: peopleOf(told),
    arrivals: [],
    due: [],
    run: [],
  };
}

function asLeft(event: ListEvent, seen: Seen | undefined): ListEvent {
  if (seen?.first == null) return event;
  const { told, first } = seen;
  const { replyBy } = told;

  return {
    ...event,
    ...bookingOf(told, event),
    ...(told.guests !== first.guests && { people: peopleOf(told) }),
    ...(replyBy !== first.replyBy && {
      due: [
        ...event.due.filter(({ kind }) => kind !== 'repliesClose'),
        ...(replyBy == null ? [] : [dueOn('repliesClose', replyBy)]),
      ],
    }),
  };
}

export interface AsLeft {
  events: readonly ListEvent[];
  list: FromList;
  /** The events whose own pages have read them since the list last did. */
  read: readonly string[];
}

/** The list's events as their own pages left them, and the one made over the page with them. Another demo's look at an event starts the visit again, so the list's own is put back as the page is. What lands with the list in front, as a Resume pressed before leaving, is shown there too. */
export function useAsLeft(events: readonly ListEvent[], state: string): AsLeft {
  const [list] = useState<FromList>(() => ({ state }));
  const [before] = useState(madeNow);
  const left = useRef<Visit | null>(null);
  const [seen, setSeen] = useState<Visit['events']>({});

  useFocusEffect(
    useCallback(() => {
      const visit = visitNow();
      const was = left.current;
      const made = madeNow();
      const ours = visit.list === list;
      const makes = made !== before || (visit.justMade === true && state === FIRST);
      if (ours || (made != null && makes)) {
        const { justMade: _, ...now } = visit;
        left.current = ours ? visit : { ...(was == null ? now : joined(was, now)), list };
        setSeen(left.current.events);
      }
      if (left.current != null) keepVisit(left.current);

      return onVisit(() => {
        const now = visitNow();
        if (now.list !== list) return;
        left.current = now;
        setSeen(now.events);
      });
    }, [before, list, state]),
  );

  return useMemo(() => {
    const made = seen[NEW_ID];

    return {
      events: [
        ...events.map((event) => asLeft(event, seen[event.id])),
        ...(made == null ? [] : [rowOf(made)]),
      ],
      list,
      read: Object.entries(seen)
        .filter(([, { since, told }]) => since != null && told.offlineAsOf == null)
        .map(([id]) => id),
    };
  }, [events, list, seen]);
}
