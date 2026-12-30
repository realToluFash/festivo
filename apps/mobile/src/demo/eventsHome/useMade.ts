import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { NEW_ID } from '../newEvent/newEventSample.ts';
import { type Seen, startVisit, visitNow } from '../overviewStages/overviewStagesVisit.ts';
import { type ListEvent, VIOLET } from './eventsHomeSample.ts';

const madeNow = (): Seen | undefined => visitNow().events[NEW_ID];

/** A new event on the list, as its own pages have it now. */
function rowOf({ told: { event } }: Seen): ListEvent {
  const { timeZone, venue, ...held } = event;

  return {
    ...held,
    zone: timeZone,
    venue: venue?.name ?? null,
    city: null,
    colours: VIOLET,
    people: null,
    arrivals: [],
    due: [],
    run: [],
  };
}

/** The event made over this page, listed once the page is back. A look at another event forgets it, so it is told again to its pages. */
export function useMade(): ListEvent | null {
  const [before] = useState(madeNow);
  const seen = useRef<Seen | null>(null);
  const [row, setRow] = useState<ListEvent | null>(null);

  useFocusEffect(
    useCallback(() => {
      const now = madeNow();
      if (now != null && now !== before) {
        seen.current = now;
        setRow(rowOf(now));
      } else if (now == null && seen.current != null) startVisit(seen.current, []);
    }, [before]),
  );

  return row;
}
