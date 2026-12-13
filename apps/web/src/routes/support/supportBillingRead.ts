import { useCallback, useEffect, useState } from 'react';

/** The cards that read; Overrides has nothing to read until sc-147458. */
export type Card = 'subscription' | 'account' | 'rail' | 'invoices' | 'usage' | 'credits' | 'held';

export type Read<T> = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; value: T };

/** Try again shows the card loading; reading again after a change keeps it showing until the answer comes. */
export interface CardRead<T> {
  state: Read<T>;
  retry: () => void;
  readAgain: () => void;
}

/** One card's read: it loads and fails on its own, so one card down leaves the others showing. */
export function useCard<T>(read: () => Promise<T>): CardRead<T> {
  const [state, setState] = useState<Read<T>>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    read().then(
      (value) => {
        if (live) setState({ kind: 'loaded', value });
      },
      () => {
        if (live) setState({ kind: 'failed' });
      },
    );

    return () => {
      live = false;
    };
  }, [read, attempt]);

  const retry = useCallback(() => {
    setState({ kind: 'loading' });
    setAttempt((n) => n + 1);
  }, []);
  const readAgain = useCallback(() => setAttempt((n) => n + 1), []);

  return { state, retry, readAgain };
}
