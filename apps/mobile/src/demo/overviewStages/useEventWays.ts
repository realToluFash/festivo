import { type Href, router, useNavigation } from 'expo-router';
import { useMemo } from 'react';

import { AREA_WORDS } from '../events/EventsWords.ts';
import { type Route, pagesBack } from './overviewStagesLinks.ts';
import { eventHref } from './overviewStagesRules.ts';
import type { Seen } from './overviewStagesVisit.ts';

/** From an event's list to its other areas that are drawn. Its Overview is gone back to where it is behind the list, so it stands where it was left. */
export function useEventWays({ told, listOnly }: Seen): Readonly<Record<string, () => void>> {
  const navigation = useNavigation<{ getState: () => { routes: Route[] } | undefined }>();
  const { id } = told.event;

  return useMemo<Readonly<Record<string, () => void>>>(
    () =>
      listOnly
        ? {}
        : {
            [AREA_WORDS.overview]: () => {
              const back = pagesBack(navigation.getState()?.routes ?? [], id);
              if (back == null) router.dismissTo(eventHref(id) as Href);
              else router.dismiss(back);
            },
          },
    [navigation, id, listOnly],
  );
}
