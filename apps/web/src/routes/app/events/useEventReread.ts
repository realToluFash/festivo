import type { OrganisationEvent } from '@soirely/api-client';
import { useEffect, useEffectEvent } from 'react';

import { api } from '../../../api.ts';

const REREAD_MS = 30_000;

/** Reads the open event again while its page is in view, so what a colleague changed on it arrives without a reload (sc-215890). A failed read leaves the page as it is until the next. */
export function useEventReread(
  event: OrganisationEvent,
  onRead: (event: OrganisationEvent, tag: string) => void,
): void {
  const answered = useEffectEvent(onRead);
  // The server never reopens a finished event; one finished by this page's clock alone may have a later end by now.
  const over = event.phase === 'finished';

  useEffect(() => {
    if (over) return undefined;
    let current = true;
    const read = () => {
      if (document.visibilityState !== 'visible') return;
      api.taggedEvent(event.id).then(
        (answer) => {
          if (current) answered(answer.event, answer.tag);
        },
        () => undefined,
      );
    };
    const every = window.setInterval(read, REREAD_MS);

    window.addEventListener('online', read);
    document.addEventListener('visibilitychange', read);

    return () => {
      current = false;
      window.clearInterval(every);
      window.removeEventListener('online', read);
      document.removeEventListener('visibilitychange', read);
    };
  }, [event.id, over]);
}
