import type { Who } from '@soirely/domain';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { AudienceMatch } from '@soirely/api-client';

import { type Counted, useAudienceMatch } from './MessagesTo.tsx';

const COUNT_LOST_MS = 10_000;
const NAMES_AGAIN_MS = 3_000;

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
  const found = useAudienceMatch(eventId, asked?.conditions ?? null, {
    pick: asked?.pick,
    lostAfterMs: COUNT_LOST_MS,
  });
  const { again, match } = found;
  const [learned, setLearned] = useState<{
    who: Who;
    count: number;
    over: AudienceMatch | null;
  } | null>(null);
  const latest = useRef(match);

  useLayoutEffect(() => {
    latest.current = match;
  }, [match]);

  const known = learned?.who === who && learned.over === match ? learned.count : null;
  const count = known ?? found.count;
  const namesLost = found.failed && count != null && count > 0;

  useEffect(() => {
    if (!namesLost) return;
    const timer = window.setTimeout(again, NAMES_AGAIN_MS);

    return () => window.clearTimeout(timer);
  }, [again, namesLost]);

  return {
    ...found,
    count,
    counting: found.counting && count == null,
    failed: found.failed && count == null,
    unknown: asked != null && count == null,
    learn: (told) => {
      const over = latest.current;
      setLearned(told > 0 && over != null ? null : { who, count: told, over });
    },
  };
}
