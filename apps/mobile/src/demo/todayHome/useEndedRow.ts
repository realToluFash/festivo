import type { RefObject } from 'react';
import type { ViewInstance } from 'react-native';

import { useAnnounce } from '../../components/ReadOut.tsx';
import {
  focusScreenReaderWithFallback,
  screenReaderHolds,
} from '../../components/screenReaderFocus.ts';
import type { TextHandle } from '../../components/Text.tsx';
import type { HomeEvent } from './todayHomeSample.ts';

/** Also live, over Now, among the page's nodes. */
export const ALSO = 'also';

/** Before the rows of `ending` leave Your events, and Also live with `also`: a screen reader on one of them goes to the heading, and hears that its event has ended. One that is anywhere else is left there. Null with no row to ask about. */
export function useEndedRow({
  nodes,
  heading,
  settled,
  bring,
  words,
}: {
  nodes: ReadonlyMap<string, ViewInstance>;
  heading: RefObject<TextHandle | null>;
  /** Waits for a jump that is on its way, which moves the focus as it lands. */
  settled: () => Promise<void>;
  /** Takes the page from Also live to the heading, which stands far under it. */
  bring: () => Promise<void>;
  words: (event: HomeEvent) => string;
}): (ending: readonly HomeEvent[], also: HomeEvent | null) => Promise<void> | null {
  const say = useAnnounce();

  return (ending, also) => {
    const leaving = [
      ...ending.map((event) => ({ event, key: `event.${event.id}` })),
      ...(also == null ? [] : [{ event: also, key: ALSO }]),
    ].flatMap(({ event, key }) => {
      const row = nodes.get(key);

      return row == null ? [] : [{ event, key, row }];
    });
    if (leaving.length === 0) return null;

    return settled().then(async () => {
      const holds = await Promise.all(leaving.map(({ row }) => screenReaderHolds(row)));
      const left = leaving[holds.indexOf(true)];
      if (left == null) return;
      if (left.key === ALSO) await bring();
      await focusScreenReaderWithFallback(heading.current, () => heading.current);
      say(words(left.event));
    });
  };
}
