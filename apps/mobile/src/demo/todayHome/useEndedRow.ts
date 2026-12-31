import type { RefObject } from 'react';
import type { ViewInstance } from 'react-native';

import { useAnnounce } from '../../components/ReadOut.tsx';
import {
  focusScreenReaderWithFallback,
  screenReaderHolds,
} from '../../components/screenReaderFocus.ts';
import type { TextHandle } from '../../components/Text.tsx';
import type { HomeEvent } from './todayHomeSample.ts';

/** Before the rows of `ending` leave Your events: a screen reader on one of them goes to the heading, and hears that its event has ended. One that is anywhere else is left there. Null with no row to ask about. */
export function useEndedRow({
  nodes,
  heading,
  words,
}: {
  nodes: ReadonlyMap<string, ViewInstance>;
  heading: RefObject<TextHandle | null>;
  words: (event: HomeEvent) => string;
}): (ending: readonly HomeEvent[]) => Promise<void> | null {
  const say = useAnnounce();

  return (ending) => {
    const leaving = ending.flatMap((event) => {
      const row = nodes.get(`event.${event.id}`);

      return row == null ? [] : [{ event, row }];
    });
    if (leaving.length === 0) return null;

    return Promise.all(leaving.map(({ row }) => screenReaderHolds(row))).then(async (holds) => {
      const left = leaving[holds.indexOf(true)];
      if (left == null) return;
      await focusScreenReaderWithFallback(heading.current, () => heading.current);
      say(words(left.event));
    });
  };
}
