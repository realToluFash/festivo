import { type RefObject, useEffect, useEffectEvent, useRef } from 'react';
import type { ViewInstance } from 'react-native';

import { moveThenSay, readOut, sayThenMove } from '../../components/ReadOut.tsx';
import { SETTLED_MS } from '../../components/Screen.tsx';
import type { TextHandle } from '../../components/Text.tsx';
import { useSpeech } from './WriteSpeech.tsx';
import { moveFocus } from './moveFocus.ts';
import { attemptLine, missedLine } from './scheduleAttempt.ts';
import type { Flow } from './writeFlow.ts';

/** What a screen reader hears in the check as a schedule waits, is checked and is found not to have gone, and where its focus lands (sc-219202). */
export function useAttemptSaid(
  { attempt, missed }: Pick<Flow, 'attempt' | 'missed'>,
  refs: {
    time: RefObject<TextHandle | null>;
    status: RefObject<ViewInstance | null>;
    later: RefObject<ViewInstance | null>;
  },
): void {
  const speech = useSpeech();
  const was = useRef<'looking' | 'unsure' | 'waiting' | null>(null);
  const state = attempt?.state ?? null;
  const tries = attempt?.tries ?? 0;

  const onChange = useEffectEvent((before: typeof was.current) => {
    if (missed != null)
      return sayThenMove(missedLine(speech, missed), () => moveFocus(refs.later.current));
    if (attempt == null) return undefined;
    const line = attemptLine(speech.t, attempt);
    if (line == null) {
      const wait = setTimeout(() => moveFocus(refs.time.current), SETTLED_MS);

      return () => clearTimeout(wait);
    }

    return before === 'looking' || state === 'looking'
      ? readOut(line)
      : moveThenSay(line, () => moveFocus(refs.status.current));
  });

  useEffect(() => {
    const before = was.current;
    was.current = state;

    return onChange(before);
  }, [state, tries, missed]);
}
