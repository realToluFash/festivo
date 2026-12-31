import { useCallback, useEffect, useRef, useState } from 'react';

import { readOut } from '../../components/ReadOut.tsx';
import { type Language, speechIn, story } from './writeWords.ts';

const ANSWERS_MS = 1200;
const RETURNS_MS = 5000;

export interface Retry {
  again: () => void;
  /** A try is out, and another waits for its answer. */
  busy: boolean;
  /** The last try found no connection, and none has begun since. */
  still: boolean;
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
  const tries = useRef(finds);
  useEffect(() => {
    tries.current = finds;
  });
  const ask = useCallback(
    (after: number) => {
      if (answer.current != null) clearTimeout(answer.current);
      answer.current = setTimeout(() => {
        out.current = false;
        setBusy(false);
        const found = tries.current();
        setStill(!found);
        if (!found) readOut(story(speechIn(language).t, 'stillOffline'));
      }, after);
    },
    [language],
  );
  useEffect(() => {
    if (alone) ask(RETURNS_MS);
  }, [alone, ask]);
  useEffect(
    () => () => {
      if (answer.current != null) clearTimeout(answer.current);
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

  return { again, busy, still };
}
