import { type Who, conditionsKey } from '@soirely/domain';
import { useLayoutEffect, useRef, useState } from 'react';

import type { AudienceMatch, PickableGuest } from '@soirely/api-client';

import { type Counted, useAudienceMatch } from './MessagesTo.tsx';

export const COUNT_LOST_MS = 10_000;

export interface ToCount extends Counted {
  /** To is guests who match conditions, and whether that is anybody is not known. */
  unknown: boolean;
  /** The number is known from the check, but asking who they are was refused or never came. */
  namesLost: boolean;
  again: () => void;
  /** Takes the number the check before sending `to` came back with, and asks who they are once more if that was lost. */
  learn: (count: number, to: Who) => void;
}

function keyOf(eventId: string, who: Who): string | null {
  return who.kind === 'conditions' && who.conditions.length > 0
    ? `${eventId} ${conditionsKey(who.conditions)}`
    : null;
}

/** A composer's count of To (sc-203614): pending, known, or lost after a failure or ten seconds. */
export function useToCount(eventId: string, who: Who, onNobody?: () => void): ToCount {
  const asked = who.kind === 'conditions' && who.conditions.length > 0 ? who : null;
  const key = keyOf(eventId, who);
  const found = useAudienceMatch(eventId, asked?.conditions ?? null, {
    pick: asked?.pick,
    lostAfterMs: COUNT_LOST_MS,
    ...(onNobody == null ? {} : { onNobody }),
  });
  const { again, match } = found;
  const [learned, setLearned] = useState<{
    key: string;
    count: number;
    over: AudienceMatch | null;
  } | null>(null);

  if (learned != null && learned.key !== key) setLearned(null);

  const known =
    learned != null && learned.key === key && learned.over === match ? learned.count : null;
  const count = known ?? found.count;
  const latest = useRef({ key, match, lost: false });

  useLayoutEffect(() => {
    latest.current = { key, match, lost: found.failed && count == null };
  }, [key, match, found.failed, count]);

  return {
    ...found,
    count,
    counting: found.counting && count == null,
    failed: found.failed && count == null,
    unknown: asked != null && count == null,
    namesLost: found.failed && count != null && count > 0,
    learn: (told, to) => {
      const { match: over, lost, key: current } = latest.current;
      const of = keyOf(eventId, to);

      if (of == null || current !== of) return;
      setLearned(told > 0 && over != null ? null : { key: of, count: told, over });
      if (told > 0 && lost) again();
    },
  };
}

/** Whether Preview may say there is nobody to preview it as: only once that is known (sc-204243). */
export function nobodyToPreview(
  counted: ToCount,
  guests: readonly PickableGuest[] | null,
  people: readonly PickableGuest[],
  gone: readonly string[],
): boolean {
  if (counted.unknown) return false;
  if (counted.count === 0) return true;
  if (guests == null || people.length > 0) return false;

  const matched = counted.match?.guests ?? [];

  return (
    counted.count == null ||
    guests.length === 0 ||
    (matched.length > 0 && matched.every((guest) => gone.includes(guest.id)))
  );
}
