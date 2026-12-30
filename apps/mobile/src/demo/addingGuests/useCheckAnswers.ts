import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { type Answer, type Unsure, keyOf } from './addingGuestsUnsure.ts';

/** Long enough for Checking to be seen, and longer where the link opens on it. */
const ANSWERS_MS = 1600;
const CHECKING_SHOWS_MS = 12000;

/** What each check comes back with, once, whether its save's day has ended meanwhile or its notice been dismissed. */
export function useCheckAnswers(
  unsure: readonly Unsure[],
  onAnswer: (one: Unsure, answer: Answer) => void,
) {
  const latest = useRef(onAnswer);
  const [out] = useState(() => new Map<string, ReturnType<typeof setTimeout>>());
  const [opened] = useState(
    () => new Set(unsure.filter(({ stands }) => stands === 'checking').map(keyOf)),
  );
  useEffect(() => {
    latest.current = onAnswer;
  });
  // Every page of the event still open behind this one has the save too, and only the one in front asks.
  useFocusEffect(
    useCallback(
      () => () => {
        for (const wait of out.values()) clearTimeout(wait);
        out.clear();
      },
      [out],
    ),
  );
  useFocusEffect(
    useCallback(() => {
      for (const one of unsure) {
        const key = keyOf(one);
        if (one.stands !== 'checking' || out.has(key)) continue;
        const answered = () => {
          out.delete(key);
          opened.delete(key);
          latest.current(one, one.answers[0] ?? 'saved');
        };
        out.set(key, setTimeout(answered, opened.has(key) ? CHECKING_SHOWS_MS : ANSWERS_MS));
      }
    }, [unsure, out, opened]),
  );
}
