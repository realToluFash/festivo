import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';

import { EventBehindAt } from '../events/EventFrame.tsx';
import { shownEvent } from '../events/EventsModel.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { EventsShell } from '../events/Route.tsx';
import { EVENTS_BEHIND } from '../guestList/GuestListFrame.tsx';
import { wayTo } from '../overviewStages/overviewStagesLinks.ts';
import { openEvent } from '../overviewStages/overviewStagesVisit.ts';
import { useEventWays } from '../overviewStages/useEventWays.ts';
import { PeopleSection } from './People.tsx';
import { PeopleInEvent } from './PeopleFrame.tsx';

/** The wedding's People as its Overview opens it: the event as it was left there, on its own day, and its other areas the ones drawn with it. */
export function PeopleOfEvent({ id }: { id: string }) {
  const [seen] = useState(() => openEvent(id));
  const [more, setMore] = useState(false);
  const { told } = seen;
  const ways = useEventWays(seen);
  const now = useMemo(() => new Date(told.now), [told.now]);
  const onArea = (area: AreaKey) => {
    const way = ways[AREA_WORDS[area]];
    if (area === 'people') return;
    if (area === 'guests') router.dismissTo(wayTo(area, told) as Href);
    else if (way != null) way();
    else router.push(wayTo(area, told) as Href);
  };

  return (
    <EventsShell>
      <EventBehindAt.Provider value={EVENTS_BEHIND}>
        <PeopleInEvent.Provider
          value={{
            event: shownEvent(told.event, now),
            now,
            onArea,
            onDates: () => router.push(wayTo('allDates', told) as Href),
            more,
            onMore: setMore,
            without: told.reader.budget ? undefined : 'budget',
          }}
        >
          <PeopleSection params={{}} />
        </PeopleInEvent.Provider>
      </EventBehindAt.Provider>
    </EventsShell>
  );
}
