import { ApiError, type DueNow } from '@soirely/api-client';
import { neverReached } from '@soirely/domain';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { api } from '../api.ts';
import { followTopic } from '../followTopic.ts';
import { topicsOf } from './useBudget.ts';

export type ReminderDueSeen =
  | { kind: 'loading' }
  /** Nothing read yet, and the read failed: nothing is kept on the device, so there are no rows to show. */
  | { kind: 'failed' }
  /** No such reminder, or nothing left on it the reader holds the budget on: the same answer. */
  | { kind: 'notFound' }
  | {
      kind: 'shown';
      sheet: DueNow;
      /** When the rows were last read. */
      at: Date;
      /** Read since the line last opened: only then are Paid, Paid a different amount and Undo offered. */
      live: boolean;
      getting: boolean;
      /** Soirely answered the last read with an error, not a lost connection. */
      failed: boolean;
    };

/** A reminder's Due now (sc-102309): read while the sheet is open, read again at every gap on its events' budget lines, and kept nowhere once it closes. */
export function useReminderDue(reminderId: string): {
  seen: ReminderDueSeen;
  read: () => void;
  /** A change the server answered a write with, shown before the read that follows. */
  answered: (change: (sheet: DueNow) => DueNow) => void;
} {
  const [seen, setSeen] = useState<ReminderDueSeen>({ kind: 'loading' });
  const asked = useRef(0);

  const fetchSheet = useCallback(() => {
    const mine = ++asked.current;
    api.dueNow(reminderId).then(
      (sheet) => {
        if (mine !== asked.current) return;
        setSeen({
          kind: 'shown',
          sheet,
          at: new Date(),
          live: true,
          getting: false,
          failed: false,
        });
      },
      (error: unknown) => {
        if (mine !== asked.current) return;
        if (error instanceof ApiError && error.problem.status === 404) {
          setSeen({ kind: 'notFound' });
          return;
        }
        const never = neverReached(error);
        setSeen((was) =>
          was.kind === 'shown'
            ? { ...was, live: false, getting: false, failed: !never }
            : { kind: 'failed' },
        );
      },
    );
  }, [reminderId]);

  const read = useCallback(() => {
    setSeen((was) =>
      was.kind === 'shown' ? (was.live ? was : { ...was, getting: true }) : { kind: 'loading' },
    );
    fetchSheet();
  }, [fetchSheet]);

  useEffect(() => {
    fetchSheet();
    const away = AppState.addEventListener('change', (next) => {
      if (next === 'background') setSeen(dropped);
      if (next === 'active') read();
    });

    return () => {
      asked.current += 1;
      away.remove();
    };
  }, [fetchSheet, read]);

  const events = seen.kind === 'shown' ? seen.sheet.events.map((event) => event.id).join(' ') : '';
  useEffect(() => {
    if (events === '') return;
    const lines = events.split(' ').map((eventId) =>
      followTopic(topicsOf(eventId), {
        subscribe: () => api.budgetSubscription(eventId),
        onGap: read,
        onDrop: () => setSeen(dropped),
        onData: (data) => {
          if (data != null) read();
        },
      }),
    );

    return () => {
      for (const line of lines) line.stop();
    };
  }, [events, read]);

  const answered = useCallback(
    (change: (sheet: DueNow) => DueNow) =>
      setSeen((was) => (was.kind === 'shown' ? { ...was, sheet: change(was.sheet) } : was)),
    [],
  );

  return { seen, read, answered };
}

function dropped(was: ReminderDueSeen): ReminderDueSeen {
  return was.kind === 'shown' && was.live ? { ...was, live: false } : was;
}
