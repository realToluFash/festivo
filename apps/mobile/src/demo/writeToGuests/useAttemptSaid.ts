import { type RefObject, useEffect, useEffectEvent, useRef } from 'react';
import type { ViewInstance } from 'react-native';

import { moveThenSay, readOut, sayThenMove } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import type { TextHandle } from '../../components/Text.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import { attemptLine, missedLine } from './scheduleAttempt.ts';
import { isSendOwed } from './sendAttempt.ts';
import type { Flow } from './writeFlow.ts';

/** What a screen reader hears in the check as a schedule or a Send waits, is checked and is found not to have gone, and where its focus lands (sc-219202). */
export function useAttemptSaid(
  { attempt, missed }: Pick<Flow, 'attempt' | 'missed'>,
  refs: {
    time: RefObject<TextHandle | null>;
    status: RefObject<ViewInstance | null>;
    later: RefObject<ViewInstance | null>;
  },
  lead: (view: ScreenReaderTarget | null) => void,
): void {
  const speech = useSpeech();
  const was = useRef<'looking' | 'unsure' | 'waiting' | null | undefined>(undefined);
  const state = attempt?.state ?? null;
  const tries = attempt?.tries ?? 0;

  const onChange = useEffectEvent((before: typeof was.current) => {
    if (missed != null)
      return sayThenMove(missedLine(speech, missed), () => lead(refs.later.current));
    if (attempt == null) return undefined;
    const opensOnSend = before === undefined && isSendOwed(attempt);
    if (opensOnSend) return undefined;
    const line = attemptLine(speech.t, attempt);
    if (line == null) {
      const wait = setTimeout(() => lead(refs.time.current), SETTLED_MS);

      return () => clearTimeout(wait);
    }

    return (attempt.goesAt == null && state === 'waiting') ||
      before === 'looking' ||
      (state === 'looking' && before !== undefined)
      ? readOut(line)
      : moveThenSay(line, () => lead(refs.status.current));
  });

  useEffect(() => {
    const before = was.current;
    was.current = state;

    return onChange(before);
  }, [state, tries, missed]);
}
