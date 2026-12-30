import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';

import { SETTLED_MS } from '../../components/intoView.ts';
import { moveKeysBack, moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import type { Tell } from '../../components/TodayParts.tsx';
import { eventHref } from '../events/EventsModel.ts';
import { withFrom } from '../events/opener.ts';
import type { Need } from './todayHomeRules.ts';
import type { HomeEvent } from './todayHomeSample.ts';

type Placed = (node: ViewInstance | null) => void;

/** What the sidebar holds, which the page's scroll does not move. */
export const BESIDE = 'side.';

/** Where everything pressed on Today leads. `from` is what was pressed, which has the focus again on the way back. */
export interface Opens {
  from: (key: string) => Placed;
  nodes: ReadonlyMap<string, ViewInstance>;
  event: (event: HomeEvent, from: string) => void;
  need: (need: Need) => void;
  run: (event: HomeEvent, from: string) => void;
  events: () => void;
  calendar: () => void;
  create: () => void;
}

export function useHomePlaces(phone: boolean, tell: Tell): Opens {
  const [nodes] = useState(() => new Map<string, ViewInstance>());
  const places = useRef(new Map<string, Placed>());
  const left = useRef<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      const key = left.current;
      left.current = null;
      if (key == null) return undefined;
      const wait = setTimeout(
        () => (phone ? moveScreenReaderFocus : moveKeysBack)(nodes.get(key) ?? null),
        SETTLED_MS,
      );

      return () => clearTimeout(wait);
    }, [phone, nodes]),
  );

  return useMemo(() => {
    const go = (href: string, from: string) => {
      left.current = from;
      router.push(withFrom(href, 'today') as Href);
    };
    const event = ({ id }: HomeEvent, from: string) => go(eventHref(id), from);

    return {
      nodes,
      from: (key) => {
        const known = places.current.get(key);
        if (known != null) return known;
        const placed: Placed = (node) => {
          if (node == null) nodes.delete(key);
          else nodes.set(key, node);
        };
        places.current.set(key, placed);

        return placed;
      },
      event,
      need: (need) => event(need.event, `need.${need.key}`),
      run: ({ id }, from) => go(eventHref(id, { area: 'schedule' }), from),
      events: () => router.replace('/demo/events'),
      calendar: () => router.replace('/demo/calendar'),
      create: () => tell('Create an event has its own design.'),
    };
  }, [tell, nodes]);
}
