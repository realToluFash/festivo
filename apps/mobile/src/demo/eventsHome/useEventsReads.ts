import { useEffect, useRef, useState } from 'react';

import { type ReadKey, type Reads, answersOf, landed, lost, readOf } from './eventsHomeReads.ts';
import type { Can } from './eventsHomeRules.ts';
import type { Start } from './eventsHomeStates.ts';

const LOADS_MS = 900;

export interface Asked {
  load: Start['load'];
  reads: Reads;
  /** A pull's own mark, until the list is back. */
  pulled: boolean;
  tryAgain: () => void;
  /** Takes the events read on their own pages as read here too, and asks for the rest where the list itself is old. */
  take: (ids: readonly string[]) => void;
  pull: () => void;
}

/** The page's reads. `on` are the events under way, each read again with the list; `beforeChange` is told before an answer is drawn. */
export function useEventsReads(
  start: Start,
  can: Can,
  on: readonly string[],
  beforeChange: () => void,
): Asked {
  const [opened] = useState(() => Date.now());
  const [load, setLoad] = useState(start.load);
  const [reads, setReads] = useState(start.reads);
  const [pulled, setPulled] = useState(false);
  const waits = useRef(new Map<ReadKey | 'load', ReturnType<typeof setTimeout>>());
  const now = useRef({ on, beforeChange });
  useEffect(() => {
    now.current = { on, beforeChange };
  });
  useEffect(() => {
    const all = waits.current;

    return () => all.forEach((wait) => clearTimeout(wait));
  }, []);

  const { at, losesAfter } = start;
  useEffect(() => {
    if (losesAfter == null) return undefined;
    const goes = setTimeout(() => {
      const last = Date.parse(at) + Date.now() - opened;
      now.current.beforeChange();
      setReads((was) =>
        lost(was, now.current.on, { list: Date.parse(at), runs: last, people: last }),
      );
    }, losesAfter);

    return () => clearTimeout(goes);
  }, [at, losesAfter, opened]);

  const once = (key: ReadKey | 'load', after: number, then: () => void) => {
    waits.current.set(
      key,
      setTimeout(() => {
        waits.current.delete(key);
        now.current.beforeChange();
        then();
      }, after),
    );
  };
  const ask = () => {
    if (waits.current.size > 0) return false;
    if (load !== 'loaded') {
      if (load === 'failed') setLoad('loading');
      once('load', LOADS_MS, () => setLoad('loaded'));

      return false;
    }
    answersOf(on, can, start.order).forEach(({ key, after }) =>
      once(key, after, () => {
        setReads((was) => landed(was, key));
        if (key === 'list') setPulled(false);
      }),
    );

    return true;
  };

  return {
    load,
    reads,
    pulled,
    tryAgain: () => void ask(),
    take: (ids) => {
      const had = ids
        .flatMap((id): ReadKey[] => [`runs.${id}`, `people.${id}`])
        .filter((key) => readOf(reads, key).kind !== 'fresh');
      if (had.length > 0) {
        beforeChange();
        setReads((was) => had.reduce((then, key) => landed(then, key), was));
      }
      if (reads.list.kind !== 'fresh') ask();
    },
    pull: () => {
      if (ask()) setPulled(true);
    },
  };
}
