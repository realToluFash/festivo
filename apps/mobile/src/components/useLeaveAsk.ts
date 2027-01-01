import { usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef } from 'react';

import { holdLeaving, keptEditing, leaveInFront, leaveThen } from '../leaveHeld.ts';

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
  const letGo = useRef<(() => void) | null>(null);
  useEffect(() => {
    opening.current = openAsk;
    closing.current = close;
    inFlight.current = sending;
  });

  const drop = usePreventRemove(changed, ({ repeat }) => leaveThen(repeat, undefined, true));

  useEffect(() => {
    if (!changed) return;
    const release = holdLeaving(
      (go) => {
        pending.current = go;
        opening.current();
      },
      drop,
      () => closing.current(),
      () => inFlight.current,
    );
    letGo.current = release;

    return () => {
      letGo.current = null;
      release();
    };
  }, [changed, drop]);

  const leave = useCallback(() => leaveInFront(letGo.current != null, () => closing.current()), []);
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
    letGo.current?.();
    drop();
  }, [drop]);

  return useMemo(() => ({ leave, keep, discard, release }), [leave, keep, discard, release]);
}
