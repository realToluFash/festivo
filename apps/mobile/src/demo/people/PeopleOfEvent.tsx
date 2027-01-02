import { type Href, router } from 'expo-router';
import { useMemo, useState } from 'react';

import type { Language } from '../addingGuests/addingGuestsWords.ts';
import { EventBehindAt, EventBellAt } from '../events/EventFrame.tsx';
import { shownEvent } from '../events/EventsModel.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { FrameLanguage } from '../events/frameLanguage.ts';
import { EventsShell } from '../events/Route.tsx';
import { wayTo } from '../overviewStages/overviewStagesLinks.ts';
import { hiddenArea } from '../overviewStages/overviewStagesRules.ts';
import { type Seen, openEvent } from '../overviewStages/overviewStagesVisit.ts';
import { useBehind, useLanguageUnder } from '../overviewStages/useBehind.ts';
import { useEventWays, useToGuests } from '../overviewStages/useEventWays.ts';
import { useStageBell } from '../overviewStages/useStageBell.tsx';
import { PeopleSection } from './People.tsx';
import { PeopleInEvent } from './PeopleFrame.tsx';

/** The wedding's People as its Overview opens it: the event as it was left there, on its own day, and its other areas the ones drawn with it. */
export function PeopleOfEvent({ id }: { id: string }) {
  const [seen] = useState(() => openEvent(id));
  const language = useLanguageUnder();

  return (
    <EventsShell>
      <FrameLanguage.Provider value={language}>
        <Within seen={seen} language={language} />
      </FrameLanguage.Provider>
    </EventsShell>
  );
}

function Within({ seen, language }: { seen: Seen; language: Language }) {
  const { told } = seen;
  const [more, setMore] = useState(false);
  const ways = useEventWays(seen, language);
  const behind = useBehind();
  const bell = useStageBell(told.event.id);
  const toGuests = useToGuests(told);
  const now = useMemo(() => new Date(told.now), [told.now]);
  const onArea = (area: AreaKey) => {
    const way = ways[AREA_WORDS[area]];
    if (area === 'people') return;
    if (area === 'guests') toGuests();
    else if (way != null) way();
    else router.push(wayTo(area, told) as Href);
  };

  return (
    <EventBellAt.Provider value={bell}>
      <EventBehindAt.Provider value={behind}>
        <PeopleInEvent.Provider
          value={{
            event: shownEvent(told.event, now),
            now,
            onArea,
            onDates: () => router.push(wayTo('allDates', told) as Href),
            more,
            onMore: setMore,
            without: hiddenArea(told.reader),
          }}
        >
          <PeopleSection params={{}} />
        </PeopleInEvent.Provider>
      </EventBehindAt.Provider>
    </EventBellAt.Provider>
  );
}
