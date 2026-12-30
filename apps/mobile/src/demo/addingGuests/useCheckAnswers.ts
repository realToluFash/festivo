import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { keepVisit, useVisit, visitNow } from '../overviewStages/overviewStagesVisit.ts';
import { askingIn, withAsking, withoutAsking } from './addingGuestsKept.ts';
import { type Answer, type Unsure, keyOf } from './addingGuestsUnsure.ts';

/** Long enough for Checking to be seen, and longer where the link opens on it. */
const ANSWERS_MS = 1600;
const CHECKING_SHOWS_MS = 12000;

/** What each check of an event's saves comes back with, once, whether its save's day has ended meanwhile, its notice been dismissed or the page been left and come back to. */
export function useCheckAnswers(id: string, onAnswer: (one: Unsure, answer: Answer) => void) {
  const visit = useVisit();
  const asking = askingIn(withAsking(visit, id), id);
  const latest = useRef(onAnswer);
  const [waits] = useState(() => new Map<string, ReturnType<typeof setTimeout>>());
  const [opened] = useState(() => new Set(asking.map(keyOf)));
  useEffect(() => {
    latest.current = onAnswer;
  });
  // Every page of the event still open behind this one has the save too, and only the one in front waits.
  useFocusEffect(
    useCallback(
      () => () => {
        for (const wait of waits.values()) clearTimeout(wait);
        waits.clear();
      },
      [waits],
    ),
  );
  useFocusEffect(
    useCallback(() => {
      keepVisit(withAsking(visitNow(), id));
      for (const one of asking) {
        const key = keyOf(one);
        if (waits.has(key)) continue;
        const answered = () => {
          waits.delete(key);
          opened.delete(key);
          const now = visitNow();
          // Another link may have begun its own visit since, which never asked about this one.
          if (!askingIn(now, id).includes(one)) return;
          keepVisit(withoutAsking(now, id, key));
          latest.current(one, one.answers[0] ?? 'saved');
        };
        waits.set(key, setTimeout(answered, opened.has(key) ? CHECKING_SHOWS_MS : ANSWERS_MS));
      }
    }, [id, asking, waits, opened]),
  );
}
