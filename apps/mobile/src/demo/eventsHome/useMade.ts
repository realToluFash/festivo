import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { NEW_ID } from '../newEvent/newEventSample.ts';
import { owedOf } from '../overviewStages/overviewStagesSample.ts';
import {
  type Seen,
  type Visit,
  keepVisit,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import { type ListEvent, VIOLET } from './eventsHomeSample.ts';

const madeNow = (): Seen | undefined => visitNow().events[NEW_ID];

/** A new event on the list, as its own pages have it now. */
function rowOf({ told: { event, guests: counts } }: Seen): ListEvent {
  const { timeZone, venue, ...held } = event;
  const { guests, companions } = owedOf(counts);

  return {
    ...held,
    zone: timeZone,
    venue: venue?.name ?? null,
    city: null,
    colours: VIOLET,
    people: { invited: counts.invited, coming: counts.coming, waiting: guests + companions },
    arrivals: [],
    due: [],
    run: [],
  };
}

/** The event made over this page, listed once the page is back. A look at another event starts the visit again, so the visit it was left in is put back, its guests and all. */
export function useMade(): ListEvent | null {
  const [before] = useState(madeNow);
  const left = useRef<Visit | null>(null);
  const [row, setRow] = useState<ListEvent | null>(null);

  useFocusEffect(
    useCallback(() => {
      const now = madeNow();
      if (now != null && now !== before) {
        left.current = visitNow();
        setRow(rowOf(now));
      } else if (now == null && left.current != null) keepVisit(left.current);
    }, [before]),
  );

  return row;
}
