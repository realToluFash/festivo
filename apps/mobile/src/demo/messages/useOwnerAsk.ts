import { useEffect, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';

import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { SAMPLE_RETRY_AFTER, askLiftsAt, stillLimited } from '../askLimited.ts';
import { ASK_MS, type Ask, askAnswered, notSentWords, pressAsk } from './CheckWaits.ts';

/** sc-3963's Ask an owner: pressed, answered after ASK_MS, and the screen reader moved to the sent line. Each caller draws it its own way. Opened past the hourly limit, the demo's server refuses until the sample's Retry-After has run (sc-171229). */
export function useOwnerAsk(start: Ask, onSent?: () => void) {
  const [opened] = useState(Date.now);
  const limit = start === 'limited' ? opened + Number(SAMPLE_RETRY_AFTER) * 1000 : null;
  const first: Ask = start === 'limited' ? 'failed' : start;
  const [ask, setAsk] = useState<Ask>(first);
  const [liftsAt, setLiftsAt] = useState(() =>
    start === 'limited' ? askLiftsAt(SAMPLE_RETRY_AFTER, opened) : null,
  );
  const now = useRef<Ask>(first);
  const pressed = useRef(false);
  const sentRef = useRef<ViewInstance>(null);
  const answer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const move = (next: Ask) => {
    now.current = next;
    setAsk(next);
  };
  const onAsk = () => {
    const next = pressAsk(now.current);
    if (!next.sends) return;
    pressed.current = true;
    move(next.ask);
    setLiftsAt(null);
    answer.current = setTimeout(() => {
      const at = Date.now();
      const retryAfter = limit == null ? null : stillLimited(limit, at);
      if (retryAfter != null) setLiftsAt(askLiftsAt(retryAfter, at));
      move(askAnswered(now.current, retryAfter == null));
      if (now.current === 'sent') onSent?.();
    }, ASK_MS);
  };

  useEffect(
    () => () => {
      if (answer.current != null) clearTimeout(answer.current);
    },
    [],
  );
  useEffect(() => {
    if (ask !== 'sent' || !pressed.current) return undefined;
    const later = setTimeout(() => moveScreenReaderFocus(sentRef.current), 350);

    return () => clearTimeout(later);
  }, [ask]);

  return { ask, onAsk, sentRef, notSent: notSentWords(liftsAt) };
}
