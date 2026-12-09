import { realtimeTopic } from '@soirely/api-client';
import {
  type OnItLine,
  type QueueBoardRead,
  type QueueBoardSection,
  type QueuePlaceRead,
  type SectionQueueRead,
  listFormat,
} from '@soirely/domain';
import type { TFunction } from 'i18next';
import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '../../../api.ts';
import { dateLocale } from '../../../i18n/index.ts';
import { servingTableName } from './servingTableName.ts';
import { useHubTopics } from './useHubTopics.ts';

const REREAD_MS = 30_000;

const CHANGE_SETTLES_MS = 250;

export type QueueSeen =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'shown'; read: QueueBoardRead };

/** The sections' queues (sc-36033): read whole, and again on every change to the service, so another lead's change shows within a second. */
export function useQueueBoard(eventId: string) {
  const [seen, setSeen] = useState<QueueSeen>({ kind: 'loading' });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const read = useCallback(async () => {
    try {
      const board = await api.queueBoard(eventId);
      if (!Array.isArray(board.sections)) throw new TypeError('No sections in the queue board');
      setSeen({ kind: 'shown', read: board });
    } catch {
      setSeen((was) => (was.kind === 'shown' ? was : { kind: 'failed' }));
    }
  }, [eventId]);
  const soon = useCallback(() => {
    if (timer.current != null) clearTimeout(timer.current);
    timer.current = setTimeout(() => void read(), CHANGE_SETTLES_MS);
  }, [read]);
  const answered = useCallback((queue: SectionQueueRead) => {
    setSeen((was) =>
      was.kind === 'shown' ? { kind: 'shown', read: withQueue(was.read, queue) } : was,
    );
  }, []);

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

  return { seen, readAgain: read, answered };
}

/** The board with one section's queue as the API answered a change to it. */
export function withQueue(read: QueueBoardRead, queue: SectionQueueRead): QueueBoardRead {
  return {
    ...read,
    sections: read.sections.map((section) => {
      if (section.id !== queue.section.id) return section;
      const at = new Map(queue.places.map((key, index) => [key, index]));
      const place = (one: QueuePlaceRead) => at.get(one.key) ?? Number.MAX_SAFE_INTEGER;

      return {
        ...section,
        version: queue.version,
        places: [...section.places].sort((a, b) => place(a) - place(b)),
      };
    }),
  };
}

export function placeName(t: TFunction, place: Pick<QueuePlaceRead, 'name' | 'seats'>): string {
  return servingTableName(t, place);
}

export function keyName(t: TFunction, section: QueueBoardSection, key: string): string {
  const place = section.places.find((one) => one.key === key);

  return place == null ? key : placeName(t, place);
}

export function placeLine(t: TFunction, place: QueuePlaceRead): string {
  const { course } = place;

  return [
    course.due > 0
      ? t('service.queue.line.servedOf', { served: course.served, due: course.due })
      : '',
    place.toServe > 0 ? t('service.queue.line.toServe', { count: place.toServe }) : '',
    course.onTray > 0 ? t('service.queue.line.onTray', { count: course.onTray }) : '',
    course.kitchen > 0 ? t('service.queue.line.kitchen', { count: course.kitchen }) : '',
    place.owed > 0 ? t('service.queue.line.owed', { count: place.owed }) : '',
  ]
    .filter((part) => part !== '')
    .join(' · ');
}

/** Each flag at a place with how many guests carry it, allergies first. */
export function flagLine(t: TFunction, language: string, place: QueuePlaceRead): string {
  const counts = new Map<string, number>();
  const add = (word: string) => counts.set(word, (counts.get(word) ?? 0) + 1);

  for (const guest of place.flags) {
    guest.allergens.forEach((code) => add(t(`guestNeeds.allergen.${code}`)));
    if (guest.allergenOther != null) add(guest.allergenOther);
  }
  for (const guest of place.flags) {
    guest.diet.forEach((code) => add(t(`guestNeeds.dietName.${code}`)));
    if (guest.dietOther != null) add(guest.dietOther);
  }

  return listFormat(dateLocale(), { type: 'unit', style: 'short' }).format(
    [...counts].map(([flag, count]) =>
      t('service.queue.flag', { count, flag: flag.toLocaleLowerCase(language) }),
    ),
  );
}

export function onItWords(t: TFunction, section: QueueBoardSection, line: OnItLine): string {
  switch (line.kind) {
    case 'serving':
      return t('service.queue.serving', {
        table: keyName(t, section, line.table),
        count: line.plates,
      });
    case 'next':
      return t('service.queue.next', { table: keyName(t, section, line.table) });
    case 'none':
      return t('service.queue.nobodyLeft');
  }
}

export function buildWords(
  t: TFunction,
  section: QueueBoardSection,
  picked: readonly string[],
): { line: string; save: string; canSave: boolean } {
  const rest = section.places.filter((one) => !picked.includes(one.key));
  const first = picked[0];

  return {
    line:
      picked.length === 0
        ? t('service.queue.buildStart')
        : rest.length > 0
          ? t('service.queue.buildThen', {
              tables: listFormat(dateLocale(), { type: 'conjunction' }).format(
                rest.map((one) => placeName(t, one)),
              ),
            })
          : t('service.queue.buildAll'),
    save:
      first == null
        ? t('service.queue.saveOff')
        : t('service.queue.save', { table: keyName(t, section, first) }),
    canSave: first != null,
  };
}
