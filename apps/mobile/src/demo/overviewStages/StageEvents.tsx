import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import { withoutRests } from '../addingGuests/addingGuestsKept.ts';
import { EventsList, type ListFeed } from '../events/EventsList.tsx';
import { EventsShell } from '../events/Route.tsx';
import { choiceOf } from '../guestList/guestListRules.ts';
import { rowHref } from './overviewStagesLinks.ts';
import { MANAGER, VIEWER, VIEWER_LOOKING } from './overviewStagesSample.ts';
import {
  keepVisit,
  listGuests,
  listedIn,
  readerOf,
  useVisit,
  visitNow,
  visitOr,
} from './overviewStagesVisit.ts';

function openFrom(id: string, query?: Readonly<Record<string, string>>): void {
  const seen = listedIn(visitNow()).find((one) => one.told.event.id === id);
  if (seen == null) return;
  router.push(rowHref(seen, choiceOf(query?.filter), query?.area === 'guests') as Href);
}

/** Events as the visit has them: the app's own list, fed the staged events at the visit's minute, each opening its Overview as it was left. */
export function StageEventsScreen() {
  useState(() => visitOr('day'));
  const visit = useVisit();
  useFocusEffect(useCallback(() => keepVisit(withoutRests(visitNow())), []));
  const reader = readerOf(visit) ?? MANAGER;
  const feed = useMemo<ListFeed>(() => {
    const listed = listedIn(visit);

    return {
      events: listed.map((one) => one.told.event),
      now: new Date(visit.now ?? 0),
      guests: listGuests(listed),
      reads: !reader.edits,
      creates: reader.creates,
      open: openFrom,
    };
  }, [visit, reader]);
  const list = <EventsList state={null} deleted={null} feed={feed} />;

  return reader === VIEWER ? (
    <EventsShell looking={VIEWER_LOOKING}>{list}</EventsShell>
  ) : (
    <EventsShell>{list}</EventsShell>
  );
}
