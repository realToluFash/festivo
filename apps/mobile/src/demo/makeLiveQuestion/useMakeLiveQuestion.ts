import { useCallback, useEffect, useRef, useState } from 'react';

import { MAKING_MS } from '../events/MakeLive.ts';
import { type Ask, type Outcome, reduceAsk } from './makeLiveQuestionRules.ts';

/** How long a link that opens on Making live… stays there, so that it can be looked at. */
export const MAKING_SEEN_MS = 8000;

/** `makes` is the request: it is called once for each, when its answer comes, and says what that found. */
export function useMakeLiveQuestion(start: Ask, makes: () => Outcome) {
  const [ask, setAsk] = useState(start);
  const now = useRef(start);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const request = useRef(makes);

  useEffect(() => {
    request.current = makes;
  }, [makes]);
  const act = useCallback((one: Parameters<typeof reduceAsk>[1]) => {
    now.current = reduceAsk(now.current, one);
    setAsk(now.current);
  }, []);
  const asks = useCallback(
    (ms: number) => {
      timer.current = setTimeout(() => {
        timer.current = null;
        act({ do: 'answered', outcome: request.current() });
      }, ms);
    },
    [act],
  );
  useEffect(() => {
    if (now.current.at === 'making') asks(MAKING_SEEN_MS);

    return () => {
      if (timer.current != null) clearTimeout(timer.current);
    };
  }, [asks]);

  return {
    ask,
    open: () => act({ do: 'open' }),
    keep: () => act({ do: 'keep' }),
    confirm: () => {
      if (now.current.at !== 'asking' && now.current.at !== 'failed') return;
      act({ do: 'confirm' });
      asks(MAKING_MS);
    },
  };
}
