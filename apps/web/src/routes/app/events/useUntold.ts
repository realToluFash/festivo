import type { UntoldChanges } from '@soirely/api-client';
import { useCallback, useEffect, useState } from 'react';

import { api } from '../../../api.ts';
import { gate } from './messagesGate.ts';

/** What guests have not been told (sc-4330), for the banner and the sheet; null until it loads, and never loaded for a member who can't write to guests. */
export function useUntold(eventId: string, can: boolean) {
  const [untold, setUntold] = useState<UntoldChanges | null>(null);
  const reload = useCallback(
    (): Promise<UntoldChanges | null> =>
      can
        ? gate((signal) => api.untoldChanges(eventId, undefined, { signal })).then(
            (next) => {
              setUntold(next);

              return next;
            },
            () => null,
          )
        : Promise.resolve(null),
    [eventId, can],
  );

  useEffect(() => {
    if (!can) return;
    let current = true;

    gate(
      (signal) => api.untoldChanges(eventId, undefined, { signal }),
      () => !current,
    ).then(
      (next) => current && setUntold(next),
      () => undefined,
    );

    return () => {
      current = false;
    };
  }, [eventId, can]);

  return { untold, reload, clear: () => setUntold({ items: [], guests: 0, name: null }) };
}
