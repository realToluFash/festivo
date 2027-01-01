import { type Href, router, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useMemo, useRef } from 'react';

import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { messagesWay } from '../writeToGuests/writeForEvent.ts';
import {
  type Route,
  boxBack,
  listHref,
  pagesBack,
  planHref,
  wayTo,
} from './overviewStagesLinks.ts';
import { eventHref } from './overviewStagesRules.ts';
import type { Told } from './overviewStagesSample.ts';
import { type Seen, visitNow } from './overviewStagesVisit.ts';

type Navigation = { getState: () => { routes: Route[] } | undefined };

/** The event's messages. A box of its own already behind this page is gone back to, so that only one is open. */
export function useToMessages(told: Told, language = 'en'): () => void {
  const navigation = useNavigation<Navigation>();

  return useCallback(() => {
    const back = boxBack(navigation.getState()?.routes ?? [], told.event.id);
    if (back == null) router.push(messagesWay(visitNow(), told, language) as Href);
    else router.dismiss(back);
  }, [navigation, told, language]);
}

export function toGuests(told: Told): void {
  router.dismissTo(listHref(told, Date.now()) as Href);
}

/** From one of an event's areas to the others that are drawn. Its Overview is gone back to where it is behind this page, so it stands where it was left. */
export function useEventWays(
  { told, listOnly }: Seen,
  language = 'en',
): Readonly<Record<string, () => void>> {
  const navigation = useNavigation<Navigation>();
  const messages = useToMessages(told, language);

  return useMemo<Readonly<Record<string, () => void>>>(() => {
    const { id } = told.event;
    const plan = planHref(told);
    if (listOnly) return { [AREA_WORDS.messages]: messages };

    return {
      [AREA_WORDS.messages]: messages,
      [AREA_WORDS.overview]: () => {
        const back = pagesBack(navigation.getState()?.routes ?? [], id);
        if (back == null) router.dismissTo(eventHref(id) as Href);
        else router.dismiss(back);
      },
      [AREA_WORDS.people]: () => router.push(wayTo('people', told) as Href),
      ...(plan == null ? {} : { [AREA_WORDS.seating]: () => router.push(plan as Href) }),
    };
  }, [navigation, told, listOnly, messages]);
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
