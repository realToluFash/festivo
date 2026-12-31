import {
  ApiError,
  type EventPicks,
  type OrganisationEvent,
  type PickableGuest,
} from '@soirely/api-client';
import { leadsOwing, leadsToWriteTo, writesFromPicks } from '@soirely/domain';
import { useEffect, useRef, useState } from 'react';

import { api } from '../api.ts';

export interface WriteToThem {
  offered: boolean;
  /** Whether anyone can be written to is settled, so focus coming back knows where to land. */
  known: boolean;
  nobody: number;
  press: () => void;
}

/** Write to them on Who hasn't picked (sc-216604): who is written to is worked out afresh as it is pressed; with nobody left, no composer opens and the refreshed list says so. */
export function useWriteToThem({
  event,
  now,
  picks,
  onPicks,
  onStale,
  onWrite,
}: {
  event: OrganisationEvent;
  now: Date;
  picks: EventPicks;
  onPicks: (picks: EventPicks) => void;
  onStale: () => void;
  onWrite: (guestIds: readonly string[]) => void;
}): WriteToThem {
  const [withdrawn, setWithdrawn] = useState(false);
  const [nobody, setNobody] = useState(0);
  const [listed, setListed] = useState<{ of: string; guests: PickableGuest[] } | null>(null);
  const [failedAt, setFailedAt] = useState<string | null>(null);
  const busy = useRef(false);
  const here = useRef(true);
  const owing = !withdrawn && writesFromPicks(event, now) ? leadsOwing(picks, null).join(' ') : '';
  const retry = failedAt != null && failedAt !== picks.updatedAt ? picks.updatedAt : null;

  useEffect(() => {
    here.current = true;

    return () => {
      here.current = false;
    };
  }, []);

  useEffect(() => {
    if (owing === '') return;
    let current = true;

    api.guestMessageGuests(event.id).then(
      (guests) => {
        if (!current) return;
        setFailedAt(null);
        setListed({ of: owing, guests });
      },
      () => {
        if (current) setFailedAt(picks.updatedAt);
      },
    );

    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- updatedAt changes on every poll, and only a failed read is asked again on it
  }, [event.id, owing, retry]);

  const press = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const [fresh, guests, held] = await Promise.all([
        api.menuPicks(event.id),
        api.guestMessageGuests(event.id),
        api.event(event.id),
      ]);
      if (!here.current) return;
      const allowed = writesFromPicks(held, now);
      const leads = allowed ? leadsToWriteTo(fresh, null, guests) : [];

      if (leads.length > 0) {
        onWrite(leads);
        return;
      }
      setWithdrawn(!allowed);
      setListed({ of: leadsOwing(fresh, null).join(' '), guests });
      onPicks(fresh);
      setNobody((n) => n + 1);
    } catch (failure) {
      if (!here.current) return;
      if (failure instanceof ApiError && (failure.status === 403 || failure.status === 404)) {
        setWithdrawn(true);
        setNobody((n) => n + 1);
      } else onStale();
    } finally {
      busy.current = false;
    }
  };

  return {
    offered: owing !== '' && leadsToWriteTo(picks, null, listed?.guests ?? []).length > 0,
    known: owing === '' || listed?.of === owing || failedAt != null,
    nobody,
    press: () => void press(),
  };
}
