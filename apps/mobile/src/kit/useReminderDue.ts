import type { DueNow } from '@soirely/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { api } from '../api.ts';
import { followTopic } from '../followTopic.ts';
import {
  type ReminderDueSeen,
  seenDropped,
  seenFailed,
  seenRead,
  seenReading,
} from './reminderDue.ts';
import { topicsOf } from './useBudget.ts';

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
        if (mine === asked.current) setSeen(seenRead(sheet, new Date()));
      },
      (error: unknown) => {
        if (mine === asked.current) setSeen((was) => seenFailed(was, error));
      },
    );
  }, [reminderId]);

  const read = useCallback(() => {
    setSeen(seenReading);
    fetchSheet();
  }, [fetchSheet]);

  useEffect(() => {
    fetchSheet();
    const away = AppState.addEventListener('change', (next) => {
      if (next === 'background') setSeen(seenDropped);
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
        onDrop: () => setSeen(seenDropped),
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
