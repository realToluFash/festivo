import { usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef } from 'react';

import { markBackTiming } from './backTiming.ts';
import { holdLeaving, keptEditing, leaveThen, leaveWithoutAsking } from '../leaveHeld.ts';

export type LeaveAsk = {
  leave: () => void;
  keep: () => void;
  discard: () => void;
  /** Saved: the form leaves without asking. */
  release: () => void;
};

/** Every way out of a form holding a change, Back and the swipe back among them, shows its Cancel's ask (sc-82245). */
export function useLeaveAsk(
  changed: boolean,
  openAsk: () => void,
  close: () => void,
  sending = false,
): LeaveAsk {
  const pending = useRef<(() => void) | null>(null);
  const opening = useRef(openAsk);
  const closing = useRef(close);
  const inFlight = useRef(sending);
  useEffect(() => {
    opening.current = openAsk;
    closing.current = close;
    inFlight.current = sending;
  });

  const drop = usePreventRemove(changed, ({ repeat }) => {
    markBackTiming('js_before_remove');
    leaveThen(repeat, undefined, true);
  });

  useEffect(
    () =>
      changed
        ? holdLeaving(
            (go) => {
              markBackTiming('js_leave_guard');
              pending.current = go;
              opening.current();
            },
            drop,
            () => closing.current(),
            () => inFlight.current,
          )
        : undefined,
    [changed, drop],
  );

  const leave = useCallback(
    () =>
      leaveThen((discarding) => {
        if (!discarding) closing.current();
      }),
    [],
  );
  const keep = useCallback(() => {
    pending.current = null;
    keptEditing();
  }, []);
  const discard = useCallback(() => {
    const go = pending.current;
    pending.current = null;
    go?.();
  }, []);
  const release = useCallback(() => {
    pending.current = null;
    if (changed) leaveWithoutAsking();
    drop();
  }, [changed, drop]);

  return useMemo(() => ({ leave, keep, discard, release }), [leave, keep, discard, release]);
}
