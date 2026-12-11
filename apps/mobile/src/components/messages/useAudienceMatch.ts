import type { AudienceMatch, GuestCondition } from '@soirely/api-client';
import { conditionsKey, conditionsOfKey, neverReached } from '@soirely/domain';
import { useEffect, useState } from 'react';

import { api } from '../../api.ts';

const COUNT_WAIT_MS = 300;

export interface Counted {
  match: AudienceMatch | null;
  counting: boolean;
  /** No connection: the count waits until there is one. */
  lost: boolean;
}

/** Guests who…'s live count, asked a moment after the conditions stop changing, and again by itself once connected (sc-31556). */
export function useAudienceMatch(
  eventId: string,
  conditions: readonly GuestCondition[] | null,
  online: boolean,
): Counted {
  const key = conditions == null || conditions.length === 0 ? null : conditionsKey(conditions);
  const [got, setGot] = useState<{
    key: string;
    match: AudienceMatch | null;
    lost: boolean;
  } | null>(null);

  useEffect(() => {
    if (key == null || !online) return undefined;
    let current = true;
    const later = setTimeout(() => {
      api.audienceMatch(eventId, conditionsOfKey(key)).then(
        (match) => current && setGot({ key, match, lost: false }),
        (error: unknown) => current && setGot({ key, match: null, lost: neverReached(error) }),
      );
    }, COUNT_WAIT_MS);

    return () => {
      current = false;
      clearTimeout(later);
    };
  }, [eventId, key, online]);

  if (key == null) return { match: null, counting: false, lost: false };
  if (!online || (got?.key === key && got.lost))
    return { match: null, counting: false, lost: true };
  if (got?.key === key) return { match: got.match, counting: false, lost: false };

  return { match: null, counting: true, lost: false };
}
