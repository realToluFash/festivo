import type { Membership, OrganisationEvent } from '@soirely/api-client';
import { NotReached, answeredWithin } from '@soirely/domain';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { api } from '../api.ts';
import {
  type LinkFrom,
  type Opened,
  linkFromIn,
  openedOf,
  openedOrMoved,
  openedWithoutAsking,
} from '../kit/eventsOpen.ts';
import { failedReadKeepsPage } from '../leaveHeld.ts';
import { type Stale, useOffline } from '../offline.ts';

const STAFF_EVENT_READ_MS = 5_000;

/** The event is read on its own, so a link, a push and Calendar open it as Events does. */
export function useOpened(
  eventId: string,
  accountLoaded: boolean,
  organisation: Membership | null,
  outside: boolean,
  focusTitle: () => void,
  moveInto: (organisationId: string, landed: () => void) => void,
  memberships: readonly Membership[],
  phoneStaff: boolean,
): Opened & {
  retry: () => void;
  reload: () => void;
  freshen: () => void;
  change: (event: OrganisationEvent) => void;
  stale: Stale | null;
  refreshing: boolean;
  /** Counts the reloads, the band's Try again among them, for the dates the page reads beside the event (sc-98386). */
  refresh: number;
} {
  const organisationId = organisation?.id;
  const settled = openedWithoutAsking(accountLoaded, organisation, outside);
  const asks = settled == null;
  const [held, setHeld] = useState<{ for: string | null; opened: Opened }>({
    for: null,
    opened: { kind: 'loading' },
  });
  const [attempt, setAttempt] = useState(0);
  const revision = useRef(0);
  const poll = useRef<(() => void) | null>(null);
  const key = `${organisationId ?? ''}/${eventId}`;
  const [link, setLink] = useState<LinkFrom>({ eventId, from: organisationId });
  const linkNow = linkFromIn(link, eventId, organisationId);
  if (linkNow !== link) setLink(linkNow);
  const moves = useRef({ moveInto, memberships, from: linkNow.from });
  useEffect(() => {
    moves.current = { moveInto, memberships, from: linkNow.from };
  });
  const retry = useCallback(() => {
    revision.current += 1;
    setHeld({ for: null, opened: { kind: 'loading' } });
    setAttempt((n) => n + 1);
  }, []);
  // A reload keeps the page in place until the new read lands.
  const reload = useCallback(() => {
    revision.current += 1;
    setAttempt((n) => n + 1);
  }, []);
  const change = useCallback(
    (event: OrganisationEvent) => {
      revision.current += 1;
      setHeld({ for: key, opened: { kind: 'loaded', event } });
    },
    [key],
  );

  const { watch, freshen, stale, refreshing } = useOffline({
    loaded: held.for === key && held.opened.kind === 'loaded',
    reload,
    focusTitle,
  });

  useEffect(() => {
    if (eventId === '' || (organisationId == null && !outside) || !asks) return;
    let live = true;
    let reading = false;
    const holder = outside ? null : (organisationId ?? null);

    const read = async (quiet: boolean) => {
      const startedAt = revision.current;
      const current = () => live && revision.current === startedAt;
      reading = true;
      try {
        const load = api.event(eventId);
        const event = await (quiet ? answeredWithin(load, () => new NotReached()) : watch(load));
        if (!current()) return;
        const { memberships: all, moveInto: move, from } = moves.current;
        const next = openedOrMoved(event, holder, all, from);

        if ('opened' in next) {
          setHeld({ for: key, opened: next.opened });
          return;
        }
        // The page stays in this organisation until the switch lands.
        setHeld({ for: key, opened: openedOf({ event }, holder) });
        move(next.moves, () =>
          setHeld({ for: `${next.moves}/${eventId}`, opened: { kind: 'loaded', event } }),
        );
      } catch (error) {
        if (!current()) return;
        const failed = openedOf({ error }, holder);
        if (quiet && failed.kind === 'failed') return;
        setHeld((before) =>
          before.for === key && before.opened.kind === 'loaded' && failedReadKeepsPage(error)
            ? before
            : { for: key, opened: failed },
        );
      } finally {
        reading = false;
      }
    };

    void read(false);
    poll.current = () => {
      if (!reading && AppState.currentState !== 'background') void read(true);
    };

    return () => {
      live = false;
      poll.current = null;
    };
  }, [eventId, organisationId, outside, asks, key, attempt, watch]);

  const open = held.for === key && held.opened.kind === 'loaded' ? held.opened.event : null;
  const polling = asks && phoneStaff && open?.permissions.includes('staff.read') === true;
  useFocusEffect(
    useCallback(() => {
      if (!polling) return undefined;
      const timer = setInterval(() => poll.current?.(), STAFF_EVENT_READ_MS);
      return () => clearInterval(timer);
    }, [polling]),
  );

  if (settled != null)
    return {
      ...settled,
      retry,
      reload,
      freshen,
      change,
      stale: null,
      refreshing: false,
      refresh: attempt,
    };

  return {
    ...(held.for === key ? held.opened : { kind: 'loading' }),
    retry,
    reload,
    freshen,
    change,
    stale,
    refreshing,
    refresh: attempt,
  };
}
