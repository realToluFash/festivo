import { type Who, conditionsKey } from '@soirely/domain';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { AudienceMatch } from '@soirely/api-client';

import { type Counted, useAudienceMatch } from './MessagesTo.tsx';

const COUNT_LOST_MS = 10_000;
const NAMES_AGAIN_MS = 3_000;
const NAMES_AGAIN_MOST_MS = 60_000;

export interface ToCount extends Counted {
  /** To is guests who match conditions, and whether that is anybody is not known. */
  unknown: boolean;
  again: () => void;
  /** Takes the number the check before sending came back with. */
  learn: (count: number) => void;
}

/** New message's count of To (sc-203614): pending, known, or lost after a failure or ten seconds. */
export function useToCount(eventId: string, who: Who): ToCount {
  const asked = who.kind === 'conditions' && who.conditions.length > 0 ? who : null;
  const key = asked == null ? null : `${eventId} ${conditionsKey(asked.conditions)}`;
  const found = useAudienceMatch(eventId, asked?.conditions ?? null, {
    pick: asked?.pick,
    lostAfterMs: COUNT_LOST_MS,
  });
  const { again, match } = found;
  const [learned, setLearned] = useState<{
    key: string;
    count: number;
    over: AudienceMatch | null;
  } | null>(null);
  const latest = useRef(match);
  const recounts = useRef(0);

  if (learned != null && learned.key !== key) setLearned(null);

  useLayoutEffect(() => {
    latest.current = match;
  }, [match]);

  const known =
    learned != null && learned.key === key && learned.over === match ? learned.count : null;
  const count = known ?? found.count;
  const namesLost = found.failed && count != null && count > 0;

  useEffect(() => {
    recounts.current = 0;
  }, [key]);

  useEffect(() => {
    if (!namesLost) return;
    const wait = Math.min(NAMES_AGAIN_MS * 2 ** recounts.current, NAMES_AGAIN_MOST_MS);
    const timer = window.setTimeout(() => {
      recounts.current += 1;
      again();
    }, wait);

    return () => window.clearTimeout(timer);
  }, [again, namesLost]);

  return {
    ...found,
    count,
    counting: found.counting && count == null,
    failed: found.failed && count == null,
    unknown: asked != null && count == null,
    learn: (told) => {
      if (key == null) return;
      const over = latest.current;
      setLearned(told > 0 && over != null ? null : { key, count: told, over });
    },
  };
}
