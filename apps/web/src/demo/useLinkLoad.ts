import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router';

import {
  type AreaLinkState,
  type Load,
  LOAD_MS,
  answerOf,
  eventOrgOf,
  moveOf,
} from './eventLink.ts';
import { linkStart, switchTo, useWhere } from './switcher.ts';

/** A link into an event of another organisation, whichever area it opens (sc-80863, sc-133431): the event's read, and the account's move once it has loaded. */
export function useLinkLoad(state: AreaLinkState): { load: Load; retry: () => void } {
  const { pathname } = useLocation();
  useState(linkStart);
  const where = useWhere();
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<Load>('loading');
  const to = moveOf(load, eventOrgOf(state), where.current);

  useEffect(() => {
    if (load !== 'loading') return undefined;
    const later = window.setTimeout(() => setLoad(answerOf(state, attempt)), LOAD_MS);

    return () => window.clearTimeout(later);
  }, [load, state, attempt]);

  useEffect(() => {
    const place = where.places.find((one) => one.id === to);
    if (place != null) switchTo(place, pathname);
  }, [to, where.places, pathname]);

  const retry = useCallback(() => {
    setAttempt((count) => count + 1);
    setLoad('loading');
  }, []);

  return { load, retry };
}
