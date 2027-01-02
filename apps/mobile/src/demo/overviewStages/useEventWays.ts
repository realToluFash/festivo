import { type Href, router, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useMemo, useRef } from 'react';

import { SETTLED_MS } from '../../components/Screen.tsx';
import {
  type ScreenReaderTarget,
  moveScreenReaderFocus,
} from '../../components/screenReaderFocus.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import { AREA_WORDS } from '../events/EventsWords.ts';
import { withOutside } from '../fromOutside.ts';
import type { Choice } from '../guestList/guestListRules.ts';
import { messagesWay } from '../writeToGuests/writeForEvent.ts';
import {
  type Route,
  areaBack,
  areaHref,
  boxBack,
  guestsHref,
  isOver,
  listHref,
  moveTo,
  pagesBack,
  planHref,
  wayTo,
} from './overviewStagesLinks.ts';
import { eventHref } from './overviewStagesRules.ts';
import type { Told } from './overviewStagesSample.ts';
import { type Seen, visitNow } from './overviewStagesVisit.ts';

export type Navigation = { getState: () => { routes: Route[] } | undefined };

const pagesOpen = (navigation: Navigation) => withOutside(navigation.getState()?.routes ?? []);

function move({ by, href }: ReturnType<typeof moveTo>): void {
  router[by](href as Href);
}

/** The event's messages. A box of its own already behind this page is gone back to, so that only one is open. */
export function useToMessages(told: Told, language = 'en'): () => void {
  const navigation = useNavigation<Navigation>();

  return useCallback(() => {
    const { id } = told.event;
    const routes = pagesOpen(navigation);
    const way = messagesWay(visitNow(), told, language);
    const back =
      boxBack(routes, id) ??
      (way === areaHref(id, 'messages', language) ? areaBack(routes, id, 'messages') : null);
    if (back == null) router.push(way as Href);
    else router.dismiss(back);
  }, [navigation, told, language]);
}

/** The event's list, on a filter where one is named. */
export function useToGuests(told: Told): (filter?: Choice) => void {
  const navigation = useNavigation<Navigation>();

  return useCallback(
    (filter) => {
      const asked = Date.now();
      const href =
        filter == null || isOver(told)
          ? listHref(told, asked)
          : `${guestsHref(told.event.id, filter)}&n=${asked}`;
      const name = isOver(told) ? 'event-area' : 'guest-list';
      move(moveTo(pagesOpen(navigation), name, href));
    },
    [navigation, told],
  );
}

const IN_FRAME = ['menu', 'seating', 'schedule', 'staff', 'budget', 'reports'] as const;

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
    const toArea = (area: AreaKey) => () => {
      const back = areaBack(pagesOpen(navigation), id, area);
      if (back == null) router.push(areaHref(id, area, language) as Href);
      else router.dismiss(back);
    };

    return {
      ...Object.fromEntries(IN_FRAME.map((area) => [AREA_WORDS[area], toArea(area)])),
      [AREA_WORDS.messages]: messages,
      [AREA_WORDS.overview]: () => {
        const routes = pagesOpen(navigation);
        const back = pagesBack(routes, id);
        if (back == null) move(moveTo(routes, 'overview-stages', eventHref(id)));
        else router.dismiss(back);
      },
      [AREA_WORDS.people]: () => router.push(wayTo('people', told) as Href),
      ...(plan == null ? {} : { [AREA_WORDS.seating]: () => router.push(plan as Href) }),
    };
  }, [navigation, told, listOnly, messages, language]);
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
