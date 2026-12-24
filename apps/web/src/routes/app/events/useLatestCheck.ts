import { useCallback, useEffect, useRef } from 'react';

import { COUNT_LOST_MS } from './useToCount.ts';

interface Answers<T> {
  answered: (answer: T) => void;
  failed: (error: unknown) => void;
  /** Ten seconds went by without an answer; one that comes later is ignored. Without it the check waits. */
  lost?: (() => void) | undefined;
}

/** Only the last check asked for is heard, so a slow one never puts older channels, guests or an older error back. */
export function useLatestCheck() {
  const latest = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const drop = useCallback((): number => {
    clearTimeout(timer.current);

    return ++latest.current;
  }, []);

  const ask = useCallback(
    <T>(request: () => Promise<T>, { answered, failed, lost }: Answers<T>): number => {
      const id = drop();
      const heard = (): boolean => {
        if (id !== latest.current) return false;
        drop();

        return true;
      };

      if (lost != null)
        timer.current = setTimeout(() => {
          if (heard()) lost();
        }, COUNT_LOST_MS);
      request().then(
        (answer) => heard() && answered(answer),
        (error: unknown) => heard() && failed(error),
      );

      return id;
    },
    [drop],
  );

  useEffect(() => () => void drop(), [drop]);

  return { ask, drop };
}
