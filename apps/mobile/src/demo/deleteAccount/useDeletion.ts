import { useEffect, useState } from 'react';

import { type Act, type Flow, type Typed, press } from './deleteAccountModel.ts';

const SEND_MS = 900;
const SECOND_MS = 1000;
export const RETRY_MS = 700;

/** The flow in hand, the presses that moved it, and the waits while it loads, sends or can send a new code. */
export function useDeletion(start: Flow | null) {
  const [flow, setFlow] = useState(start);
  const [turn, setTurn] = useState(0);
  const { step } = flow ?? {};
  const wait = step?.at === 'code' ? step.wait : 0;
  const waits =
    turn === 0
      ? null
      : step?.at === 'confirm' && step.sending
        ? SEND_MS
        : step?.at === 'orgs' && step.load === 'loading'
          ? RETRY_MS
          : null;
  const next: Act = step?.at === 'orgs' ? 'retry' : 'continue';

  useEffect(() => {
    if (waits == null) return;
    const timer = setTimeout(
      () => setFlow((now) => (now == null ? null : press(now, next))),
      waits,
    );

    return () => clearTimeout(timer);
  }, [waits, next]);

  useEffect(() => {
    if (wait === 0) return;
    const timer = setTimeout(
      () => setFlow((now) => (now == null ? null : press(now, 'tick'))),
      SECOND_MS,
    );

    return () => clearTimeout(timer);
  }, [wait]);

  return {
    flow,
    turn,
    setFlow: (now: Flow | null) => {
      setTurn((count) => count + 1);
      setFlow(now);
    },
    act: (act: Act, typed: Typed = {}) => {
      if (flow == null || waits != null) return;
      const moved = press(flow, act, typed);
      if (moved === flow) return;
      setTurn((count) => count + 1);
      setFlow(moved);
    },
  };
}

export type Deletion = ReturnType<typeof useDeletion>;
