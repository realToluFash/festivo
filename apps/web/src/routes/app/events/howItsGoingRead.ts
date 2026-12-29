import { ApiError, realtimeTopic } from '@soirely/api-client';
import type { HowItsGoingRead, RoomAlertRead } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '../../../api.ts';
import { sectionName } from '../../../sectionName.ts';
import { useHubTopics } from './useHubTopics.ts';

const REREAD_MS = 30_000;

const CHANGE_SETTLES_MS = 250;

type Seen = { kind: 'loading' } | { kind: 'failed' } | { kind: 'shown'; read: HowItsGoingRead };

/** How it's going (sc-34107): read whole from the API, and again on every change to the service, so a change shows within a second. */
export function useHowItsGoing(eventId: string) {
  const [seen, setSeen] = useState<Seen>({ kind: 'loading' });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const read = useCallback(async () => {
    try {
      setSeen({ kind: 'shown', read: await api.howItsGoing(eventId) });
    } catch {
      setSeen((was) => (was.kind === 'shown' ? was : { kind: 'failed' }));
    }
  }, [eventId]);
  const soon = useCallback(() => {
    if (timer.current != null) clearTimeout(timer.current);
    timer.current = setTimeout(() => void read(), CHANGE_SETTLES_MS);
  }, [read]);

  useEffect(() => {
    const first = setTimeout(() => void read(), 0);
    const every = setInterval(() => void read(), REREAD_MS);

    return () => {
      clearTimeout(first);
      clearInterval(every);
      if (timer.current != null) clearTimeout(timer.current);
    };
  }, [read]);

  useHubTopics(
    [realtimeTopic('EventService', eventId)],
    () => api.serviceSubscription(eventId),
    (data) => {
      if ((data as { type?: string } | null)?.type !== 'heartbeat') soon();
    },
    soon,
  );

  return { seen, readAgain: read };
}

export function alertWords(
  t: TFunction,
  alert: RoomAlertRead,
  nameOf: (key: string) => string,
): { title: string; line: string } {
  switch (alert.kind) {
    case 'behind':
      return {
        title: t('service.room.alerts.behind', { section: sectionName(t, alert.section) }),
        line: t('service.room.alerts.behindLine', {
          table: nameOf(alert.table),
          count: alert.wait,
        }),
      };
    case 'request':
      return {
        title: t('service.room.alerts.request'),
        line: t('service.room.alerts.requestLine', {
          table: nameOf(alert.table),
          words: alert.words,
        }),
      };
    case 'allergy':
      return {
        title: t('service.room.alerts.allergy'),
        line: t('service.room.alerts.allergyLine', {
          table: nameOf(alert.table),
          guest: alert.guest.name ?? t('service.floor.seat', { seat: alert.guest.seat ?? '' }),
        }),
      };
    case 'nobody':
      return {
        title: t('service.room.alerts.nobody', { section: sectionName(t, alert.section) }),
        line: t('service.room.alerts.nobodyLine'),
      };
    case 'heldUp':
      return {
        title: t('service.room.alerts.heldUp', { item: itemName(t, alert.item.name) }),
        line: t('service.room.alerts.heldUpLine', {
          station: alert.station?.name ?? t('service.going.noStation'),
          count: alert.minutes ?? 0,
        }),
      };
    case 'leftBehind':
      return {
        title: t('service.room.alerts.leftBehind', { guest: alert.guest.name ?? '' }),
        line: nameOf(alert.table),
      };
    case 'stationNobody':
      return {
        title: t('service.room.alerts.stationNobody', { station: alert.station.name }),
        line: t('service.room.alerts.stationNobodyLine'),
      };
    case 'runOut':
      return {
        title: t('service.going.runOut.title', { item: itemName(t, alert.item.name) }),
        line: t('service.going.runOut.alertLine', {
          station: alert.station?.name ?? t('service.going.noStation'),
          count: alert.waiting,
        }),
      };
    case 'paused':
      return {
        title:
          alert.waiter?.name == null
            ? t('service.room.alerts.pausedUnnamed')
            : t('service.room.alerts.paused', { waiter: alert.waiter.name }),
        line: t('service.room.alerts.pausedLine', {
          table: nameOf(alert.table),
          lead: alert.pausedBy?.name ?? t('service.unnamed'),
        }),
      };
  }
}

/** The 409 a given tray answers with, as its words; null for any other refusal. */
export function givenLine(t: TFunction, error: unknown): string | null {
  if (!(error instanceof ApiError) || !error.is('tray_given')) return null;
  const problem = error.problem as {
    waiter?: { name?: string };
    givenBy?: { name?: string } | null;
  };
  const name = problem.waiter?.name ?? '';
  const lead = problem.givenBy?.name;

  return lead == null
    ? t('service.going.takenBy', { name })
    : t('service.going.taken', { name, lead });
}

export function itemName(t: TFunction, name: string | null): string {
  return name ?? t('service.floor.chefsChoice');
}
