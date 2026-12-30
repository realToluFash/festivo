import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';

import { SETTLED_MS } from '../../components/intoView.ts';
import { moveKeysBack, moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import type { Tell } from '../../components/TodayParts.tsx';
import { type Replies, overviewWay, repliesWay, stepWay } from './eventsHomeWays.ts';
import type { Listed, Step } from './eventsHomeRules.ts';

type Placed = (node: ViewInstance | null) => void;

/** Where everything pressed on Events leads. `from` is what was pressed, which has the focus again on the way back. */
export interface Goes {
  nodes: ReadonlyMap<string, ViewInstance>;
  from: (key: string) => Placed;
  event: (event: Listed, from: string) => void;
  replies: (event: Listed, replies: Replies, from: string) => void;
  step: (event: Listed, step: Step, from: string) => void;
  enquiries: (from: string) => void;
}

export function useEventsPlaces(phone: boolean, tell: Tell): Goes {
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
    const go = (href: string | null, from: string, { name }: { name: string }) => {
      if (href == null) return tell(`The demo has no page for ${name}.`);
      left.current = from;
      router.push(href as Href);

      return undefined;
    };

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
      event: (event, from) => go(overviewWay(event), from, event),
      replies: (event, replies, from) => go(repliesWay(event, replies), from, event),
      step: (event, step, from) => go(stepWay(event, step), from, event),
      enquiries: (from) => go('/demo/enquiries', from, { name: '' }),
    };
  }, [tell, nodes]);
}
