import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';

import { SETTLED_MS } from '../components/intoView.ts';
import { moveKeysBack, moveScreenReaderFocus } from '../components/screenReaderFocus.ts';

type Placed = (node: ViewInstance | null) => void;

export interface LeftAt {
  nodes: ReadonlyMap<string, ViewInstance>;
  from: (key: string) => Placed;
  go: (href: string, from: string) => void;
}

/** A page's ways on. What was pressed has the focus again on the way back. */
export function useLeftAt(phone: boolean): LeftAt {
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

  return useMemo(
    () => ({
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
      go: (href, from) => {
        left.current = from;
        router.push(href as Href);
      },
    }),
    [nodes],
  );
}
