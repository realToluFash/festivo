import { type Href, router, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useMemo, useRef } from 'react';

import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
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

/** Opens a page over this one. Back from it, the screen reader is where it left from. */
export function useOpensOver(): (href: string, from: ScreenReaderTarget | null) => void {
  const left = useRef<ScreenReaderTarget | null>(null);

  useFocusEffect(
    useCallback(() => {
      const from = left.current;
      left.current = null;
      if (from == null) return undefined;
      const wait = setTimeout(() => moveScreenReaderFocus(from), SETTLED_MS);

      return () => clearTimeout(wait);
    }, []),
  );

  return useCallback((href, from) => {
    left.current = from;
    router.push(href as Href);
  }, []);
}
