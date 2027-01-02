import { type RefCallback, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';

import { readOut } from '../../components/ReadOut.tsx';
import { screenReaderHolds, useScreenReaderOn } from '../../components/screenReaderFocus.ts';
import { type Language, speechIn, story } from './writeWords.ts';

const ANSWERS_MS = 1200;
const RETURNS_MS = 5000;

/** Whose focus was on the watched Try again as the last try failed. */
export interface Held {
  keys: boolean;
  reader: boolean;
}

/** For the Try again that a failed try may take away. */
export interface Watched {
  retryRef: RefCallback<ViewInstance>;
  held: { onFocus: () => void; onBlur: () => void };
}

const NOBODY: Held = { keys: false, reader: false };

export interface Retry {
  again: () => void;
  /** A try is out, and another waits for its answer. */
  busy: boolean;
  /** The last try found no connection, and none has begun since. */
  still: boolean;
  held: Held;
  watched: Watched;
}

/** Tries the connection when asked, or by itself as it comes back, and says each try that finds none. */
export function useTriesAgain({
  finds,
  alone = false,
  language,
}: {
  /** One try: whether it found the connection. */
  finds: () => boolean;
  alone?: boolean | undefined;
  language: Language;
}): Retry {
  const answer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const out = useRef(false);
  const [busy, setBusy] = useState(false);
  const [still, setStill] = useState(false);
  const [held, setHeld] = useState(NOBODY);
  const view = useRef<ViewInstance | null>(null);
  const keys = useRef(false);
  const readerOn = useScreenReaderOn();
  const reader = useRef(readerOn);
  const tries = useRef(finds);
  useEffect(() => {
    tries.current = finds;
    reader.current = readerOn;
  });
  const ask = useCallback(
    (after: number) => {
      if (answer.current != null) clearTimeout(answer.current);
      const mine = setTimeout(() => {
        const ends = (found: boolean, by: Held) => {
          out.current = false;
          setBusy(false);
          setStill(!found);
          setHeld(by);
          if (!found) readOut(story(speechIn(language).t, 'stillOffline'));
        };
        if (tries.current()) {
          ends(true, NOBODY);
          return;
        }
        const byKeys = keys.current;
        if (!reader.current) {
          ends(false, { keys: byKeys, reader: false });
          return;
        }
        // Asked before the failure is drawn, which may take the button away.
        void screenReaderHolds(view.current).then((holds) => {
          if (answer.current === mine) ends(false, { keys: byKeys, reader: holds });
        });
      }, after);
      answer.current = mine;
    },
    [language],
  );
  useEffect(() => {
    if (alone) ask(RETURNS_MS);
  }, [alone, ask]);
  useEffect(
    () => () => {
      if (answer.current != null) clearTimeout(answer.current);
      answer.current = null;
    },
    [],
  );
  const again = useCallback(() => {
    if (out.current) return;
    out.current = true;
    setBusy(true);
    setStill(false);
    ask(ANSWERS_MS);
  }, [ask]);

  const watched = useMemo<Watched>(
    () => ({
      retryRef: (now) => {
        view.current = now;
        if (now == null) keys.current = false;
      },
      held: {
        onFocus: () => {
          keys.current = true;
        },
        onBlur: () => {
          keys.current = false;
        },
      },
    }),
    [],
  );

  return { again, busy, still, held, watched };
}
