import { useCallback, useEffect, useReducer, useRef } from 'react';

import {
  ANSWER_MS,
  type Sent,
  type StateKey,
  next,
  startOf,
  waitsToRead,
} from './budgetPageRules.ts';

export function useBudgetBook(state: StateKey) {
  const [book, act] = useReducer(next, state, startOf);
  const sent = useRef<Sent | null>(null);
  const { form, sending, held } = book;
  const attempt = form?.phase === 'saving' && !(held && form.attempt === 1) ? form.attempt : null;
  const waits = waitsToRead(book);

  useEffect(() => {
    if (attempt == null) return undefined;
    const answer = setTimeout(() => {
      if (sent.current != null) act({ act: 'answer', attempt, sent: sent.current });
    }, ANSWER_MS);

    return () => clearTimeout(answer);
  }, [attempt]);
  useEffect(() => {
    if (!waits) return undefined;
    const read = setTimeout(() => act({ act: 'read' }), ANSWER_MS);

    return () => clearTimeout(read);
  }, [waits]);
  useEffect(() => {
    if (sending == null) return undefined;
    const done = setTimeout(() => act({ act: 'sent', payer: sending }), ANSWER_MS);

    return () => clearTimeout(done);
  }, [sending]);

  const save = useCallback((what: Sent) => {
    sent.current = what;
    act({ act: 'save' });
  }, []);

  return { book, act, save };
}
