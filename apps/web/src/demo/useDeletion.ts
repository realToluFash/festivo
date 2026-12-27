import { useEffect, useState } from 'react';

import { type Act, type Flow, type Typed, keepsTyped, press } from './deleteAccount.ts';

const SEND_MS = 900;
const SECOND_MS = 1000;

/** The flow in hand, what is typed, the wait for a new code, and the pause while the last question sends. */
export function useDeletion(start: Flow | null, onEnd: () => void) {
  const [flow, setFlow] = useState(start);
  const [typed, setTyped] = useState<Typed>({});
  const [turn, setTurn] = useState(0);
  const sending = turn > 0 && flow?.step.at === 'confirm' && flow.step.sending;

  useEffect(() => {
    if (!sending) return undefined;
    const timer = window.setTimeout(
      () => setFlow((now) => (now == null ? now : press(now, 'continue'))),
      SEND_MS,
    );

    return () => window.clearTimeout(timer);
  }, [sending]);

  const wait = flow?.step.at === 'code' ? flow.step.wait : 0;

  useEffect(() => {
    if (wait === 0) return undefined;
    const timer = window.setTimeout(
      () => setFlow((now) => (now == null ? now : press(now, 'tick'))),
      SECOND_MS,
    );

    return () => window.clearTimeout(timer);
  }, [wait]);

  function act(which: Act, more: Typed = {}): void {
    if (flow == null || (flow.step.at === 'confirm' && flow.step.sending)) return;
    const next = press(flow, which, { ...typed, ...more });
    if (next === flow) return;
    setTurn((count) => count + 1);
    if (next?.step.at !== flow.step.at || !keepsTyped(which)) setTyped({});
    setFlow(next);
    if (next == null) onEnd();
  }

  return {
    flow,
    setFlow,
    typed,
    type: (key: keyof Typed, value: string) => setTyped((now) => ({ ...now, [key]: value })),
    act,
    turn,
  };
}

export type Deletion = ReturnType<typeof useDeletion>;
