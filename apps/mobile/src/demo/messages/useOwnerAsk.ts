import { useEffect, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';

import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { ASK_MS, type Ask, notSentWords, pressAsk } from './CheckWaits.ts';
import { type AskKeeper, type KeptAsk, answerAsk, answerIn, openAsk } from './KeptAsk.ts';

/** sc-3963's Ask an owner: pressed, answered after ASK_MS, and the screen reader moved to the sent line. Each caller draws it its own way. Opened past the hourly limit, the demo's server refuses until the sample's Retry-After has run (sc-171229). Given a keeper, the press time and the limit outlive a remount. */
export function useOwnerAsk(start: Ask, onSent?: () => void, keeper?: AskKeeper) {
  const [first] = useState(() => keeper?.was ?? openAsk(start, Date.now()));
  const [kept, setKept] = useState(first);
  const now = useRef(first);
  const pressed = useRef(false);
  const sentRef = useRef<ViewInstance>(null);
  const answer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const move = (next: KeptAsk) => {
    now.current = next;
    keeper?.keep(next);
    setKept(next);
  };
  const answered = () => {
    move(answerAsk(now.current, Date.now()));
    if (now.current.ask === 'sent') onSent?.();
  };
  const onAsk = () => {
    const next = pressAsk(now.current.ask);
    if (!next.sends) return;
    pressed.current = true;
    move({ ...now.current, ask: next.ask, liftsAt: null, pressedAt: Date.now() });
    answer.current = setTimeout(answered, ASK_MS);
  };

  useEffect(() => {
    const wait = answerIn(now.current, Date.now());
    if (wait != null) {
      pressed.current = true;
      answer.current = setTimeout(answered, wait);
    }

    return () => {
      if (answer.current != null) clearTimeout(answer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per mount: picks up a press a remount cut off.
  }, []);
  useEffect(() => {
    if (kept.ask !== 'sent' || !pressed.current) return undefined;
    const later = setTimeout(() => moveScreenReaderFocus(sentRef.current), 350);

    return () => clearTimeout(later);
  }, [kept.ask]);

  return { ask: kept.ask, onAsk, sentRef, notSent: notSentWords(kept.liftsAt) };
}
