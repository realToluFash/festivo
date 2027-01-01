import { ApiError } from '@soirely/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  ASK_AGAIN_FAILING_MS,
  ASK_EVERY_MS,
  ASK_TIMEOUT_MS,
  OUT_OF_TOUCH_MS,
} from './roomScreen.ts';

export type LinkLoad<T> =
  | { kind: 'asking' }
  | { kind: 'gone' }
  | { kind: 'shown'; answer: T; askedAt: number; offline: boolean };

/**
 * A link's page with no sign-in, asked again every few seconds and on coming back online, as the room screen (sc-3897) and the cue page (sc-3896) are. An answer older than one already shown, or asked for before the browser went offline, is dropped; asks failing past OUT_OF_TOUCH_MS mark the shown answer offline; a 404 is gone.
 */
export function useLinkAnswer<T>(
  fetchAnswer: (signal: AbortSignal) => Promise<T>,
  prepare: (answer: T) => Promise<unknown>,
  stopsAsking: (answer: T) => boolean,
): { load: LinkLoad<T>; ask: () => void } {
  const [load, setLoad] = useState<LinkLoad<T>>({ kind: 'asking' });
  const asks = useRef({
    sent: 0,
    applied: 0,
    sentBeforeOffline: 0,
    answered: false,
    lastSentAt: 0,
    failingSince: null as number | null,
    gone: false,
    open: new Set<AbortController>(),
  });
  const outOfTouch = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stopped = load.kind === 'shown' && stopsAsking(load.answer);

  const lost = useCallback(
    () => setLoad((was) => (was.kind === 'shown' ? { ...was, offline: true } : was)),
    [],
  );

  const wentOffline = useCallback(() => {
    asks.current.sentBeforeOffline = asks.current.sent;
    lost();
  }, [lost]);

  const ask = useCallback(() => {
    const state = asks.current;
    const mine = ++state.sent;
    const sentAt = Date.now();
    const abort = new AbortController();
    let settled = false;

    state.lastSentAt = sentAt;
    state.open.add(abort);

    const outdated = () => state.answered && mine <= state.sentBeforeOffline;
    const settle = (): boolean => {
      if (settled) return false;
      settled = true;
      state.open.delete(abort);
      clearTimeout(timeout);

      return !state.gone && mine > state.applied;
    };
    const failed = () => {
      if (!settle() || state.failingSince != null) return;
      state.failingSince = sentAt;
      outOfTouch.current = setTimeout(lost, sentAt + OUT_OF_TOUCH_MS - Date.now());
    };
    const timeout = setTimeout(() => {
      failed();
      abort.abort();
    }, ASK_TIMEOUT_MS);

    fetchAnswer(abort.signal).then(
      async (answer) => {
        if (!settle() || outdated()) return;
        state.applied = mine;
        state.failingSince = null;
        clearTimeout(outOfTouch.current);
        await prepare(answer);
        if (state.gone || state.applied !== mine || outdated()) return;
        state.answered = true;
        setLoad({
          kind: 'shown',
          answer,
          askedAt: sentAt,
          offline: mine <= state.sentBeforeOffline && !stopsAsking(answer),
        });
      },
      (error: unknown) => {
        if (!(error instanceof ApiError && error.status === 404)) failed();
        else if (settle() && !outdated()) {
          state.applied = mine;
          state.answered = true;
          setLoad({ kind: 'gone' });
        }
      },
    );
  }, [fetchAnswer, prepare, stopsAsking, lost]);

  useEffect(() => {
    const state = asks.current;
    state.gone = false;

    return () => {
      state.gone = true;
      state.open.forEach((open) => open.abort());
      clearTimeout(outOfTouch.current);
    };
  }, []);

  useEffect(ask, [ask]);

  useEffect(() => {
    if (stopped) return undefined;
    const state = asks.current;
    const timer = setInterval(() => {
      const every = state.failingSince == null ? ASK_EVERY_MS : ASK_AGAIN_FAILING_MS;
      if (Date.now() - state.lastSentAt >= every) ask();
    }, ASK_AGAIN_FAILING_MS / 4);

    window.addEventListener('online', ask);
    window.addEventListener('offline', wentOffline);

    return () => {
      clearInterval(timer);
      window.removeEventListener('online', ask);
      window.removeEventListener('offline', wentOffline);
    };
  }, [ask, wentOffline, stopped]);

  return { load, ask };
}
