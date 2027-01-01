import { useEffect, useRef } from 'react';

import type { Batch } from './addingGuestsRules.ts';

/** The first save's own answer, `after` so long without one. It comes once, whether or not its review is still open. */
export function useLateAnswer(
  after: number | null,
  unanswered: Batch | null,
  onAnswer: (batch: Batch) => void,
) {
  const latest = useRef(onAnswer);
  const wait = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    latest.current = onAnswer;
  });
  useEffect(() => {
    if (after == null || unanswered == null || wait.current != null) return;
    wait.current = setTimeout(() => latest.current(unanswered), after);
  }, [after, unanswered]);
  useEffect(
    () => () => {
      if (wait.current != null) clearTimeout(wait.current);
      wait.current = null;
    },
    [],
  );
}
