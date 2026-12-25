import {
  type DeletionAct,
  type DeletionFlow,
  type DeletionState,
  type DeletionTrip,
  type DeletionTyped,
} from '@soirely/api-client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { dropDeletion } from './accountDeletion.ts';

export interface Deletion {
  flow: DeletionFlow;
  state: DeletionState;
  typed: DeletionTyped;
  type: (field: keyof DeletionTyped, value: string) => void;
  act: (act: DeletionAct) => void;
  keep: () => void;
}

const still = () => () => undefined;
const none = () => null;

/** The deletion in hand, if one is, and what is typed at its step, which goes with the step. */
export function useDeletion(
  flow: DeletionFlow | null,
  { trip, onKeep }: { trip?: DeletionTrip | undefined; onKeep: () => void },
): Deletion | null {
  const state = useSyncExternalStore<DeletionState | null>(
    flow?.subscribe ?? still,
    flow?.state ?? none,
  );
  const at = state?.step.at ?? '';
  const [held, setHeld] = useState<{ at: string; typed: DeletionTyped }>({ at, typed: {} });
  const typed = held.at === at ? held.typed : {};
  const finished = useRef(false);

  useEffect(() => {
    if (flow == null || trip == null || finished.current) return;
    finished.current = true;
    dropDeletion();
    void flow.returned(trip);
  }, [flow, trip]);

  useEffect(() => flow?.start(), [flow]);

  // Back from a provider with the browser's own button, on the page as it was left.
  useEffect(() => {
    if (flow == null) return undefined;
    const shown = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      dropDeletion();
      flow.restored();
    };
    window.addEventListener('pageshow', shown);

    return () => window.removeEventListener('pageshow', shown);
  }, [flow]);

  if (flow == null || state == null) return null;

  return {
    flow,
    state,
    typed,
    type: (field, value) => setHeld({ at, typed: { ...typed, [field]: value } }),
    act: (act) => {
      void flow.press(act, typed);
      if (act !== 'continue' && act !== 'help') setHeld({ at, typed: {} });
    },
    keep: () => {
      flow.leave();
      onKeep();
    },
  };
}
